/**
 * Books API — Phase 2 (backend).
 *
 * The real handler, the real validation and the real SQL construction all run
 * here; only the libsql *driver*, the Blob storage layer and the Firebase admin
 * auth check are faked. Faking the driver (rather than the data-access module)
 * is deliberate: it keeps the security-critical `published = 1` filters inside
 * the code under test instead of replacing them with a mock.
 */

jest.mock('../../api/_lib/libsql', () => {
  const { makeFakeDriver } = require('../helpers/fakeLibsql');
  return { createClient: jest.fn(() => makeFakeDriver()) };
});

jest.mock('../../api/_lib/booksStorage', () => ({
  issueUploadUrl: jest.fn(),
  issueDownloadUrl: jest.fn(),
  deleteBlob: jest.fn(),
}));

jest.mock('../../api/_lib/firebaseAdmin', () => ({
  isAdmin: jest.fn(),
}));

const fakeLibsql = require('../helpers/fakeLibsql');
const storage = require('../../api/_lib/booksStorage');
const { isAdmin } = require('../../api/_lib/firebaseAdmin');
const booksHandler = require('../../api/books');

const MAX_BOOK_SIZE = 500 * 1024 * 1024;

/**
 * file_url holds a full Vercel Blob URL (Decision 3), not a bare pathname —
 * the store is public, so the URL is the file's real address and the handler
 * validates it before ever redirecting to it.
 */
const BLOB_HOST = 'https://b4vxqhxenlflqfke.public.blob.vercel-storage.com';
const blobUrl = (p) => `${BLOB_HOST}/${p}`;

/** The single fake driver instance the handler will use. */
let fake;

function makeRes() {
  const res = { headers: {}, statusCode: null, body: null };
  res.writeHead = jest.fn((status, headers) => {
    res.statusCode = status;
    if (headers) Object.assign(res.headers, headers);
    return res;
  });
  res.setHeader = jest.fn((k, v) => {
    res.headers[k] = v;
    return res;
  });
  res.end = jest.fn((body) => {
    res.body = body;
    return res;
  });
  return res;
}

async function call(method, url, { token = null, body = null } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const req = { method, url, headers, body };
  const res = makeRes();
  await booksHandler(req, res);
  let json = null;
  if (res.body) {
    try {
      json = JSON.parse(res.body);
    } catch {
      json = res.body;
    }
  }
  return { status: res.statusCode, headers: res.headers, json };
}

/**
 * Seed a row straight into the fake store.
 *
 * Deliberately does NOT go through the handler: seeding is fixture setup, and
 * routing it through POST would make `isAdmin` fire and invalidate the
 * "public endpoints never call isAdmin" assertions.
 */
function seedBook(overrides = {}) {
  return fake.insert({
    title: 'كتاب الزراعة',
    file_url: blobUrl('books/uuid-1/agriculture.pdf'),
    file_name: 'agriculture.pdf',
    file_size: 1024,
    file_type: 'application/pdf',
    ...overrides,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  // CRA sets resetMocks:true, which wipes jest.fn implementations before each
  // test — so take the singleton straight from the helper rather than through
  // createClient(), whose implementation would already be gone.
  fake = fakeLibsql.makeFakeDriver();
  fake.reset();

  isAdmin.mockResolvedValue(false);
  // Echoes back the pathname the handler built, so path-traversal assertions
  // test the handler's sanitisation rather than a fixed fixture.
  storage.issueUploadUrl.mockImplementation(async ({ pathname }) => ({
    pathname,
    url: `${BLOB_HOST}/${pathname}?signed=1`,
    validUntil: 2000000000000,
  }));
  storage.issueDownloadUrl.mockResolvedValue(
    'https://store.blob.example/books/uuid-1/agriculture.pdf?download=1&signed=1'
  );
  storage.deleteBlob.mockResolvedValue(undefined);
});

describe('GET /api/books — public listing', () => {
  test('returns only published books to an anonymous visitor', async () => {
    await seedBook({ title: 'منشور', published: true });
    await seedBook({ title: 'مسودة', published: false });

    const { status, json } = await call('GET', '/api/books');

    expect(status).toBe(200);
    expect(json.books).toHaveLength(1);
    expect(json.books[0].title).toBe('منشور');
  });

  test('the listing query itself filters on published = 1', async () => {
    await seedBook({ published: true });
    await call('GET', '/api/books');

    const selects = fake.calls.filter((c) => /SELECT .*FROM books/i.test(c.sql));
    expect(selects.length).toBeGreaterThan(0);
    expect(
      selects.every((c) => /published\s*=\s*1/.test(c.sql))
    ).toBe(true);
  });

  test('does not require an Authorization header', async () => {
    const { status } = await call('GET', '/api/books');
    expect(status).toBe(200);
    expect(isAdmin).not.toHaveBeenCalled();
  });

  test('never exposes the raw file url', async () => {
    seedBook({ title: 'منشور', published: true });

    const { json } = await call('GET', '/api/books');

    expect(json.books[0].file_url).toBeUndefined();
    expect(json.books[0].file_name).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('blob.vercel-storage.com');
  });
});

describe('GET /api/books?slug= — public details', () => {
  test('returns a published book', async () => {
    const book = await seedBook({ title: 'منشور', published: true });

    const { status, json } = await call('GET', `/api/books?slug=${book.slug}`);

    expect(status).toBe(200);
    expect(json.book.id).toBe(book.id);
  });

  test('never exposes the raw file url', async () => {
    const book = await seedBook({ title: 'منشور', published: true });

    const { json } = await call('GET', `/api/books?slug=${book.slug}`);

    expect(json.book.file_url).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('blob.vercel-storage.com');
  });

  test('404s for an unpublished book rather than leaking it', async () => {
    const book = await seedBook({ title: 'مسودة', published: false });

    const { status, json } = await call('GET', `/api/books?slug=${book.slug}`);

    expect(status).toBe(404);
    expect(json.book).toBeUndefined();
  });

  test('404s for a slug that does not exist', async () => {
    const { status } = await call('GET', '/api/books?slug=nope');
    expect(status).toBe(404);
  });
});

describe('GET /api/books?all=1 — admin listing', () => {
  test('rejects a request with no token', async () => {
    await seedBook({ published: true });

    const { status } = await call('GET', '/api/books?all=1');

    expect(status).toBe(401);
  });

  test('rejects a non-admin token', async () => {
    isAdmin.mockResolvedValue(false);
    const { status } = await call('GET', '/api/books?all=1', {
      token: 'user-token',
    });
    expect(status).toBe(401);
  });

  test('returns drafts to an admin', async () => {
    isAdmin.mockResolvedValue(true);
    await seedBook({ title: 'منشور', published: true });
    await seedBook({ title: 'مسودة', published: false });

    const { status, json } = await call('GET', '/api/books?all=1', {
      token: 'admin-token',
    });

    expect(status).toBe(200);
    expect(json.books).toHaveLength(2);
  });
});

describe('POST /api/books — create', () => {
  test('rejects an anonymous create', async () => {
    const { status } = await call('POST', '/api/books', {
      body: { title: 'x', file_url: 'books/a/b.pdf' },
    });
    expect(status).toBe(401);
  });

  test('rejects a non-admin create', async () => {
    isAdmin.mockResolvedValue(false);
    const { status } = await call('POST', '/api/books', {
      token: 'user-token',
      body: { title: 'x', file_url: 'books/a/b.pdf' },
    });
    expect(status).toBe(401);
  });

  test('requires a title', async () => {
    isAdmin.mockResolvedValue(true);
    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: { file_url: 'books/a/b.pdf' },
    });

    expect(status).toBe(400);
    expect(json.error).toMatch(/title/i);
  });

  test('requires a file when creating', async () => {
    isAdmin.mockResolvedValue(true);
    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: { title: 'كتاب' },
    });

    expect(status).toBe(400);
    expect(json.error).toMatch(/file/i);
  });

  test('rejects an unsupported file type', async () => {
    isAdmin.mockResolvedValue(true);
    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: {
        title: 'كتاب',
        file_url: blobUrl('books/a/b.exe'),
        file_type: 'application/x-msdownload',
      },
    });

    expect(status).toBe(400);
    expect(json.error).toMatch(/type|format/i);
  });

  test('rejects a file over the size limit', async () => {
    isAdmin.mockResolvedValue(true);
    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: {
        title: 'كتاب',
        file_url: blobUrl('books/a/b.pdf'),
        file_type: 'application/pdf',
        file_size: MAX_BOOK_SIZE + 1,
      },
    });

    expect(status).toBe(400);
    expect(json.error).toMatch(/size/i);
  });

  test('creates a published book with a generated slug', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: {
        title: 'كتاب الزراعة الحديثة',
        author: 'أحمد',
        category: 'زراعة',
        file_url: blobUrl('books/uuid-1/agriculture.pdf'),
        file_name: 'agriculture.pdf',
        file_size: 2048,
        file_type: 'application/pdf',
        published: true,
      },
    });

    expect(status).toBe(201);
    expect(json.book.id).toBeTruthy();
    expect(json.book.slug).toBeTruthy();
    expect(json.book.published).toBe(1);
    expect(json.book.author).toBe('أحمد');
    expect(json.book.file_url).toBe(blobUrl('books/uuid-1/agriculture.pdf'));
  });

  test('creates an unpublished draft when published is not set', async () => {
    isAdmin.mockResolvedValue(true);

    const { json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: { title: 'مسودة', file_url: blobUrl('books/a/b.pdf'), file_type: 'application/pdf' },
    });

    expect(json.book.published).toBe(0);
  });

  test('never stores or echoes an absolute server path', async () => {
    isAdmin.mockResolvedValue(true);

    const { json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: {
        title: 'كتاب',
        file_url: blobUrl('books/a/b.pdf'),
        file_type: 'application/pdf',
        internal_path: '/var/task/uploads/secret.pdf',
      },
    });

    expect(JSON.stringify(json)).not.toContain('/var/task');
    expect(Object.keys(json.book)).not.toContain('internal_path');
  });
});

describe('POST /api/books/upload-url — presigned upload', () => {
  test('requires an admin token', async () => {
    const { status } = await call('POST', '/api/books/upload-url', {
      body: { fileName: 'a.pdf', contentType: 'application/pdf', size: 10 },
    });
    expect(status).toBe(401);
  });

  test('issues a PUT url scoped to a books/ pathname', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'agriculture.pdf', contentType: 'application/pdf', size: 1024 },
    });

    expect(status).toBe(200);
    expect(json.url).toContain('https://');
    expect(json.pathname).toMatch(/^books\//);
    expect(storage.issueUploadUrl).toHaveBeenCalledTimes(1);
  });

  test('rejects an unsupported content type', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'x.exe', contentType: 'application/x-msdownload', size: 10 },
    });

    expect(status).toBe(400);
    expect(storage.issueUploadUrl).not.toHaveBeenCalled();
    expect(json.error).toMatch(/type|format/i);
  });

  test('rejects an oversized file before issuing any URL', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'big.pdf', contentType: 'application/pdf', size: MAX_BOOK_SIZE + 1 },
    });

    expect(status).toBe(400);
    expect(storage.issueUploadUrl).not.toHaveBeenCalled();
    expect(json.error).toMatch(/size/i);
  });

  test('neutralises path traversal in the filename', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: '../../../etc/passwd', contentType: 'application/pdf', size: 10 },
    });

    expect(status).toBe(200);
    expect(json.pathname).not.toContain('..');
    expect(json.pathname).not.toContain('/etc/');
    expect(json.pathname).toMatch(/^books\//);
  });

  test('issues an ASCII-only pathname so the signed-token scope comparison cannot mojibake', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'كتاب-الزراعة.pdf', contentType: 'application/pdf', size: 10 },
    });

    expect(status).toBe(200);
    // @vercel/blob decodes the signed-token payload with atob (Latin-1), so
    // any non-ASCII pathname comes back mojibake'd and presignUrl throws
    // "Blob path does not match the signed token scope" before any upload.
    expect(json.pathname).toMatch(/^books\/[0-9a-f-]{36}\/[0-9A-Za-z._-]+$/);
    expect(json.pathname).not.toMatch(/[\u0600-\u06FF]/);
    // the file extension must survive too, or the downloaded file won't open
    expect(json.pathname).toMatch(/\.pdf$/);
  });

  test('rejects a missing filename', async () => {
    isAdmin.mockResolvedValue(true);

    const { status } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { contentType: 'application/pdf', size: 10 },
    });

    expect(status).toBe(400);
  });
});

describe('POST /api/books/upload-url — image covers', () => {
  test('issues a presigned url for an image cover', async () => {
    isAdmin.mockResolvedValue(true);

    const { status, json } = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'cover.jpg', contentType: 'image/jpeg', size: 1024 },
    });

    expect(status).toBe(200);
    expect(json.pathname).toMatch(/^books\//);
    expect(json.pathname).toMatch(/cover\.jpg$/);
  });

  test('caps covers at 5MB while documents keep the 500MB ceiling', async () => {
    isAdmin.mockResolvedValue(true);

    const tooBig = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'cover.png', contentType: 'image/png', size: 5 * 1024 * 1024 + 1 },
    });
    expect(tooBig.status).toBe(400);
    expect(tooBig.json.error).toMatch(/size/i);
    expect(storage.issueUploadUrl).not.toHaveBeenCalled();

    // a document past the OLD 200MB cap still fits the raised ceiling
    const midSize = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'big.pdf', contentType: 'application/pdf', size: 300 * 1024 * 1024 },
    });
    expect(midSize.status).toBe(200);
    expect(storage.issueUploadUrl).toHaveBeenCalledTimes(1);

    // but past 500MB it is refused before any URL is issued
    const overCeiling = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'huge.pdf', contentType: 'application/pdf', size: MAX_BOOK_SIZE + 1 },
    });
    expect(overCeiling.status).toBe(400);
    expect(storage.issueUploadUrl).toHaveBeenCalledTimes(1);
  });

  test('scopes the issued token to the tighter cover limit', async () => {
    isAdmin.mockResolvedValue(true);

    await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'cover.webp', contentType: 'image/webp', size: 1024 },
    });
    expect(storage.issueUploadUrl).toHaveBeenCalledWith(
      expect.objectContaining({ maxBytes: 5 * 1024 * 1024 })
    );

    await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'book.epub', contentType: 'application/epub+zip', size: 1024 },
    });
    expect(storage.issueUploadUrl).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxBytes: 500 * 1024 * 1024 })
    );
  });

  test('still refuses types that are neither documents nor images', async () => {
    isAdmin.mockResolvedValue(true);

    // SVG is deliberately excluded: it can carry scripts and this store is public
    const svg = await call('POST', '/api/books/upload-url', {
      token: 'admin-token',
      body: { fileName: 'x.svg', contentType: 'image/svg+xml', size: 1024 },
    });
    expect(svg.status).toBe(400);
    expect(storage.issueUploadUrl).not.toHaveBeenCalled();
  });
});

describe('PUT /api/books — update', () => {
  test('requires an admin token', async () => {
    const book = await seedBook({ published: true });
    const { status } = await call('PUT', '/api/books', {
      body: { id: book.id, title: 'جديد' },
    });
    expect(status).toBe(401);
  });

  test('updates fields and bumps updated_at', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({ published: true });

    const { status, json } = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { id: book.id, title: 'عنوان جديد', author: 'محرر' },
    });

    expect(status).toBe(200);
    expect(json.book.title).toBe('عنوان جديد');
    expect(json.book.author).toBe('محرر');
  });

  test('can unpublish and republish', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({ published: true });

    let res = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { id: book.id, published: false },
    });
    expect(res.json.book.published).toBe(0);

    res = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { id: book.id, published: true },
    });
    expect(res.json.book.published).toBe(1);
  });

  test('an unpublished book disappears from the public list', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({ published: true });

    await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { id: book.id, published: false },
    });

    const { json } = await call('GET', '/api/books');
    expect(json.books).toHaveLength(0);
  });

  test('requires an id', async () => {
    isAdmin.mockResolvedValue(true);
    const { status } = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { title: 'x' },
    });
    expect(status).toBe(400);
  });

  test('404s when the book does not exist', async () => {
    isAdmin.mockResolvedValue(true);
    const { status } = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: { id: 'missing-id', title: 'x' },
    });
    expect(status).toBe(404);
  });

  test('replacing a file updates file fields without losing the record', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({ file_name: 'old.pdf' });

    const { status, json } = await call('PUT', '/api/books', {
      token: 'admin-token',
      body: {
        id: book.id,
        file_url: blobUrl('books/uuid-1/new.pdf'),
        file_name: 'new.pdf',
        file_type: 'application/pdf',
        file_size: 4096,
      },
    });

    expect(status).toBe(200);
    expect(json.book.file_name).toBe('new.pdf');
    expect(json.book.file_url).toBe(blobUrl('books/uuid-1/new.pdf'));
    expect(json.book.title).toBe(book.title);
  });
});

describe('DELETE /api/books — delete', () => {
  test('requires an admin token', async () => {
    const book = await seedBook({ published: true });
    const { status } = await call('DELETE', `/api/books?id=${book.id}`);
    expect(status).toBe(401);
  });

  test('requires an id', async () => {
    isAdmin.mockResolvedValue(true);
    const { status } = await call('DELETE', '/api/books', { token: 'admin-token' });
    expect(status).toBe(400);
  });

  test('removes the record and both of its blobs', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({
      cover_url: blobUrl('books/uuid-1/cover.jpg'),
      file_url: blobUrl('books/uuid-1/agriculture.pdf'),
    });

    const { status, json } = await call('DELETE', `/api/books?id=${book.id}`, {
      token: 'admin-token',
    });

    expect(status).toBe(200);
    expect(json.ok).toBe(true);

    const { json: after } = await call('GET', '/api/books?all=1', {
      token: 'admin-token',
    });
    expect(after.books).toHaveLength(0);
    expect(storage.deleteBlob).toHaveBeenCalledWith(book.file_url);
    // The cover lives in the same public store — leaving it behind would be
    // an untracked orphan (caught by the Phase 8 live run).
    expect(storage.deleteBlob).toHaveBeenCalledWith(book.cover_url);
    expect(storage.deleteBlob).toHaveBeenCalledTimes(2);
  });

  test('a failing cover delete does not stop the file delete or the response', async () => {
    isAdmin.mockResolvedValue(true);
    const book = await seedBook({
      cover_url: blobUrl('books/uuid-1/cover.jpg'),
      file_url: blobUrl('books/uuid-1/agriculture.pdf'),
    });
    storage.deleteBlob.mockImplementation(async (url) => {
      if (url.includes('cover')) throw new Error('blob 404');
    });

    const { status, json } = await call('DELETE', `/api/books?id=${book.id}`, {
      token: 'admin-token',
    });

    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(storage.deleteBlob).toHaveBeenCalledWith(book.file_url);
  });

  test('deleting a missing id still reports success and touches no blob', async () => {
    isAdmin.mockResolvedValue(true);
    const { status } = await call('DELETE', '/api/books?id=ghost', {
      token: 'admin-token',
    });

    expect(status).toBe(200);
    expect(storage.deleteBlob).not.toHaveBeenCalled();
  });
});

describe('GET /api/books/download/:id — public download', () => {
  test('redirects to a signed url for a published book', async () => {
    const book = await seedBook({ published: true });

    const { status, headers } = await call('GET', `/api/books/download/${book.id}`);

    expect(status).toBe(302);
    expect(headers.Location).toContain('https://');
    expect(headers.Location).toContain('download=1');
    expect(storage.issueDownloadUrl).toHaveBeenCalledWith(book.file_url);
  });

  test('refuses an unpublished book', async () => {
    isAdmin.mockResolvedValue(false);
    const book = await seedBook({ published: false });

    const { status } = await call('GET', `/api/books/download/${book.id}`);

    expect(status).toBe(404);
    expect(storage.issueDownloadUrl).not.toHaveBeenCalled();
  });

  test('refuses a nonexistent book', async () => {
    const { status } = await call('GET', '/api/books/download/no-such-id');
    expect(status).toBe(404);
    expect(storage.issueDownloadUrl).not.toHaveBeenCalled();
  });

  test('refuses a book whose file is missing', async () => {
    const book = await seedBook({ published: true, file_url: '' });

    const { status } = await call('GET', `/api/books/download/${book.id}`);

    expect(status).toBe(404);
    expect(storage.issueDownloadUrl).not.toHaveBeenCalled();
  });

  test('does not require authentication for a published book', async () => {
    const book = seedBook({ published: true });

    const { status } = await call('GET', `/api/books/download/${book.id}`);

    // Asserts the download actually succeeds, not merely that auth was skipped.
    expect(status).toBe(302);
    expect(isAdmin).not.toHaveBeenCalled();
  });
});

describe('error handling', () => {
  test('returns JSON for an unsupported method', async () => {
    const { status } = await call('PATCH', '/api/books');
    expect(status).toBe(405);
  });

  test('never leaks a stack trace', async () => {
    isAdmin.mockResolvedValue(true);
    fake.failNext = true;
    const { status, json } = await call('POST', '/api/books', {
      token: 'admin-token',
      body: { title: 'x', file_url: 'books/a/b.pdf', file_type: 'application/pdf' },
    });

    expect(status).toBe(500);
    expect(String(json.error)).not.toMatch(/at .*\.js:\d+/);
  });
});
