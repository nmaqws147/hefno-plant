# Design: Public books/blog access + post-download subscription popup

> **SUPERSEDED (2026-12-24, human requirement change):** there is **no
> popup**. On a book download click the file downloads as before (the `<a>`
> href is never prevented) **and** the visitor is transferred to `/pricing`
> via `navigate()` in `BookDetailPage`. Everything in this document about
> `SubscriptionPromoModal`, its copy, dismissal, and popup tests is void;
> the public-access (`PUBLIC_ROUTES`) sections remain accurate.

Date: 2026-12-24 · Status: approved ("go")

## Intent

Visitors who never sign in must be able to read the blog (list **and**
posts) and browse/download books; and whenever anyone downloads a book —
signed in or not — a subscription promo popup appears as the download
starts, funneling them to `/pricing`.

## Why it's broken today

`src/component/AppRouteGuard.jsx` gates every route behind a
`PUBLIC_ROUTES` whitelist (`matchPath` with `end: true`):

- `/blog` (list) is whitelisted; **`/blog/:slug` is not** → opening any
  post redirects signed-out readers to `/login`.
- **`/books` and `/books/:slug` are absent entirely** → the whole books
  section requires login.

The APIs are already open (blog GET serves `published = 1` with no auth;
books API is fully public, verified live), and the header already shows
both links to visitors. Only the React guard blocks them.

## Goals

- Signed-out visitors reach `/books`, `/books/:slug`, `/blog`, `/blog/:slug`.
- Every book download click opens a dismissible subscription promo modal,
  regardless of auth state, with a CTA to `/pricing` (public).
- No other route changes: diagnose, weather, knowledge-base, profile,
  admin stay gated exactly as before.
- Live on hefnoplant.site after merge.

## Non-goals

- Detecting actual download *completion* (browsers give no signal for a
  302 blob download — popup shows as the download starts).
- Frequency capping (every download shows it; can add a once/day cap
  later if it annoys).
- Any API, DB, or admin changes.

## Approaches considered

**Access** — (a) add the three patterns to `PUBLIC_ROUTES` ✅ chosen:
surgical, mirrors how `/blog` already works. (b) Remove/relax the guard:
would also unlock diagnose/weather/profile — rejected. (c) Move the four
routes outside the guard in `App.js`: same effect, restructures routing
for nothing — rejected.

**Popup** — (a) self-contained modal component, open state local to
`BookDetailPage`, opened by the download `<a>` onClick ✅ chosen: one
download site exists today, no global state needed. (b) global event bus:
premature — no second trigger site exists. (c) reuse `QuotaModal`: wrong
semantics (quota exhaustion, auth-bound).

## Decisions (as approved)

- New `src/component/SubscriptionPromoModal.jsx`, Arabic copy, styled
  after existing modals (overlay, dark mode, RTL), CTA → `/pricing`,
  "لاحقاً" close.
- Trigger: `onClick` of the download link in `BookDetailPage`; browser
  follows the 302 in parallel, popup appears as the download begins.
- Shown for everyone — the component never consults `useAuth`.
- Every download click shows it (user's words); same popup signed-in or out.
- `PUBLIC_ROUTES` gains `/books`, `/books/:slug`, `/blog/:slug`.

## Constraints / conventions

- TDD: failing tests first (route-guard reachability for both auth
  states; popup appears on download click, links to `/pricing`,
  dismissible).
- Baseline preserved: 212 passed + 2 pre-existing `vodafoneCashFlow`
  failures; build exit 0.
- No new dependencies; no env values; Arabic for public UI copy.
- Delivery: feature branch → tests/build → merge to `main` → push →
  live verify on hefnoplant.site (established pattern).

## What's left to the builder

Test list, implementation, verification, deploy.
