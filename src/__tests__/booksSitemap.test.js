/**
 * sitemap.xml — Phase 6.
 *
 * The real handler and the real XML assembly run here; only the driver behind
 * api/_lib/libsql is faked (via the shared in-memory driver, which is
 * table-aware so posts and books never bleed into each other's sections).
 */

jest.mock('../../api/_lib/libsql', () => {
  const { makeFakeDriver } = require('../helpers/fakeLibsql');
  return { createClient: jest.fn(() => makeFakeDriver()) };
});

const fakeLibsql = require('../helpers/fakeLibsql');
const sitemap = require('../../api/sitemap');

/** The singleton driver the handler's client wraps. */
const fake = fakeLibsql.makeFakeDriver();

function makeRes() {
  const res = { headers: {}, statusCode: null, body: null };
  res.writeHead = jest.fn((status) => {
    res.statusCode = status;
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

async function get() {
  const res = makeRes();
  await sitemap({ method: 'GET', url: '/sitemap.xml', headers: {} }, res);
  return res;
}

beforeEach(() => {
  fake.reset();
});

describe('sitemap.xml — books', () => {
  test('lists the /books index among the static pages', async () => {
    const res = await get();

    expect(res.statusCode).toBe(200);
    const block = res.body.match(
      /<url>\s*<loc>https:\/\/hefnoplant\.site\/books<\/loc>[\s\S]*?<\/url>/
    );
    expect(block).not.toBeNull();
    expect(block[0]).toContain('<priority>0.8</priority>');
    expect(block[0]).toContain('<changefreq>weekly</changefreq>');
  });

  test('lists published book slugs with a lastmod date', async () => {
    fake.insert(
      { slug: 'agriculture-modern', published: 1, updated_at: '2026-03-04T10:00:00.000Z' },
      'books'
    );

    const res = await get();

    expect(res.body).toContain('<loc>https://hefnoplant.site/books/agriculture-modern</loc>');
    expect(res.body).toContain('<lastmod>2026-03-04</lastmod>');
  });

  test('never lists draft books', async () => {
    fake.insert({ slug: 'secret-draft', published: 0 }, 'books');

    const res = await get();

    expect(res.body).not.toContain('/books/secret-draft');
  });

  test('still lists published blog posts under /blog', async () => {
    fake.insert(
      { slug: 'my-post', published: 1, updated_at: '2026-01-02T00:00:00.000Z' },
      'posts'
    );

    const res = await get();

    expect(res.body).toContain('<loc>https://hefnoplant.site/blog/my-post</loc>');
    expect(res.body).not.toContain('/books/my-post');
  });

  test('serves xml with a cache header', async () => {
    const res = await get();

    expect(res.headers['Content-Type']).toBe('application/xml; charset=utf-8');
    expect(res.headers['Cache-Control']).toContain('max-age=3600');
  });
});
