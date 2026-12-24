import { Link } from 'react-router-dom';

/**
 * Subscription promo shown as a book download starts.
 *
 * Deliberately auth-agnostic: signed-in and signed-out visitors both see
 * it, so this component never imports useAuth (a useAuth call here would
 * throw for provider-free visitors — pinned by booksPages tests).
 *
 * Overlay click and the لاحقاً button both dismiss; the CTA goes to the
 * public /pricing page, which visitors can reach without signing in.
 */
export default function SubscriptionPromoModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="اشتراك Hefno-Plant"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1d1d1d] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-bold text-[#2d2a24] dark:text-white mb-2">
          ✨ خطوتك التالية مع Hefno-Plant
        </h2>
        <p className="text-sm text-[#8a8580] dark:text-[#a1a1aa] mb-6">
          تم تحميل الكتاب! اكتشف الميزات المتقدمة واحصل على كل ما يخصّك بالاشتراك.
        </p>
        <div className="flex items-center gap-3">
          <Link
            to="/pricing"
            onClick={onClose}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#4a7c59] hover:bg-[#3d6b4b] text-white text-sm font-medium transition-colors"
          >
            عرض الباقات
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-medium text-[#8a8580] dark:text-[#a1a1aa] hover:text-[#2d2a24] dark:hover:text-white transition-colors"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
}
