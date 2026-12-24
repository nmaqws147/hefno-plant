# Public Books/Blog Access + Post-Download Subscription Popup Implementation Plan

> **SUPERSEDED (2026-12-24, human requirement change):** the popup was
> replaced mid-implementation. The shipped behavior: clicking the book
> download `<a>` downloads the file **and** transfers the visitor to
> `/pricing` (`onClick={() => navigate('/pricing')}`, no `preventDefault`).
> `SubscriptionPromoModal` does not exist; Task 2's component code, its 4
> popup tests, the "Expected 222 passed" count, and the Task-3 spot-check
> wording ("popup appears") are void. Shipped suite: 219 passed + 2
> pre-existing failures. Task 1 (whitelist) and Task 3 (verification/
> delivery) stand as written. Correct spot-check: open `/books`
> signed-out → click a book download → file downloads **and** the tab
> lands on `/pricing`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-out visitors can read blog posts and browse/download books, and every book download click opens a dismissible Arabic subscription promo popup (CTA → `/pricing`) regardless of auth state.

**Architecture:** Three surgical changes: add three route patterns to the `PUBLIC_ROUTES` whitelist in `AppRouteGuard.jsx`; a new self-contained `SubscriptionPromoModal` component whose open state lives in `BookDetailPage`, opened by the existing download `<a>`'s `onClick` (no `preventDefault`, so the 302 download proceeds). No API, DB, auth, or admin changes.

**Tech Stack:** React 18 + react-router-dom v6 (CRA), Jest + React Testing Library. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-public-books-blog-subscription-popup-design.md`

## Global Constraints

- TDD strictly: failing test → watch it fail → minimal implementation → watch it pass → commit.
- Baseline preserved exactly: **212 passed + 2 pre-existing `vodafoneCashFlow` failures**; `DISABLE_ESLINT_PLUGIN=true CI=true npm run build` exit 0; source files lint clean (test files may carry the known shared `import/first` class only).
- No new dependencies, no env values, no secrets in code.
- Public UI copy is Arabic; exact strings: title `✨ خطوتك التالية مع Hefno-Plant`, body `تم تحميل الكتاب! اكتشف الميزات المتقدمة واحصل على كل ما يخصّك بالاشتراك.`, CTA `عرض الباقات`, dismiss `لاحقاً`.
- **`SubscriptionPromoModal` must never import or call `useAuth`** — the popup shows for everyone.
- Work on branch `2026-12-24-public-access-popup` (created from `main`); merge to `main` only after Task 3 is green; then push and live-verify (established pattern).
- Test commands: `CI=true npx react-scripts test --watchAll=false <path>`; lint: `npx eslint --ext .js,.jsx <paths>`.

## Review Focus

Input classes/failures no single happy-path test covers — each pinned to its owning task:

1. **Signed-out reader opening `/blog/:slug`** — was redirected to login; must render content → Task 1 test.each case `/blog/my-post`.
2. **Guard over-opening** — whitelisting must not leak protected routes (`/diagnose`, `/profile`) → Task 1 test asserting redirect to `/login?redirect=%2Fdiagnose` with content absent.
3. **Download cancelled by the new onClick** — the file must still download → Task 2 asserts ` MouseEvent('click', …).defaultPrevented === false` on the download anchor after the handler runs.
4. **Popup accidentally auth-bound** — must work with no AuthContext → Task 2 suite renders provider-free; `useAuth` returns `null` without a provider (`AuthContext.jsx:6,113`), so any `useAuth()` call in the modal throws and fails every popup test. Signed-in users share this single code path (component never reads auth — spec decision).
5. **Popup on page load / shown only once** — must stay hidden until a download click and reappear on every later download after dismissal → Task 2 tests 1 and 4.

---

### Task 1: Public route whitelist

**Files:**
- Modify: `src/component/AppRouteGuard.jsx`
- Test: Create: `src/__tests__/appRouteGuard.test.js`

**Interfaces:**
- Consumes: existing `useAuth()` → `{ user, loading }` (mocked in tests); existing `PUBLIC_ROUTES` array + `isPublicRoute` (`matchPath`, `end: true`).
- Produces: behavior contract — signed-out visitors at `/books`, `/books/:slug`, `/blog/:slug` render children; all other non-whitelisted paths still redirect to `/login?redirect=<encoded path>`. No exports change.

- [ ] **Step 1: Create the branch**

```bash
git checkout -b 2026-12-24-public-access-popup
```

- [ ] **Step 2: Write the failing tests**

Create `src/__tests__/appRouteGuard.test.js`:

```jsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import AppRouteGuard from '../component/AppRouteGuard';
import { useAuth } from '../context/AuthContext';

jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <LocationProbe />
      <AppRouteGuard>
        <div>guarded content</div>
      </AppRouteGuard>
    </MemoryRouter>
  );

test.each(['/books', '/books/agriculture-modern', '/blog/my-post'])(
  'renders content for a signed-out visitor at %s',
  (path) => {
    useAuth.mockReturnValue({ user: null, loading: false });
    renderAt(path);
    expect(screen.getByText('guarded content')).toBeInTheDocument();
  }
);

test('keeps a protected route redirecting signed-out visitors to login with a redirect param', () => {
  useAuth.mockReturnValue({ user: null, loading: false });
  renderAt('/diagnose');
  expect(screen.queryByText('guarded content')).not.toBeInTheDocument();
  expect(screen.getByTestId('location').textContent).toBe('/login?redirect=%2Fdiagnose');
});

test('renders content for a signed-in user at /books', () => {
  useAuth.mockReturnValue({ user: { uid: 'u1' }, loading: false });
  renderAt('/books');
  expect(screen.getByText('guarded content')).toBeInTheDocument();
});

test('still shows the loader instead of content while auth is loading', () => {
  useAuth.mockReturnValue({ user: null, loading: true });
  renderAt('/books');
  expect(screen.queryByText('guarded content')).not.toBeInTheDocument();
});
```

- [ ] **Step 3: Run the tests, confirm the right ones fail**

Run: `CI=true npx react-scripts test --watchAll=false src/__tests__/appRouteGuard.test.js`
Expected: **3 FAIL** (the three `test.each` public-route cases — content absent because the guard redirects), **3 PASS** (protected-redirect pin, signed-in pin, loading pin).

- [ ] **Step 4: Implement the whitelist**

In `src/component/AppRouteGuard.jsx`, add three entries to `PUBLIC_ROUTES` (keep `/blog`, keep `end: true` semantics untouched):

```js
'/books',
'/books/:slug',
'/blog/:slug',
```

No other change to the file.

- [ ] **Step 5: Run the tests, confirm all pass**

Run: `CI=true npx react-scripts test --watchAll=false src/__tests__/appRouteGuard.test.js`
Expected: 6 passed, 6 total.

- [ ] **Step 6: Commit**

```bash
git add src/component/AppRouteGuard.jsx src/__tests__/appRouteGuard.test.js
git commit -m "feat: open books and blog posts to signed-out visitors"
```

---

### Task 2: Subscription promo popup on book download

**Files:**
- Create: `src/component/SubscriptionPromoModal.jsx`
- Modify: `src/pages/books/BookDetailPage.jsx`
- Test: Modify: `src/__tests__/booksPages.test.js`

**Interfaces:**
- Produces: `SubscriptionPromoModal({ open: boolean, onClose: () => void }) => ReactNode` — returns `null` when `!open`; when open renders a fixed-overlay dialog (RTL, dark-mode classes, modal styling per `QuotaModal`: overlay closes on click, card stops propagation) containing the exact Arabic copy from Global Constraints, a react-router `Link` to `/pricing` (label `عرض الباقات`, calls `onClose` on click), and a `لاحقاً` close button. **No `useAuth` import.**
- Consumes: `BookDetailPage`'s download anchor (`href={/api/books/download/${book.id}}`, accessible name `تحميل الكتاب`), its already-imported `useState` and `Link` patterns.

- [ ] **Step 1: Write the failing tests**

In `src/__tests__/booksPages.test.js`: extend the import on line 11 to `{ render, screen, fireEvent }`, and add these four tests inside `describe('BookDetailPage — public detail and download', …)`:

```jsx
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
  expect(screen.getByText(/خطوتك التالية مع Hefno-Plant/)).toBeInTheDocument();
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
```

Note: this suite renders with **no AuthContext provider** — that is Review Focus item 4's pin; a `useAuth()` call in the modal throws and fails all four tests.

- [ ] **Step 2: Run the tests, confirm the right ones fail**

Run: `CI=true npx react-scripts test --watchAll=false src/__tests__/booksPages.test.js`
Expected: **4 FAIL** (popup absent — feature missing), **17 PASS** (all existing tests, including the hidden-today pin and the download-href test, unaffected).

- [ ] **Step 3: Implement `SubscriptionPromoModal`**

Create `src/component/SubscriptionPromoModal.jsx`: default export, props `{ open, onClose }`, `if (!open) return null`. Overlay: `fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4` with `onClick={onClose}`, `dir="rtl"`. Card: `w-full max-w-md rounded-2xl bg-white dark:bg-[#1d1d1d] p-6 shadow-xl` with `onClick={(e) => e.stopPropagation()}`. Inside: `<h2>` with `✨ خطوتك التالية مع Hefno-Plant`, `<p>` with `تم تحميل الكتاب! اكتشف الميزات المتقدمة واحصل على كل ما يخصّك بالاشتراك.`, then a row with `<Link to="/pricing" onClick={onClose}>عرض الباقات</Link>` (primary style: `bg-[#4a7c59] hover:bg-[#3d6b4b] text-white`) and `<button type="button" onClick={onClose}>لاحقاً</button>` (neutral style). Follow `QuotaModal`'s class conventions for text colors and dark mode. **No `useAuth`, no other imports besides `react-router-dom`.**

- [ ] **Step 4: Wire it into `BookDetailPage`**

- Add `const [showPromo, setShowPromo] = useState(false);` with the other state.
- Add `onClick={() => setShowPromo(true)}` to the download `<a>` — **no `preventDefault`, no other attribute changes** (href must stay `/api/books/download/${book.id}`).
- Render `<SubscriptionPromoModal open={showPromo} onClose={() => setShowPromo(false)} />` after the footer actions block, plus the import.

- [ ] **Step 5: Run the tests, confirm all pass**

Run: `CI=true npx react-scripts test --watchAll=false src/__tests__/booksPages.test.js`
Expected: 21 passed, 21 total (17 existing + 4 new).

- [ ] **Step 6: Commit**

```bash
git add src/component/SubscriptionPromoModal.jsx src/pages/books/BookDetailPage.jsx src/__tests__/booksPages.test.js
git commit -m "feat: show subscription promo popup after a book download click"
```

---

### Task 3: Verification and delivery

**Files:** none created; branch merge + push.

**Interfaces:** consumes Tasks 1–2 (all tests green on the branch).

- [ ] **Step 1: Full suite**

Run: `CI=true npx react-scripts test --watchAll=false`
Expected: **222 passed, 2 failed** — the 2 are the pre-existing `vodafoneCashFlow` pair only (baseline 212 + 6 + 4 = 222). Any other failure: stop, investigate, do not merge.

- [ ] **Step 2: Build + lint**

Run: `DISABLE_ESLINT_PLUGIN=true CI=true npm run build` → `Compiled successfully`, exit 0.
Run: `npx eslint --ext .js,.jsx src/component/AppRouteGuard.jsx src/component/SubscriptionPromoModal.jsx src/pages/books/BookDetailPage.jsx` → exit 0 (test files excluded: shared `import/first` class only).

- [ ] **Step 3: Merge and push**

```bash
git checkout main
git merge --no-edit 2026-12-24-public-access-popup
git branch -d 2026-12-24-public-access-popup
git push origin main
```

- [ ] **Step 4: Live verification (curl)**

```bash
curl -s -o /dev/null -w '%{http_code}' https://hefnoplant.site/books            # 200
curl -s -o /dev/null -w '%{http_code}' https://hefnoplant.site/blog             # 200
curl -s https://hefnoplant.site/sitemap.xml | grep -c '<loc>https://hefnoplant.site/books'   # >= 1
curl -s https://hefnoplant.site/api/books                                        # {"books":...} 200
curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"title":"x"}' https://hefnoplant.site/api/books   # 401 (admin still gated)
```

The route-guard and popup behavior are client-side — proven by Tasks 1–2 suites; ask the human partner to spot-check in a browser (open `/books` and a blog post signed-out; click a book download → popup appears; file still downloads).

- [ ] **Step 5: Report**

Report results (suite/build/lint/live) and the browser spot-check request to the human partner; stop for approval as usual.
