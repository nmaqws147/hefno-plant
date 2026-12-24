/**
 * Vercel Blob adapter for the Books feature — Option B (public store).
 *
 * The store is configured as a *public* store, so raw blob URLs are readable
 * by anyone who has one. The security model therefore rests on three legs,
 * all owned by this feature rather than by the store:
 *
 *  1. Files live under `books/<uuid4>/<name>` — 122 bits of entropy, so raw
 *     URLs are not guessable.
 *  2. No public API response ever contains `file_url` (enforced in api/books.js
 *     and covered by tests), so the URL only reaches a client via the
 *     /api/books/download/:id gate, which checks `published = 1` first.
 *  3. Uploads are presigned and scoped: one pathname, one content type,
 *     one 500 MB ceiling — a browser holding an upload URL cannot write
 *     anywhere else in the store, and no file ever passes through
 *     application memory or Vercel's ~4.5 MB request-body limit.
 *
 * If a private store is added later (Option A), this is the only file that
 * changes: `access: 'private'` on put/del and signed (short-lived) download
 * URLs instead of `?download=1` on the direct URL.
 */
const { issueSignedToken, presignUrl, getDownloadUrl, del } = require('@vercel/blob');

const UPLOAD_TTL_MS = 15 * 60 * 1000;

function readWriteToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('BLOB_READ_WRITE_TOKEN is not configured');
  return token;
}

/**
 * Issues a presigned PUT URL the admin's browser uploads to directly.
 * The token itself carries the content-type and size restrictions, so they
 * hold even if the client ignores what it was told.
 */
async function issueUploadUrl({ pathname, contentType, maxBytes }) {
  const issued = await issueSignedToken({
    pathname,
    operations: ['put'],
    allowedContentTypes: [contentType],
    maximumSizeInBytes: maxBytes,
    validUntil: Date.now() + UPLOAD_TTL_MS,
    token: readWriteToken(),
  });

  const { presignedUrl } = await presignUrl(issued, {
    operation: 'put',
    pathname,
  });

  return { pathname, url: presignedUrl, validUntil: issued.validUntil };
}

/**
 * Turns an authorised book's blob URL into a download URL.
 * `getDownloadUrl` appends `download=1`, which makes Blob serve
 * `Content-Disposition: attachment`, so browsers save the file under the name
 * carried by the pathname instead of trying to render it inline.
 */
async function issueDownloadUrl(fileUrl) {
  return getDownloadUrl(fileUrl);
}

/** Removes a blob. Accepts the stored full URL and reduces it to a pathname. */
async function deleteBlob(fileUrl) {
  const pathname = decodeURIComponent(new URL(fileUrl).pathname.replace(/^\//, ''));
  await del(pathname, { access: 'public', token: readWriteToken() });
}

module.exports = {
  issueUploadUrl,
  issueDownloadUrl,
  deleteBlob,
  UPLOAD_TTL_MS,
};
