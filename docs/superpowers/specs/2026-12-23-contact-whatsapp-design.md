# Contact Form → WhatsApp (design)

**Date:** 2026-12-23
**Status:** Approved
**Size:** Small change

## Intent / why

The contact form on the home page currently delivers messages to an email
inbox (`CONTACT_RECIPIENT` / `Elhfnaweedowidar21@gmail.com`). The owner wants
messages to land in the **WhatsApp number shown in the contact section**
(`+20 11 02118765`) instead, because that is where they actually read them.

## Goals

- Submitting the form opens WhatsApp addressed to `201102118765` with the
  form contents pre-typed as the message.
- Remove the email delivery path entirely (WhatsApp only).
- Stop silently discarding the `phone` field the form already collects.

## Non-goals / anti-goals

- **Not** automatic server-side delivery. The message reaches the owner only
  after the visitor presses send in WhatsApp. This is inherent to the free
  deep-link approach and was accepted.
- No Meta WhatsApp Cloud API, no Twilio, no new accounts, no new dependencies,
  no env vars.
- No change to any other page or the footer/social WhatsApp links.

## Constraints

- Must work on desktop (opens WhatsApp Web) and mobile (opens the app) —
  `https://wa.me/<number>?text=<encoded>` does both.
- Project is Create React App; no backend call is needed for this flow.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **`wa.me` deep link, frontend only** | Free, zero setup, instant. Not automatic — visitor must press send. | **Chosen** (user's pick) |
| Meta WhatsApp Cloud API | Truly automatic, but needs a Meta Business account, phone verification and approved templates. | Rejected |
| Twilio WhatsApp API | Automatic and easy, but paid per message. | Rejected |
| Keep email + add WhatsApp | Email retained as a record. | Rejected — user chose **WhatsApp only** |

## The design

### 1. `src/component/contact.jsx`

- Add a module-level constant:
  ```js
  const WHATSAPP_NUMBER = '201102118765';
  ```
- Replace `handleSubmit` (currently lines 88–109) — **no `fetch`, no async**:
  ```js
  const handleSubmit = (e) => {
    e.preventDefault();

    const text = [
      `الاسم: ${formData.name}`,
      `الإيميل: ${formData.email}`,
      formData.phone ? `رقم الهاتف: ${formData.phone}` : null,
      '',
      'الرسالة:',
      formData.message,
    ].filter(Boolean).join('\n');

    window.open(
      `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );

    toast.success('تم فتح واتساب — اضغط "إرسال" لإكمال الرسالة');
    setSubmitStatus('success');
    setFormData({ name: '', email: '', phone: '', message: '' });
    setTimeout(() => setSubmitStatus(null), 5000);
  };
  ```
- Remove now-unused `isSubmitting` state and its usage on the submit button
  (the handler is synchronous, so `disabled={isSubmitting}` never flips).
- Replace the hardcoded number in `contactInfo` (line 113, display form
  `+20 11 02118765`) and in `socialLinks` (line 119, `wa.me/+201102118765`)
  with references derived from the constant.
- Change the success banner (line 231) from
  `تم إرسال رسالتك بنجاح! سنتواصل معك قريباً.` to
  `تم فتح واتساب — اضغط إرسال لإكمال الرسالة.` — the message is **not**
  sent until the visitor presses send.

### 2. Delete `api/contact.js`

Dead code once the frontend stops calling it; leaving it would keep a live
email path (and the Resend/Gmail credentials in use) against the
"WhatsApp only" requirement. `vercel.json`'s generic route
`/api/([^/]+)` → `api/$1.js` simply 404s for a missing file, so **no
`vercel.json` edit is required**.

### 3. Tests

Add `src/__tests__/contactWhatsApp.test.js` covering:

- the `wa.me` URL uses the exact number `201102118765`
- the encoded text contains name, email, message
- `phone` is included when filled and omitted when empty

## Calls made (builder may re-check)

- **`phone` is included in the message** — collected today, currently discarded.
- **Form clears on submit** — matches current behaviour; if the visitor
  closes the WhatsApp tab the text is lost. Accepted.
- **No fallback for users without WhatsApp** — `wa.me` covers web + app.

## What's left to the builder

Implement the three items above, run the new test plus the existing suite
(`npm test`), and confirm the build passes (`npm run build`).
