/**
 * Admin Books tab — Phase 4.
 *
 * Real components, real router, real auth header construction — only `fetch`
 * is faked. These tests pin the admin contract: the token on every request,
 * the presigned direct-to-blob upload (no file bytes through our server),
 * and the save payload that reaches POST/PUT /api/books.
 */

import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

jest.mock('react-router-dom', () => {
  if (typeof global.TextEncoder === 'undefined') {
    const util = require('util');
    global.TextEncoder = util.TextEncoder;
    global.TextDecoder = util.TextDecoder;
  }
  const reactRouter = require('react-router');
  return { __esModule: true, ...reactRouter };
});

jest.mock('../context/AuthContext', () => {
  const user = { getIdToken: async () => 'admin-token' };
  return { useAuth: () => ({ user, isAdmin: true }) };
});

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { toast } from 'sonner';
import AdminBooksPage from '../pages/books/AdminBooksPage';
import AdminPanel from '../pages/AdminPanel';

const RAW_BLOB_URL =
  'https://b4vxqhxenlflqfke.public.blob.vercel-storage.com/books/uuid-9/guide.pdf';

const jsonResponse = (payload, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  json: async () => payload,
});

const makeBook = (overrides = {}) => ({
  id: 'book-1',
  slug: 'agriculture-modern',
  title: 'كتاب الزراعة الحديثة',
  description: 'دليل شامل',
  author: 'أحمد محمد',
  category: 'زراعة',
  cover_url: '',
  file_url: RAW_BLOB_URL,
  file_name: 'guide.pdf',
  file_size: 2097152,
  file_type: 'application/pdf',
  published: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const renderPage = () =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/admin-panel']}>
        <AdminBooksPage inPanel />
      </MemoryRouter>
    </HelmetProvider>
  );

const findAuthedCall = (url, method) =>
  global.fetch.mock.calls.find(
    ([u, opts]) => u === url && opts?.method === method
  );

beforeEach(() => {
  global.fetch = jest.fn();
  toast.success.mockClear();
  toast.error.mockClear();
});

describe('AdminBooksPage — list', () => {
  it('requests every book with the admin token', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [makeBook()] }));

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/books?all=1',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer admin-token' }),
      })
    );
  });

  it('shows published and draft books with their badges and file names', async () => {
    global.fetch.mockResolvedValue(
      jsonResponse({
        books: [
          makeBook(),
          makeBook({
            id: 'book-2',
            slug: 'draft-notes',
            title: 'مسودة تجريبية',
            published: 0,
            file_name: 'draft.docx',
          }),
        ],
      })
    );

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');
    expect(screen.getByText('مسودة تجريبية')).toBeInTheDocument();

    // badge lives inside its row; the stats sidebar has its own "Published" label
    const liveRow = screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ });
    const draftRow = screen.getByRole('button', { name: /مسودة تجريبية/ });
    expect(within(liveRow).getByText('Published')).toBeInTheDocument();
    expect(within(draftRow).getByText('Draft')).toBeInTheDocument();
    // admin rows carry the file name; the public API never does
    expect(screen.getAllByText('guide.pdf').length).toBeGreaterThan(0);
    expect(screen.getByText('draft.docx')).toBeInTheDocument();
  });

  it('filters the list by search text', async () => {
    global.fetch.mockResolvedValue(
      jsonResponse({
        books: [makeBook(), makeBook({ id: 'book-2', slug: 'other', title: 'دليل الآفات' })],
      })
    );

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');

    fireEvent.change(screen.getByPlaceholderText('Search books...'), {
      target: { value: 'الآفات' },
    });

    expect(screen.getByText('دليل الآفات')).toBeInTheDocument();
    expect(screen.queryByText('كتاب الزراعة الحديثة')).not.toBeInTheDocument();
  });

  it('shows an empty state when there are no books', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [] }));

    renderPage();

    expect(await screen.findByText('No books found')).toBeInTheDocument();
  });
});

describe('AdminBooksPage — create and edit', () => {
  it('rejects a save with no title and never calls the API', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [] }));

    renderPage();
    await screen.findByText('No books found');

    fireEvent.click(screen.getByRole('button', { name: /New Book/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(toast.error).toHaveBeenCalledWith('Title is required');
    expect(findAuthedCall('/api/books', 'POST')).toBeUndefined();
  });

  it('rejects a new book with no uploaded file', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [] }));

    renderPage();
    await screen.findByText('No books found');

    fireEvent.click(screen.getByRole('button', { name: /New Book/ }));
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'كتاب جديد' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(toast.error).toHaveBeenCalledWith('Upload the book file first');
    expect(findAuthedCall('/api/books', 'POST')).toBeUndefined();
  });

  it('updates an existing book and keeps its file reference', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [makeBook()] }));

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');

    fireEvent.click(screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ }));
    const title = await screen.findByLabelText('Title');
    expect(title).toHaveValue('كتاب الزراعة الحديثة');

    fireEvent.change(title, { target: { value: 'كتاب الزراعة الحديثة - طبعة ثانية' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(findAuthedCall('/api/books', 'PUT')).toBeDefined());
    const [, options] = findAuthedCall('/api/books', 'PUT');
    const body = JSON.parse(options.body);
    expect(body.id).toBe('book-1');
    expect(body.title).toBe('كتاب الزراعة الحديثة - طبعة ثانية');
    expect(body.file_url).toBe(RAW_BLOB_URL);
    expect(toast.success).toHaveBeenCalledWith('Book updated');
  });
});

describe('AdminBooksPage — presigned file upload', () => {
  const bookFile = () => new File(['pdf-bytes'], 'guide.pdf', { type: 'application/pdf' });

  it('requests a presigned url scoped to the chosen file, then PUTs the bytes directly to blob', async () => {
    const file = bookFile();
    global.fetch
      .mockResolvedValueOnce(jsonResponse({ books: [] })) // list
      .mockResolvedValueOnce(
        jsonResponse({
          url: 'https://store.example/upload?token=abc',
          pathname: 'books/uuid-9/guide.pdf',
        })
      )
      .mockResolvedValueOnce(jsonResponse({ url: RAW_BLOB_URL }));

    renderPage();
    await screen.findByText('No books found');
    fireEvent.click(screen.getByRole('button', { name: /New Book/ }));

    fireEvent.change(screen.getByLabelText('Book file'), { target: { files: [file] } });

    await waitFor(() =>
      expect(findAuthedCall('/api/books/upload-url', 'POST')).toBeDefined()
    );
    const [uploadUrl, uploadOpts] = findAuthedCall('/api/books/upload-url', 'POST');
    expect(uploadUrl).toBe('/api/books/upload-url');
    expect(uploadOpts.headers.Authorization).toBe('Bearer admin-token');
    expect(JSON.parse(uploadOpts.body)).toEqual({
      fileName: 'guide.pdf',
      contentType: 'application/pdf',
      size: file.size,
    });

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        'https://store.example/upload?token=abc',
        expect.objectContaining({ method: 'PUT', body: file })
      )
    );
    // the raw blob url must not be requested through our own API
    expect(findAuthedCall(RAW_BLOB_URL, 'PUT')).toBeUndefined();
  });

  it('saves the new book with the blob url returned by the direct upload', async () => {
    const file = bookFile();
    global.fetch
      .mockResolvedValueOnce(jsonResponse({ books: [] })) // list
      .mockResolvedValueOnce(
        jsonResponse({ url: 'https://store.example/upload?token=abc', pathname: 'books/u/g.pdf' })
      )
      .mockResolvedValueOnce(jsonResponse({ url: RAW_BLOB_URL }))
      .mockResolvedValueOnce(jsonResponse({ book: makeBook({ id: 'new-1' }) }, { status: 201 }));

    renderPage();
    await screen.findByText('No books found');
    fireEvent.click(screen.getByRole('button', { name: /New Book/ }));

    fireEvent.change(screen.getByLabelText('Book file'), { target: { files: [file] } });
    await waitFor(() => expect(findAuthedCall('/api/books/upload-url', 'POST')).toBeDefined());
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        'https://store.example/upload?token=abc',
        expect.objectContaining({ method: 'PUT' })
      )
    );

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'كتاب جديد' } });
    fireEvent.change(screen.getByLabelText('Author'), { target: { value: 'سارة' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(findAuthedCall('/api/books', 'POST')).toBeDefined());
    const [, options] = findAuthedCall('/api/books', 'POST');
    expect(options.headers.Authorization).toBe('Bearer admin-token');
    const body = JSON.parse(options.body);
    expect(body).toMatchObject({
      title: 'كتاب جديد',
      author: 'سارة',
      published: false,
      file_url: RAW_BLOB_URL,
      file_name: 'guide.pdf',
      file_size: file.size,
      file_type: 'application/pdf',
    });
    expect(toast.success).toHaveBeenCalledWith('Book created');
  });

  it('surfaces an upload failure without saving anything', async () => {
    const file = bookFile();
    global.fetch
      .mockResolvedValueOnce(jsonResponse({ books: [] })) // list
      .mockResolvedValueOnce(
        jsonResponse({ url: 'https://store.example/upload?token=abc', pathname: 'books/u/g.pdf' })
      )
      .mockResolvedValueOnce(jsonResponse({ error: 'nope' }, { ok: false, status: 403 }));

    renderPage();
    await screen.findByText('No books found');
    fireEvent.click(screen.getByRole('button', { name: /New Book/ }));

    fireEvent.change(screen.getByLabelText('Book file'), { target: { files: [file] } });

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(findAuthedCall('/api/books', 'POST')).toBeUndefined();
  });
});

describe('AdminBooksPage — delete', () => {
  it('deletes through the admin endpoint after confirmation', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ books: [makeBook()] }));

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');

    fireEvent.click(screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Book' }));
    // modal confirmation
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).pop());

    await waitFor(() => expect(findAuthedCall('/api/books?id=book-1', 'DELETE')).toBeDefined());
    const [, options] = findAuthedCall('/api/books?id=book-1', 'DELETE');
    expect(options.headers.Authorization).toBe('Bearer admin-token');
    expect(toast.success).toHaveBeenCalledWith('Book deleted');
  });
});

describe('BookEditor — cover image upload', () => {
  const COVER_BLOB_URL =
    'https://b4vxqhxenlflqfke.public.blob.vercel-storage.com/books/uuid-c/cover.jpg';

  it('uploads a cover through the presigned flow and keeps it in the save payload', async () => {
    const cover = new File(['img-bytes'], 'cover.jpg', { type: 'image/jpeg' });
    global.fetch
      .mockResolvedValueOnce(jsonResponse({ books: [makeBook()] })) // list
      .mockResolvedValueOnce(
        jsonResponse({
          url: 'https://store.example/cover?token=c',
          pathname: 'books/uuid-c/cover.jpg',
        })
      )
      .mockResolvedValueOnce(jsonResponse({ url: COVER_BLOB_URL })) // PUT bytes
      .mockResolvedValueOnce(jsonResponse({ book: makeBook() }));   // save

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');
    fireEvent.click(screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ }));
    await screen.findByLabelText('Title');

    fireEvent.change(screen.getByLabelText('Cover image'), { target: { files: [cover] } });

    await waitFor(() => expect(findAuthedCall('/api/books/upload-url', 'POST')).toBeDefined());
    const [, uploadOpts] = findAuthedCall('/api/books/upload-url', 'POST');
    expect(uploadOpts.headers.Authorization).toBe('Bearer admin-token');
    expect(JSON.parse(uploadOpts.body)).toEqual({
      fileName: 'cover.jpg',
      contentType: 'image/jpeg',
      size: cover.size,
    });

    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        'https://store.example/cover?token=c',
        expect.objectContaining({ method: 'PUT', body: cover })
      )
    );

    // the preview shows the blob url the direct upload returned
    expect(await screen.findByAltText('Cover preview')).toHaveAttribute(
      'src',
      COVER_BLOB_URL
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(findAuthedCall('/api/books', 'PUT')).toBeDefined());
    const body = JSON.parse(findAuthedCall('/api/books', 'PUT')[1].body);
    expect(body.cover_url).toBe(COVER_BLOB_URL);
    expect(body.file_url).toBe(RAW_BLOB_URL); // the book file is untouched
  });

  it('rejects a cover over 5MB before requesting any url', async () => {
    const big = new File([new ArrayBuffer(6 * 1024 * 1024)], 'huge.jpg', {
      type: 'image/jpeg',
    });
    global.fetch.mockResolvedValue(jsonResponse({ books: [makeBook()] }));

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');
    fireEvent.click(screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ }));
    await screen.findByLabelText('Title');

    fireEvent.change(screen.getByLabelText('Cover image'), { target: { files: [big] } });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('5MB'))
    );
    expect(findAuthedCall('/api/books/upload-url', 'POST')).toBeUndefined();
  });

  it('rejects a non-image file without touching the network', async () => {
    const notAnImage = new File(['x'], 'notes.txt', { type: 'text/plain' });
    global.fetch.mockResolvedValue(jsonResponse({ books: [makeBook()] }));

    renderPage();
    await screen.findByText('كتاب الزراعة الحديثة');
    fireEvent.click(screen.getByRole('button', { name: /كتاب الزراعة الحديثة/ }));
    await screen.findByLabelText('Title');

    fireEvent.change(screen.getByLabelText('Cover image'), {
      target: { files: [notAnImage] },
    });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('image'))
    );
    expect(findAuthedCall('/api/books/upload-url', 'POST')).toBeUndefined();
  });
});

describe('AdminPanel — books tab', () => {
  it('switches to the books tab and loads the admin catalogue', async () => {
    global.fetch.mockImplementation(url =>
      Promise.resolve(
        String(url).startsWith('/api/books')
          ? jsonResponse({ books: [makeBook()] })
          : jsonResponse({ posts: [] })
      )
    );

    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/admin-panel']}>
          <AdminPanel />
        </MemoryRouter>
      </HelmetProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /الكتب/ }));

    expect(await screen.findByText('كتاب الزراعة الحديثة')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/books?all=1',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer admin-token' }),
      })
    );
  });
});
