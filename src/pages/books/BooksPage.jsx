import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import BookCard from '../../component/books/BookCard';
import SEO from '../../component/SEO';
import { makeBreadcrumbs, makeCollection } from '../../component/structuredData';

const Skeleton = () => (
  <div className="rounded-2xl bg-[#f0ece4] dark:bg-[#1d1d1d] overflow-hidden animate-pulse">
    <div className="aspect-[16/9] bg-[#e8e3d8] dark:bg-[#2a2a2a]" />
    <div className="p-5 space-y-3">
      <div className="h-5 w-3/4 bg-[#e8e3d8] dark:bg-[#2a2a2a] rounded" />
      <div className="h-4 w-1/2 bg-[#e8e3d8] dark:bg-[#2a2a2a] rounded" />
      <div className="h-3 w-24 bg-[#e8e3d8] dark:bg-[#2a2a2a] rounded" />
    </div>
  </div>
);

const BooksPage = () => {
  const [books, setBooks] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch('/api/books')
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(data => {
        if (data.error) throw new Error(data.error);
        setBooks(data.books || []);
      })
      .catch(err => {
        setError(err.message);
      });
  }, []);

  return (
    <div className="min-h-screen bg-[#faf7f2] dark:bg-[#0f0f0e]" dir="rtl">
      <SEO
        title="الكتب الزراعية"
        description="مكتبة Hefno-Plant — كتب ومراجع زراعية متخصصة متاحة للتحميل المباشر."
        url="/books"
        keywords="كتب زراعية, تحميل كتب, مراجع زراعية, زراعة"
        breadcrumbs={makeBreadcrumbs('/books')}
        jsonLd={makeCollection(
          'الكتب الزراعية',
          '/books',
          'مكتبة Hefno-Plant — كتب ومراجع زراعية متخصصة متاحة للتحميل المباشر.'
        )}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
        {/* Hero Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#2d2a24] dark:text-white">
            الكتب
          </h1>
          <div className="mt-4 w-12 h-1 bg-[#4a7c59] dark:bg-[#6da07b] rounded-full" />
          <p className="mt-6 text-lg text-[#8a8580] dark:text-[#a1a1aa] max-w-xl leading-relaxed">
            مكتبة Hefno-Plant — كتب ومراجع زراعية للتحميل المباشر
          </p>
        </motion.div>

        {/* Loading State */}
        {!books && !error && (
          <div
            role="status"
            aria-label="جارٍ تحميل الكتب"
            className="mt-16 grid md:grid-cols-2 lg:grid-cols-3 gap-8"
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} />
            ))}
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="mt-24 text-center" role="alert">
            <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-[#f0ece4] dark:bg-[#1d1d1d] flex items-center justify-center">
              <svg className="w-8 h-8 text-[#8a8580] dark:text-[#6b7280]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <p className="text-[#8a8580] dark:text-[#a1a1aa] mb-4">تعذّر تحميل الكتب</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4a7c59] hover:bg-[#3d6b4b] text-white text-sm font-medium transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              إعادة المحاولة
            </button>
          </div>
        )}

        {/* Empty State */}
        {!error && books && books.length === 0 && (
          <div className="mt-24 text-center">
            <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-[#f0ece4] dark:bg-[#1d1d1d] flex items-center justify-center">
              <svg className="w-8 h-8 text-[#8a8580] dark:text-[#6b7280]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <p className="text-[#8a8580] dark:text-[#a1a1aa] text-lg">لا توجد كتب متاحة حالياً</p>
            <p className="text-sm text-[#8a8580] dark:text-[#d4cfc8] mt-2">
              عد قريباً — نضيف كتباً جديدة بانتظام
            </p>
          </div>
        )}

        {/* Books Grid */}
        {books && books.length > 0 && (
          <div className="mt-16 grid md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {books.map((book, i) => (
              <BookCard key={book.id} book={book} index={i} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default BooksPage;
