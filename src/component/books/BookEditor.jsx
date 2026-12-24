import { useState, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'sonner';
import { formatBytes } from '../../helpers/fileMeta';

/** Mirrors MAX_FILE_SIZE in api/books.js — the server remains authoritative. */
const MAX_FILE_SIZE = 500 * 1024 * 1024;
/** Mirrors COVER_MAX_SIZE in api/books.js — covers are display assets. */
const COVER_MAX_SIZE = 5 * 1024 * 1024;

/**
 * Admin editor for one book. The file never touches our server: selecting it
 * asks the API for a presigned PUT URL (scoped to one pathname, one content
 * type, 500 MB) and the bytes go straight to Vercel Blob; only the resulting
 * blob URL is sent along with the metadata on save.
 */
const BookEditor = ({ book, onSave, onDelete }) => {
  const { user } = useAuth();
  const [title, setTitle] = useState(book?.title || '');
  const [slug, setSlug] = useState(book?.slug || '');
  const [description, setDescription] = useState(book?.description || '');
  const [author, setAuthor] = useState(book?.author || '');
  const [category, setCategory] = useState(book?.category || '');
  const [coverUrl, setCoverUrl] = useState(book?.cover_url || '');
  const [published, setPublished] = useState(!!book?.published);
  const [uploaded, setUploaded] = useState(
    book?.file_url
      ? {
          file_url: book.file_url,
          file_name: book.file_name,
          file_size: book.file_size,
          file_type: book.file_type,
        }
      : null
  );
  const [uploading, setUploading] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const fileInputRef = useRef(null);

  const authFetch = async (url, options = {}) => {
    const token = await user.getIdToken();
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast.error(`File exceeds the maximum size limit of ${Math.round(MAX_FILE_SIZE / (1024 * 1024))}MB`);
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const issued = await authFetch('/api/books/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type,
          size: file.size,
        }),
      });
      const putRes = await fetch(issued.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error('Upload failed');
      const putData = await putRes.json().catch(() => ({}));
      const fileUrl = putData.url || `${new URL(issued.url).origin}/${issued.pathname}`;
      setUploaded({
        file_url: fileUrl,
        file_name: file.name,
        file_size: file.size,
        file_type: file.type,
      });
      toast.success('File uploaded');
    } catch (err) {
      toast.error('Failed to upload file: ' + err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCoverSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Cover must be an image (JPG, PNG, WebP, GIF)');
      e.target.value = '';
      return;
    }
    if (file.size > COVER_MAX_SIZE) {
      toast.error('Cover image exceeds the maximum size limit of 5MB');
      e.target.value = '';
      return;
    }
    setCoverUploading(true);
    try {
      const issued = await authFetch('/api/books/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type,
          size: file.size,
        }),
      });
      const putRes = await fetch(issued.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error('Upload failed');
      const putData = await putRes.json().catch(() => ({}));
      setCoverUrl(putData.url || `${new URL(issued.url).origin}/${issued.pathname}`);
      toast.success('Cover uploaded');
    } catch (err) {
      toast.error('Failed to upload cover: ' + err.message);
    } finally {
      setCoverUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = () => {
    if (!title.trim()) {
      toast.error('Title is required');
      return;
    }
    if (!uploaded?.file_url) {
      toast.error('Upload the book file first');
      return;
    }
    onSave({
      id: book?.id,
      title: title.trim(),
      slug: slug.trim(),
      description,
      author,
      category,
      cover_url: coverUrl,
      published,
      ...uploaded,
    });
  };

  const inputClass =
    'w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 outline-none transition-shadow';
  const labelClass = 'block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5';

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          {book ? 'Edit book' : 'New book'}
        </h3>
        {book?.published && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Live on /books
          </span>
        )}
      </div>

      <div className="p-6 space-y-5">
        <div>
          <label htmlFor="book-title" className={labelClass}>Title</label>
          <input
            id="book-title"
            aria-label="Title"
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Book title"
            className={inputClass}
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="book-slug" className={labelClass}>Slug</label>
            <input
              id="book-slug"
              aria-label="Slug"
              type="text"
              value={slug}
              onChange={e => setSlug(e.target.value)}
              placeholder="auto from title"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="book-category" className={labelClass}>Category</label>
            <input
              id="book-category"
              aria-label="Category"
              type="text"
              value={category}
              onChange={e => setCategory(e.target.value)}
              placeholder="e.g. زراعة"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="book-description" className={labelClass}>Description</label>
          <textarea
            id="book-description"
            aria-label="Description"
            rows={4}
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="What is this book about?"
            className={inputClass}
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="book-author" className={labelClass}>Author</label>
            <input
              id="book-author"
              aria-label="Author"
              type="text"
              value={author}
              onChange={e => setAuthor(e.target.value)}
              placeholder="Author name"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="book-cover" className={labelClass}>Cover URL</label>
            <input
              id="book-cover"
              aria-label="Cover URL"
              type="text"
              value={coverUrl}
              onChange={e => setCoverUrl(e.target.value)}
              placeholder="https://..."
              className={inputClass}
            />
            {coverUrl && coverUrl.startsWith('https://') && (
              <img
                src={coverUrl}
                alt="Cover preview"
                className="mt-2 h-24 rounded-lg object-cover border border-gray-200 dark:border-gray-600"
              />
            )}
          </div>
        </div>

        <div>
          <label htmlFor="book-cover-file" className={labelClass}>
            Cover image (JPG, PNG, WebP, GIF — max 5MB)
          </label>
          <input
            id="book-cover-file"
            aria-label="Cover image"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleCoverSelect}
            disabled={coverUploading}
            className="block w-full text-sm text-gray-600 dark:text-gray-300 file:mr-3 file:px-4 file:py-2 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 dark:file:bg-emerald-900/30 dark:file:text-emerald-400 dark:hover:file:bg-emerald-900/50 cursor-pointer disabled:opacity-60"
          />
          {coverUploading && (
            <p role="status" className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
              Uploading cover… direct to storage
            </p>
          )}
        </div>

        {/* File — presigned direct upload, bytes never pass through our API */}
        <div>
          <label htmlFor="book-file" className={labelClass}>
            Book file (PDF, EPUB, DOC, DOCX, ODT, TXT, ZIP — max 500MB)
          </label>
          <input
            id="book-file"
            ref={fileInputRef}
            aria-label="Book file"
            type="file"
            accept=".pdf,.epub,.doc,.docx,.odt,.txt,.zip"
            onChange={handleFileSelect}
            disabled={uploading}
            className="block w-full text-sm text-gray-600 dark:text-gray-300 file:mr-3 file:px-4 file:py-2 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 dark:file:bg-emerald-900/30 dark:file:text-emerald-400 dark:hover:file:bg-emerald-900/50 cursor-pointer disabled:opacity-60"
          />
          {uploading && (
            <p role="status" className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
              Uploading… direct to storage
            </p>
          )}
          {uploaded && !uploading && (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Uploaded
              </span>
              {' · '}{uploaded.file_name} · {formatBytes(uploaded.file_size)}
            </p>
          )}
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={published}
            onChange={e => setPublished(e.target.checked)}
            className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
          />
          <span className="text-sm text-gray-700 dark:text-gray-300">
            Published — visible on the public /books page
          </span>
        </label>
      </div>

      <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between gap-3">
        <div>
          {book?.id && (
            <button
              onClick={() => setShowDeleteModal(true)}
              className="px-4 py-2.5 text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
            >
              Delete Book
            </button>
          )}
        </div>
        <button
          onClick={handleSubmit}
          disabled={uploading}
          className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-all shadow-sm hover:shadow-md active:scale-95"
        >
          Save
        </button>
      </div>

      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 max-w-sm w-full shadow-2xl">
            <h4 className="text-base font-semibold text-gray-900 dark:text-gray-100 mb-2">
              Delete this book?
            </h4>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
              The file will be removed from storage too. This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { setShowDeleteModal(false); onDelete(book.id); }}
                className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-xl transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookEditor;
