/**
 * Books API — public catalogue + admin management.
 *
 * Follows the api/blog.js shape: one file, `ensureTable()` at cold start,
 * Bearer-token admin gate via `_lib/firebaseAdmin`.
 *
 * Public vs admin split:
 *   - GET /api/books               published list (no auth)
 *   - GET /api/books?slug=         published detail (404s on drafts)
 *   - GET /api/books/download/:id  302 to the file, only when published = 1
 *   - GET /api/books?all=1         admin list incl. drafts (auth)
 *   - POST /api/books/upload-url   presigned PUT URL (auth)
 *   - POST|PUT|DELETE /api/books   admin CRUD (auth)
 *
 * Storage model (Option B — see `_lib/booksStorage.js`): files sit in the
 * public Vercel Blob store under unguessable `books/<uuid>/<name>` pathnames.
 * Because the store is public, this handler never lets `file_url` leave the
 * server in a public response — the download endpoint is the only door, and
 * it checks `published = 1` first.
 */
const crypto = require('crypto');
const { createClient } = require('./_lib/libsql');
const { isAdmin } = require('./_lib/firebaseAdmin');
const storage = require('./_lib/booksStorage');

const turso = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500 MB (Vercel Blob's per-file ceiling)
const COVER_MAX_SIZE = 5 * 1024 * 1024; // covers are display assets, not documents

/** Everything a public response may contain — no file_url, no file_name. */
const PUBLIC_COLUMNS =
  'id, slug, title, description, author, category, cover_url, file_size, file_type, published, created_at, updated_at';

const ALLOWED_CONTENT_TYPES = [
  'application/pdf',
  'application/epub+zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  // Some browsers report unknown-but-harmless binaries as octet-stream; the
  // extension check below still applies to those.
  'application/octet-stream',
  // Cover images for the admin editor. SVG is deliberately absent: it can
  // carry scripts and the blob store is public.
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

const ALLOWED_EXTENSIONS = ['pdf', 'epub', 'doc', 'docx', 'odt', 'txt', 'zip', 'jpg', 'jpeg', 'png', 'webp', 'gif'];

/** Columns a POST/PUT may write — anything else in the body is dropped. */
const WRITABLE_FIELDS = [
  'title',
  'description',
  'author',
  'category',
  'cover_url',
  'file_url',
  'file_name',
  'file_size',
  'file_type',
];

async function ensureTable() {
  await turso.execute(`
    CREATE TABLE IF NOT EXISTS books (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      slug        TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      author      TEXT DEFAULT '',
      category    TEXT DEFAULT '',
      cover_url   TEXT DEFAULT '',
      file_url    TEXT NOT NULL,
      file_name   TEXT DEFAULT '',
      file_size   INTEGER DEFAULT 0,
      file_type   TEXT DEFAULT '',
      published   INTEGER DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    )
  `);
}

function getToken(req) {
  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7);
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return req.body || {};
}

/** The file's real address must be inside our Blob store — never elsewhere. */
function isBlobUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && url.hostname.endsWith('.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

function extensionOf(name) {
  const base = String(name || '').split(/[\\/]/).pop() || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/** Images are covers: they get the tight ceiling, documents the file ceiling. */
function maxBytesFor(contentType) {
  return String(contentType || '').toLowerCase().startsWith('image/')
    ? COVER_MAX_SIZE
    : MAX_FILE_SIZE;
}

/**
 * Returns an error message, or null when the input is acceptable.
 * The content type is client-declared and the extension comes from the
 * filename we were handed — both are checked, so neither alone decides.
 */
function validateFileInput({ name, contentType, size }) {
  const limit = maxBytesFor(contentType);
  if (typeof size === 'number' && size > limit) {
    return `File exceeds the maximum size limit of ${Math.round(limit / (1024 * 1024))}MB`;
  }
  if (contentType) {
    if (!ALLOWED_CONTENT_TYPES.includes(String(contentType).toLowerCase())) {
      return 'Unsupported file type or format';
    }
  }
  const ext = extensionOf(name);
  if (ext && !ALLOWED_EXTENSIONS.includes(ext)) {
    return 'Unsupported file type or format';
  }
  return null;
}

/**
 * Builds `books/<uuid4>/<safe-name>` from an attacker-supplied filename.
 * Takes the basename (kills `../` traversal on every platform), strips
 * leading/embedded dot runs, and keeps only ASCII letters, digits and `._-`
 * so no separator or control character can survive.
 *
 * ASCII-only is also a hard requirement, not a style choice: @vercel/blob
 * decodes the signed-token payload with atob (Latin-1), so any non-ASCII
 * pathname comes back mojibake'd and presignUrl throws "Blob path does not
 * match the signed token scope" before a single byte is uploaded. Verified
 * against @vercel/blob 2.6.1, 2.9.0 and 3.0.1 — all affected.
 */
function safePathname(rawFileName) {
  const base = String(rawFileName).replace(/\\/g, '/').split('/').pop() || '';
  const ext = (base.match(/\.[A-Za-z0-9]{1,10}$/) || [''])[0];
  const safe = base
    .replace(/^\.+/, '')
    .replace(/\.{2,}/g, '.')
    .replace(/[^0-9A-Za-z._-]/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^\.+/, ''); // an Arabic-only name must not collapse to ".pdf"
  if (safe.includes('.')) return safe;
  // an Arabic-only name lost its dot — reattach the original extension
  if (ext) return safe === ext.slice(1) ? `file${ext}` : `${safe}${ext}`;
  return safe || 'file';
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Public rows carry no address: the file_url is stripped before it can leak. */
function toPublic(row) {
  const copy = { ...row };
  delete copy.file_url;
  delete copy.file_name;
  return copy;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  try {
    await ensureTable();

    const url = new URL(req.url, `http://${req.headers.host}`);
    const method = (req.method || 'GET').toUpperCase();
    const path = url.pathname.replace(/\/+$/, '') || '/';

    const token = getToken(req);
    let admin = false;
    if (token) {
      try {
        admin = await isAdmin(token);
      } catch {
        /* treat an unreadable token as anonymous */
      }
    }

    // ---- GET: public routes need no token ------------------------------
    if (method === 'GET') {
      const download = path.match(/^\/api\/books\/download\/([^/]+)$/);
      if (download) {
        const id = decodeURIComponent(download[1]);
        const result = await turso.execute({
          sql: 'SELECT file_url FROM books WHERE id = ? AND published = 1',
          args: [id],
        });
        const row = result.rows[0];
        // Drafts, unknown ids and records without a valid blob URL are all
        // indistinguishable from the outside: plain 404, no URL issued.
        if (!row || !isBlobUrl(row.file_url)) {
          return json(res, 404, { error: 'Book not found' });
        }
        const location = await storage.issueDownloadUrl(row.file_url);
        res.writeHead(302, { Location: location });
        res.end();
        return;
      }

      if (path !== '/api/books') {
        return json(res, 405, { error: 'Method not allowed' });
      }

      const slug = url.searchParams.get('slug');
      if (slug) {
        const result = await turso.execute({
          sql: `SELECT ${PUBLIC_COLUMNS} FROM books WHERE slug = ? AND published = 1`,
          args: [slug],
        });
        if (result.rows.length === 0) {
          return json(res, 404, { error: 'Book not found' });
        }
        return json(res, 200, { book: toPublic(result.rows[0]) });
      }

      if (url.searchParams.get('all')) {
        if (!admin) return json(res, 401, { error: 'Unauthorized' });
        const result = await turso.execute('SELECT * FROM books ORDER BY created_at DESC');
        return json(res, 200, { books: result.rows });
      }

      const result = await turso.execute(
        `SELECT ${PUBLIC_COLUMNS} FROM books WHERE published = 1 ORDER BY created_at DESC`
      );
      return json(res, 200, { books: result.rows.map(toPublic) });
    }

    // ---- Everything else is admin-only --------------------------------
    if (method !== 'POST' && method !== 'PUT' && method !== 'DELETE') {
      return json(res, 405, { error: 'Method not allowed' });
    }
    if (!admin) return json(res, 401, { error: 'Unauthorized' });
    if (path !== '/api/books' && !(method === 'POST' && path === '/api/books/upload-url')) {
      return json(res, 405, { error: 'Method not allowed' });
    }

    // ---- POST /api/books/upload-url — presigned direct upload ----------
    if (method === 'POST' && path === '/api/books/upload-url') {
      const body = readBody(req);
      if (!body || typeof body.fileName !== 'string' || !body.fileName.trim()) {
        return json(res, 400, { error: 'fileName is required' });
      }
      if (typeof body.contentType !== 'string' || !body.contentType) {
        return json(res, 400, { error: 'contentType is required' });
      }
      const invalid = validateFileInput({
        name: body.fileName,
        contentType: body.contentType,
        size: body.size,
      });
      if (invalid) return json(res, 400, { error: invalid });

      const pathname = `books/${crypto.randomUUID()}/${safePathname(body.fileName)}`;
      const issued = await storage.issueUploadUrl({
        pathname,
        contentType: body.contentType,
        maxBytes: maxBytesFor(body.contentType),
      });
      return json(res, 200, issued);
    }

    // ---- POST /api/books — create --------------------------------------
    if (method === 'POST') {
      const body = readBody(req);
      if (!body.title || typeof body.title !== 'string' || !body.title.trim()) {
        return json(res, 400, { error: 'title is required' });
      }

      const fileUrl = typeof body.file_url === 'string' ? body.file_url.trim() : '';
      if (!fileUrl) return json(res, 400, { error: 'file_url is required' });
      if (!isBlobUrl(fileUrl)) {
        return json(res, 400, { error: 'file_url must be a Vercel Blob URL' });
      }

      const invalid = validateFileInput({
        name: body.file_name || fileUrl,
        contentType: body.file_type,
        size: body.file_size,
      });
      if (invalid) return json(res, 400, { error: invalid });

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const slugBase = slugify(body.slug || body.title) || `book-${id.slice(0, 8)}`;
      let slug = slugBase;
      let slugN = 1;

      // slug is the public URL — retry on collision instead of failing.
      while (true) {
        try {
          await turso.execute({
            sql: `INSERT INTO books (id, title, slug, description, author, category, cover_url,
                                     file_url, file_name, file_size, file_type, published,
                                     created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              id,
              body.title.trim(),
              slug,
              body.description || '',
              body.author || '',
              body.category || '',
              body.cover_url || '',
              fileUrl,
              typeof body.file_name === 'string' ? body.file_name : '',
              Number(body.file_size) || 0,
              typeof body.file_type === 'string' ? body.file_type : '',
              body.published ? 1 : 0,
              now,
              now,
            ],
          });
          break;
        } catch (err) {
          if (err.code === 'SQLITE_CONSTRAINT' && String(err.message).includes('books.slug')) {
            slug = `${slugBase}-${slugN++}`;
            continue;
          }
          throw err;
        }
      }

      const result = await turso.execute({ sql: 'SELECT * FROM books WHERE id = ?', args: [id] });
      return json(res, 201, { book: result.rows[0] });
    }

    // ---- PUT /api/books — update ---------------------------------------
    if (method === 'PUT') {
      const body = readBody(req);
      if (!body || !body.id) return json(res, 400, { error: 'id is required' });

      const fields = [];
      const args = [];

      for (const field of WRITABLE_FIELDS) {
        if (body[field] === undefined || field === 'file_url') continue;
        fields.push(`${field} = ?`);
        args.push(body[field]);
      }

      if (body.file_url !== undefined) {
        const fileUrl = String(body.file_url).trim();
        if (!isBlobUrl(fileUrl)) {
          return json(res, 400, { error: 'file_url must be a Vercel Blob URL' });
        }
        const invalid = validateFileInput({
          name: body.file_name || fileUrl,
          contentType: body.file_type,
          size: body.file_size,
        });
        if (invalid) return json(res, 400, { error: invalid });
        fields.push('file_url = ?');
        args.push(fileUrl);
      }

      if (body.published !== undefined) {
        fields.push('published = ?');
        args.push(body.published ? 1 : 0);
      }

      if (fields.length === 0) {
        return json(res, 400, { error: 'no updatable fields supplied' });
      }

      fields.push('updated_at = ?');
      args.push(new Date().toISOString());
      args.push(body.id);

      await turso.execute({
        sql: `UPDATE books SET ${fields.join(', ')} WHERE id = ?`,
        args,
      });

      const result = await turso.execute({
        sql: 'SELECT * FROM books WHERE id = ?',
        args: [body.id],
      });
      if (result.rows.length === 0) return json(res, 404, { error: 'Book not found' });
      return json(res, 200, { book: result.rows[0] });
    }

    // ---- DELETE /api/books?id= -----------------------------------------
    const id = url.searchParams.get('id');
    if (!id) return json(res, 400, { error: 'id query param is required' });

    const result = await turso.execute({
      sql: 'SELECT file_url, cover_url FROM books WHERE id = ?',
      args: [id],
    });
    const row = result.rows[0];

    if (row) {
      // Record first: a record pointing at a deleted blob is recoverable,
      // a deleted record with a live blob is just an orphan.
      await turso.execute({ sql: 'DELETE FROM books WHERE id = ?', args: [id] });
      // Both blobs go: the file and the cover. Each is guarded and isolated —
      // a manually-entered (non-blob) cover url is left alone, and one
      // failure never blocks the other. Covers were orphaned until this
      // checked both columns (found by the Phase 8 live run).
      const urls = [row.file_url, row.cover_url].filter(
        (u) => typeof u === 'string' && u && isBlobUrl(u)
      );
      for (const blobUrl of urls) {
        try {
          await storage.deleteBlob(blobUrl);
        } catch (err) {
          console.error('Books API: blob delete failed:', err);
        }
      }
    }

    return json(res, 200, { ok: true });
  } catch (err) {
    console.error('Books API error:', err);
    return json(res, 500, { error: 'Server error: ' + err.message });
  }
};
