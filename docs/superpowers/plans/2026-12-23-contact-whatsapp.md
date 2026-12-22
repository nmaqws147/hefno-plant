# Contact Form → WhatsApp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route the home-page contact form to WhatsApp (`201102118765`) via a `wa.me` deep link, and remove the email delivery path.

**Architecture:** A pure, unit-tested helper builds the `wa.me` URL from the form state; `contact.jsx` calls `window.open` with it instead of `fetch('/api/contact')`. The now-unused `api/contact.js` serverless function is deleted. No backend call, no new dependencies, no env vars.

**Tech Stack:** React 19 (Create React App), Jest + @testing-library/react, `sonner` toasts.

**Spec:** `docs/superpowers/specs/2026-12-23-contact-whatsapp-design.md`

## Global Constraints

- WhatsApp number is exactly `201102118765` (no `+`, no spaces) — appears in the URL as `https://wa.me/201102118765`.
- Display form of the same number is `+20 11 02118765` (used in the contact-info card).
- Message is built in Arabic, in this field order: name, email, phone (only when non-empty), blank line, `الرسالة:`, message.
- `phone` is omitted entirely when it is empty or whitespace-only — never rendered as an empty `رقم الهاتف:` line.
- No `fetch`, no async, no server round-trip in `handleSubmit`.
- No new npm dependencies and no new environment variables.
- Success copy after submit is `تم فتح واتساب — اضغط "إرسال" لإكمال الرسالة` (toast) and `تم فتح واتساب — اضغط إرسال لإكمال الرسالة.` (inline banner).
- The old email copy `تم إرسال رسالتك بنجاح! سنتواصل معك قريباً.` must no longer appear anywhere.
- Project-wide: `npm test` must stay green and `npm run build` must succeed.

## Review Focus

1. **`phone` filled vs. empty** — an empty phone must vanish from the message rather than producing a bare `رقم الهاتف:` line. Test: `buildWhatsAppUrl` with `phone: '   '` produces a URL whose decoded text has no `رقم الهاتف` in it (Task 1).
2. **Characters that break a query string** — an Arabic message containing `&`, `#`, `?`, `+` and `%` must survive `encodeURIComponent` so the whole message arrives intact. Test: decode the URL's `text` param back to the exact original string (Task 1).
3. **Stale success copy** — after the change the UI must not claim the message was already sent. Test: component test asserts the inline banner text is the new WhatsApp wording and that `تم إرسال رسالتك بنجاح` is not rendered (Task 2).
4. **`window.open` never fires / wrong URL** — a regression back to `fetch('/api/contact')` would silently re-introduce email. Test: component test spies on `window.open` and asserts it is called exactly once with a URL beginning `https://wa.me/201102118765?text=`, and asserts `global.fetch` is not called (Task 2).
5. **Orphaned email path** — `api/contact.js` left in place would keep the Resend/Gmail credentials wired up against the "WhatsApp only" requirement. Test: shell assertion that the file is gone and no source file references `api/contact` (Task 3).

---

### Task 1: WhatsApp URL helper

**Files:**
- Create: `src/utils/whatsapp.js`
- Test: `src/utils/__tests__/whatsapp.test.js`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `WHATSAPP_NUMBER: string` (value `201102118765`) and
  `buildWhatsAppUrl({ name, email, phone, message }: { name: string, email: string, phone?: string, message: string }): string` — returns a fully encoded `https://wa.me/<WHATSAPP_NUMBER>?text=<encoded>` URL. Task 2 imports both.

- [ ] **Step 1: Write the failing test**

Create `src/utils/__tests__/whatsapp.test.js`:

```js
import { WHATSAPP_NUMBER, buildWhatsAppUrl } from '../whatsapp';

const base = {
  name: 'أحمد محمد',
  email: 'ahmed@example.com',
  phone: '+201102118765',
  message: 'استفسار عن المبيدات',
};

const textOf = (url) => decodeURIComponent(url.split('?text=')[1]);

describe('WHATSAPP_NUMBER', () => {
  test('is the bare digits of the contact number', () => {
    expect(WHATSAPP_NUMBER).toBe('201102118765');
  });
});

describe('buildWhatsAppUrl', () => {
  test('targets wa.me with the exact number', () => {
    const url = buildWhatsAppUrl(base);
    expect(url.startsWith('https://wa.me/201102118765?text=')).toBe(true);
    expect(url).toBe(`https://wa.me/201102118765?text=${encodeURIComponent(textOf(url))}`);
  });

  test('includes name, email, phone and message in order', () => {
    const lines = textOf(buildWhatsAppUrl(base)).split('\n');
    expect(lines[0]).toBe('الاسم: أحمد محمد');
    expect(lines[1]).toBe('الإيميل: ahmed@example.com');
    expect(lines[2]).toBe('رقم الهاتف: +201102118765');
    expect(lines[3]).toBe('');
    expect(lines[4]).toBe('الرسالة:');
    expect(lines[5]).toBe('استفسار عن المبيدات');
  });

  test.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['undefined', undefined],
  ])('omits the phone line when phone is %s', (_label, phone) => {
    const text = textOf(buildWhatsAppUrl({ ...base, phone }));
    expect(text).not.toContain('رقم الهاتف');
    expect(text.split('\n')).toHaveLength(5);
  });

  test('round-trips characters that would break a query string', () => {
    const message = 'عنوان: A&B?C#D+E%F 100% — ؟؟';
    const text = textOf(buildWhatsAppUrl({ ...base, phone: '', message }));
    expect(text).toContain(message);
    expect(buildWhatsAppUrl({ ...base, message })).not.toMatch(/[&#?+]/);
  });

  test('trims the phone before deciding whether to include it', () => {
    const text = textOf(buildWhatsAppUrl({ ...base, phone: '  +20 100 000 0000  ' }));
    expect(text).toContain('رقم الهاتف: +20 100 000 0000');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd ~/Downloads/Hefno-Plant-Delivared && npx jest src/utils/__tests__/whatsapp.test.js`
Expected: FAIL — module `../whatsapp` not found.

- [ ] **Step 3: Implement `src/utils/whatsapp.js`**

Export `WHATSAPP_NUMBER = '201102118765'` and `buildWhatsAppUrl({ name, email, phone, message })`. Body: join the six lines, filtering out the phone line when `phone` is `undefined`, `null`, or trims to `''`; then return `` `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}` ``.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest src/utils/__tests__/whatsapp.test.js`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/whatsapp.js src/utils/__tests__/whatsapp.test.js
git commit -m "feat: add WhatsApp URL builder for contact form"
```

---

### Task 2: Wire the contact form to WhatsApp

**Files:**
- Modify: `src/component/contact.jsx`
- Test: `src/__tests__/contactWhatsApp.test.js`

**Interfaces:**
- Consumes: `WHATSAPP_NUMBER` and `buildWhatsAppUrl` from Task 1 (`src/utils/whatsapp`).
- Produces: `ContactSection` (default export, unchanged) that opens WhatsApp on submit and never calls `fetch`. Task 3 relies on nothing from this task beyond the absence of `/api/contact` references.

- [ ] **Step 1: Write the failing test**

Create `src/__tests__/contactWhatsApp.test.js`:

```jsx
import { render, screen, fireEvent } from '@testing-library/react';
import ContactSection from '../component/contact';

describe('ContactSection WhatsApp submit', () => {
  beforeEach(() => {
    window.open = jest.fn();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('opens wa.me with the form contents and never calls the API', () => {
    render(<ContactSection />);

    fireEvent.change(screen.getByPlaceholderText('اسمك'), { target: { value: 'سارة' } });
    fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 's@mail.com' } });
    fireEvent.change(screen.getByPlaceholderText('+20 XXX XXX XXXX'), { target: { value: '+201000000000' } });
    fireEvent.change(screen.getByPlaceholderText('اكتب رسالتك هنا...'), { target: { value: 'مرحبا' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال الرسالة/ }));

    expect(global.fetch).not.toHaveBeenCalled();
    expect(window.open).toHaveBeenCalledTimes(1);

    const [url] = window.open.mock.calls[0];
    expect(url.startsWith('https://wa.me/201102118765?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toContain('مرحبا');
    expect(decodeURIComponent(url.split('?text=')[1])).toContain('رقم الهاتف: +201000000000');
  });

  test('shows WhatsApp wording, not the old email confirmation', async () => {
    render(<ContactSection />);
    fireEvent.change(screen.getByPlaceholderText('اسمك'), { target: { value: 'سارة' } });
    fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 's@mail.com' } });
    fireEvent.change(screen.getByPlaceholderText('اكتب رسالتك هنا...'), { target: { value: 'مرحبا' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال الرسالة/ }));

    expect(await screen.findByText(/تم فتح واتساب/)).toBeInTheDocument();
    expect(screen.queryByText(/تم إرسال رسالتك بنجاح/)).not.toBeInTheDocument();
  });
});
```

> **Locator note:** the form's `<label>` elements are siblings of their `<input>`s with no `htmlFor`/`id` pairing (`contact.jsx` lines 170–214), so `getByLabelText` cannot resolve them. Use `getByPlaceholderText` as written above. Do not "fix" the test by switching to `getByLabelText` — changing the markup is out of scope for this plan.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest src/__tests__/contactWhatsApp.test.js`
Expected: FAIL — the first test fails on `window.open` not called (the component still `fetch`es).

- [ ] **Step 3: Rework `handleSubmit` in `src/component/contact.jsx`**

Import `{ buildWhatsAppUrl }` from `../utils/whatsapp`. Replace lines 88–109 with a **synchronous, non-async** handler: `e.preventDefault()`, `window.open(buildWhatsAppUrl(formData), '_blank', 'noopener,noreferrer')`, then `toast.success('تم فتح واتساب — اضغط "إرسال" لإكمال الرسالة')`, `setSubmitStatus('success')`, reset `formData` to the four empty strings, `setTimeout(...5000)`.

Also in the same file:
- Delete the now-unused `isSubmitting` state and the `disabled={isSubmitting}` / `isSubmitting ? "جاري الإرسال..."` branch on the submit button, so it always reads `إرسال الرسالة` with the `Send` icon.
- Replace the literal `+20 11 02118765` (line 113) and `https://wa.me/+201102118765` (line 119) with values derived from `WHATSAPP_NUMBER`: display `+${WHATSAPP_NUMBER.slice(0,2)} ${WHATSAPP_NUMBER.slice(2,4)} ${WHATSAPP_NUMBER.slice(4,7)} ${WHATSAPP_NUMBER.slice(7)}` and link `https://wa.me/${WHATSAPP_NUMBER}`.
- Change the inline banner (line 231) to `تم فتح واتساب — اضغط إرسال لإكمال الرسالة.`

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest src/__tests__/contactWhatsApp.test.js`
Expected: PASS, 2 tests.

- [ ] **Step 5: Run the full suite**

Run: `npx jest`
Expected: PASS — no regressions in the 8 existing `src/__tests__` files plus `src/utils/__tests__`.

- [ ] **Step 6: Commit**

```bash
git add src/component/contact.jsx src/__tests__/contactWhatsApp.test.js
git commit -m "feat: send contact form messages to WhatsApp instead of email"
```

---

### Task 3: Remove the email endpoint and verify

**Files:**
- Delete: `api/contact.js`
- Verify: `vercel.json` (read only — no edit expected)

**Interfaces:**
- Consumes: Task 2's guarantee that nothing calls `/api/contact`.
- Produces: a build with no contact email path.

- [ ] **Step 1: Confirm nothing still references the endpoint**

Run: `grep -rn "api/contact" src api --include=*.js --include=*.jsx || true`
Expected: no output. If anything is found, stop and report it — that is a Task 2 gap, not something to paper over here.

- [ ] **Step 2: Delete the endpoint**

Run: `git rm api/contact.js`

- [ ] **Step 3: Verify the Vercel route degrades cleanly**

Run: `grep -n "contact" vercel.json || true`
Expected: no output — `api/contact.js` is only reached through the generic `/api/([^/]+)` route, so no `vercel.json` edit is needed. If `contact` does appear in `vercel.json`, remove that entry and re-run.

- [ ] **Step 4: Run the full suite and the production build**

Run: `npx jest && npm run build`
Expected: tests PASS; build completes with `Compiled successfully` (the `prebuild` OG-image script runs first).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: remove unused contact email endpoint"
```
