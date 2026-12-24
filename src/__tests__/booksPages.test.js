/**
 * Public Books pages — Phase 3.
 *
 * Real components, real router, real SEO provider — only `fetch` is faked,
 * so these tests exercise the actual render tree and the actual request each
 * page makes, including the absence of an Authorization header and the
 * guarantee that a raw blob URL never reaches the DOM.
 */

import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';

jest.mock('react-router-dom', () => {
  if (typeof global.TextEncoder === 'undefined') {
    const util = require('util');
    global.TextEncoder = util.TextEncoder;
    global.TextDecoder = util.TextDecoder;
  }
  const reactRouter = require('react-router');
  return { __esModule: true, ...reactRouter };
});

import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import BooksPage from '../pages/books/BooksPage';
import BookDetailPage from '../pages/books/BookDetailPage';
import { formatBytes, typeLabel } from '../helpers/fileMeta';

const RAW_BLOB_URL =
  'https://b4vxqhxenlflqfke.public.blob.vercel-storage.com/books/uuid-1/agriculture.pdf';

const makeBook = (overrides = {}) => ({
  id: 'book-1',
  slug: 'agriculture-modern',
  title: 'كتاب الزراعة الحديثة',
  description: 'دليل شامل للممارسات الزراعية الحديثة',
  author: 'أحمد محمد',
  category: 'زراعة',
  cover_url: '',
  file_size: 2097152,
  file_type: 'application/pdf',
  published: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const respondWith = (payload, { ok = true, status = 200 } = {}) => {
  global.fetch.mockResolvedValue({ ok, status, json: async () => payload });
};

const renderList = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/books']}>
        <Routes>
          <Route path="/books" element={<BooksPage />} />
          <Route path="/books/:slug" element={<BookDetailPage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  );

const renderDetail = (slug = 'agriculture-modern') =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/books/${slug}`]}>
        <Routes>
          <Route path="/books" element={<div>books list</div>} />
          <Route path="/books/:slug" element={<BookDetailPage />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  );

/** Every JSON-LD script Helmet published into the document. */
const readJsonLd = () =>
  Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
    s => JSON.parse(s.textContent)
  );

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('BooksPage — public listing', () => {
  it('requests the catalogue plainly, with no Authorization header', async () => {
    respondWith({ books: [makeBook()] });

    renderList();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(global.fetch).toHaveBeenCalledWith('/api/books');
  });

  it('links every book to its detail page', async () => {
    respondWith({
      books: [
        makeBook(),
        makeBook({ id: 'book-2', slug: 'pest-control', title: 'دليل مكافحة الآفات' }),
      ],
    });

    renderList();

    const first = await screen.findByRole('link', { name: /كتاب الزراعة الحديثة/ });
    expect(first).toHaveAttribute('href', '/books/agriculture-modern');
    expect(screen.getByRole('link', { name: /دليل مكافحة الآفات/ })).toHaveAttribute(
      'href',
      '/books/pest-control'
    );
  });

  it('shows a loading status while the request is in flight', () => {
    global.fetch.mockReturnValue(new Promise(() => {}));

    renderList();

    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows an empty state when nothing is published', async () => {
    respondWith({ books: [] });

    renderList();

    expect(await screen.findByText('لا توجد كتب متاحة حالياً')).toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    global.fetch.mockRejectedValue(new Error('network down'));

    renderList();

    expect(await screen.findByText('تعذّر تحميل الكتب')).toBeInTheDocument();
  });

  it('never surfaces the raw blob url even if the API leaks one', async () => {
    respondWith({ books: [makeBook({ file_url: RAW_BLOB_URL, file_name: 'agriculture.pdf' })] });

    renderList();
    await screen.findByText('كتاب الزراعة الحديثة');

    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href') || '');
    expect(hrefs.some(h => h.includes('blob.vercel-storage'))).toBe(false);
    expect(screen.queryAllByText(/blob\.vercel-storage/)).toHaveLength(0);
  });

  it('publishes CollectionPage and Arabic breadcrumb structured data', async () => {
    respondWith({ books: [makeBook()] });

    renderList();
    await screen.findByText('كتاب الزراعة الحديثة');

    const graph = readJsonLd()[0]['@graph'];
    const collection = graph.find(n => n['@type'] === 'CollectionPage');
    expect(collection.url).toBe('https://hefnoplant.site/books');

    const crumbs = graph.find(n => n['@type'] === 'BreadcrumbList');
    expect(crumbs.itemListElement.map(i => i.name)).toContain('الكتب');
    expect(crumbs.itemListElement[0].name).toBe('الرئيسية');
  });
});

describe('BookDetailPage — public detail and download', () => {
  it('requests the book plainly, with no Authorization header', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(global.fetch).toHaveBeenCalledWith('/api/books?slug=agriculture-modern');
  });

  it('downloads through the gated endpoint, never the raw blob url', async () => {
    respondWith({ book: makeBook({ file_url: RAW_BLOB_URL, file_name: 'agriculture.pdf' }) });

    renderDetail();
    const download = await screen.findByRole('link', { name: /تحميل الكتاب/ });

    expect(download).toHaveAttribute('href', '/api/books/download/book-1');
    const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href') || '');
    expect(hrefs.some(h => h.includes('blob.vercel-storage'))).toBe(false);
    expect(screen.queryAllByText(/blob\.vercel-storage/)).toHaveLength(0);
  });

  it('shows the file size before downloading', async () => {
    respondWith({ book: makeBook() });

    renderDetail();

    expect(await screen.findByText('2 MB')).toBeInTheDocument();
  });

  it('shows a loading status while the request is in flight', () => {
    global.fetch.mockReturnValue(new Promise(() => {}));

    renderDetail();

    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows a not-found state with a way back for a missing book', async () => {
    respondWith({ error: 'Book not found' }, { ok: false, status: 404 });

    renderDetail('ghost');

    expect(await screen.findByText('الكتاب غير موجود')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /العودة إلى الكتب/ })).toHaveAttribute('href', '/books');
  });

  it('keeps the popup hidden until a download is clicked', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(screen.queryByText(/خطوتك التالية مع Hefno-Plant/)).not.toBeInTheDocument();
  });

  it('opens the subscription popup on download click without cancelling the download', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    const download = screen.getByRole('link', { name: /تحميل الكتاب/ });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    download.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(false);
    expect(await screen.findByText(/خطوتك التالية مع Hefno-Plant/)).toBeInTheDocument();
  });

  it('offers a CTA to the public pricing page and a way to dismiss', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    fireEvent.click(screen.getByRole('link', { name: /تحميل الكتاب/ }));
    expect(screen.getByRole('link', { name: /عرض الباقات/ })).toHaveAttribute('href', '/pricing');

    fireEvent.click(screen.getByRole('button', { name: 'لاحقاً' }));
    expect(screen.queryByText(/خطوتك التالية مع Hefno-Plant/)).not.toBeInTheDocument();
  });

  it('shows the popup again on every later download after a dismissal', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    const download = screen.getByRole('link', { name: /تحميل الكتاب/ });
    fireEvent.click(download);
    fireEvent.click(screen.getByRole('button', { name: 'لاحقاً' }));
    fireEvent.click(download);

    expect(screen.getByText(/خطوتك التالية مع Hefno-Plant/)).toBeInTheDocument();
  });

  it('publishes Book structured data with a canonical url and a titled breadcrumb', async () => {
    respondWith({ book: makeBook() });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    const graph = readJsonLd()[0]['@graph'];
    const bookLd = graph.find(n => n['@type'] === 'Book');
    expect(bookLd.name).toBe('كتاب الزراعة الحديثة');
    expect(bookLd.url).toBe('https://hefnoplant.site/books/agriculture-modern');
    expect(bookLd.author).toEqual({ '@type': 'Person', name: 'أحمد محمد' });
    expect(bookLd.bookFormat).toBe('https://schema.org/EBook');

    const crumbs = graph.find(n => n['@type'] === 'BreadcrumbList');
    expect(crumbs.itemListElement[crumbs.itemListElement.length - 1].name).toBe(
      'كتاب الزراعة الحديثة'
    );
    expect(crumbs.itemListElement[1].item).toBe('https://hefnoplant.site/books');
  });

  it('shares the cover as og:image when the book has one', async () => {
    respondWith({ book: makeBook({ cover_url: 'https://cdn.example.com/cover.jpg' }) });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(document.querySelector('meta[property="og:image"]').content).toBe(
      'https://cdn.example.com/cover.jpg'
    );
  });

  it('falls back to the default og:image when there is no cover', async () => {
    respondWith({ book: makeBook({ cover_url: '' }) });

    renderDetail();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(document.querySelector('meta[property="og:image"]').content).toContain(
      'og-image.png'
    );
  });
});

describe('file metadata helpers', () => {
  it('formats common file sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(2097152)).toBe('2 MB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('labels known file types and stays quiet about unknown ones', () => {
    expect(typeLabel('application/pdf')).toBe('PDF');
    expect(typeLabel('application/epub+zip')).toBe('EPUB');
    expect(typeLabel('application/x-msdownload')).toBe('');
    expect(typeLabel('')).toBe('');
  });
});
