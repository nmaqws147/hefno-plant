import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import SEO from '../../component/SEO';
import ImagePlaceholder from '../../component/ImagePlaceholder';
import { makeBreadcrumbs, makeBook } from '../../component/structuredData';
import { formatBytes, typeLabel } from '../../helpers/fileMeta';

/**
 * Public book detail. The only download affordance is an <a> to
 * /api/books/download/:id — the gated endpoint that checks `published = 1`
 * and 302s to the file. The raw blob URL (file_url) never enters this page:
 * the public API strips it, and this component never asks for it.
 */
const BookDetailPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [heroImgError, setHeroImgError] = useState(false);

  useEffect(() => {
    fetch(`/api/books?slug=${encodeURIComponent(slug)}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        if (data.error || !data.book) throw new Error(data.error || 'Book not found');
        setBook(data.book);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [slug]);

  if (loading) {
    return (
      <div
        role="status"
        className="min-h-screen bg-[#faf7f2] dark:bg-[#0f0f0e] flex flex-col items-center justify-center gap-6"
      >
        <div className="w-10 h-10 border-2 border-[#d4cfc8] dark:border-[#333] border-t-[#4a7c59] dark:border-t-[#6da07b] rounded-full animate-spin" />
        <span className="text-sm text-[#8a8580] dark:text-[#d4cfc8]">جارٍ تحميل الكتاب</span>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="min-h-screen bg-[#faf7f2] dark:bg-[#0f0f0e] flex items-center justify-center">
        <div className="text-center px-4">
          <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-[#e8e3d8] dark:bg-[#1d1d1d] flex items-center justify-center">
            <svg className="w-8 h-8 text-[#8a8580] dark:text-[#6b7280]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-[#2d2a24] dark:text-white mb-3">الكتاب غير موجود</h1>
          <p className="text-[#8a8580] dark:text-[#a1a1aa] mb-6">
            الكتاب الذي تبحث عنه غير موجود أو لم يُنشر بعد.
          </p>
          <Link
            to="/books"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4a7c59] hover:bg-[#3d6b4b] text-white text-sm font-medium transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            العودة إلى الكتب
          </Link>
        </div>
      </div>
    );
  }

  const type = typeLabel(book.file_type);

  return (
    <div className="min-h-screen bg-[#faf7f2] dark:bg-[#0f0f0e]" dir="rtl">
      <SEO
        title={book.title}
        description={book.description || `كتاب زراعي متاح للتحميل المباشر${book.author ? ` — تأليف ${book.author}` : ''}`}
        image={book.cover_url?.startsWith('https://') ? book.cover_url : ''}
        url={`/books/${book.slug}`}
        breadcrumbs={makeBreadcrumbs(`/books/${book.slug}`, { [book.slug]: book.title })}
        jsonLd={makeBook(book)}
      />

      {/* Hero Section */}
      <div className="relative w-full h-[40vh] min-h-[350px] sm:min-h-[420px] overflow-hidden">
        {book.cover_url?.startsWith('https://') && !heroImgError ? (
          <img
            src={book.cover_url}
            alt={book.title}
            className="w-full h-full object-cover"
            fetchpriority="high"
            onError={() => setHeroImgError(true)}
          />
        ) : (
          <ImagePlaceholder className="w-full h-full" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#2d5a27]/90 via-[#2d5a27]/40 to-transparent" />

        <Link
          to="/books"
          className="absolute top-6 right-6 sm:top-8 sm:right-8 z-10 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-white/80 hover:text-white bg-white/10 hover:bg-white/20 backdrop-blur-sm transition-all"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          رجوع
        </Link>

        <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 lg:p-16 max-w-5xl mx-auto">
          {book.category && (
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-medium uppercase tracking-wider bg-white/15 backdrop-blur-sm text-[#e8dcc4] dark:text-white/90 mb-3">
              {book.category}
            </span>
          )}
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="text-3xl sm:text-4xl lg:text-5xl xl:text-6xl font-bold text-white leading-[1.1] tracking-tight max-w-4xl"
          >
            {book.title}
          </motion.h1>
          <div className="flex flex-wrap items-center gap-4 mt-5 text-sm text-white/60">
            {book.author && <span>تأليف: {book.author}</span>}
            <time dateTime={book.created_at}>
              {new Date(book.created_at).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </time>
          </div>
        </div>
      </div>

      {/* Content */}
      <article className="max-w-[720px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
        {book.description && (
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="text-base sm:text-lg text-[#2d2a24] dark:text-white/85 leading-[1.85]"
          >
            {book.description}
          </motion.p>
        )}

        {/* Download card */}
        <div className="mt-10 rounded-2xl border border-[#e8e3d8] dark:border-[#2a2a2a] bg-white dark:bg-[#1d1d1d] p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="text-sm text-[#8a8580] dark:text-[#a1a1aa]">الملف المتاح للتحميل</p>
              <div className="mt-2 flex items-center gap-3 text-[#2d2a24] dark:text-white">
                <span className="text-lg font-semibold">{formatBytes(book.file_size)}</span>
                {type && (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#4a7c59]/10 text-[#4a7c59] dark:bg-[#6da07b]/10 dark:text-[#6da07b]">
                    {type}
                  </span>
                )}
              </div>
            </div>
            <a
              href={`/api/books/download/${book.id}`}
              onClick={(e) => {
                // Modified clicks (ctrl/cmd/shift) open the download
                // elsewhere — don't yank the current tab to /pricing.
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                navigate('/pricing');
              }}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#4a7c59] hover:bg-[#3d6b4b] text-white text-sm font-medium transition-colors shadow-sm"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              تحميل الكتاب
            </a>
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-12 pt-8 border-t border-[#e8e3d8] dark:border-[#2a2a2a] flex justify-start">
          <Link
            to="/books"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-[#2d2a24] dark:text-white bg-white dark:bg-[#1d1d1d] border border-[#e8e3d8] dark:border-[#2a2a2a] hover:border-[#4a7c59]/20 dark:hover:border-[#6da07b]/20 transition-all shadow-sm"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            كل الكتب
          </Link>
        </div>
      </article>
    </div>
  );
};

export default BookDetailPage;
