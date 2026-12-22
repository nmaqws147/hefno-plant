export const WHATSAPP_NUMBER = '201102118765';

/**
 * Builds a `wa.me` deep link prefilled with the contact-form contents.
 * The phone line is dropped entirely when the field is blank so the
 * message never carries an empty `رقم الهاتف:` line.
 */
export function buildWhatsAppUrl({ name, email, phone, message } = {}) {
  const trimmedPhone = typeof phone === 'string' ? phone.trim() : '';

  const lines = [
    `الاسم: ${name ?? ''}`,
    `الإيميل: ${email ?? ''}`,
    ...(trimmedPhone ? [`رقم الهاتف: ${trimmedPhone}`] : []),
    '',
    'الرسالة:',
    `${message ?? ''}`,
  ];

  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}
