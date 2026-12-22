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
    const url = buildWhatsAppUrl({ ...base, phone: '', message });
    expect(textOf(url)).toContain(message);
    // Only the payload must be free of raw delimiters — the URL itself
    // legitimately contains `?` in `?text=`.
    expect(url.split('?text=')[1]).not.toMatch(/[&#?+]/);
  });

  test('trims the phone before deciding whether to include it', () => {
    const text = textOf(buildWhatsAppUrl({ ...base, phone: '  +20 100 000 0000  ' }));
    expect(text).toContain('رقم الهاتف: +20 100 000 0000');
  });

  test.each([
    ['missing fields', {}],
    ['explicit nulls', { name: null, email: null, message: null }],
  ])('renders blanks rather than the literal "undefined" when %s', (_label, fields) => {
    const text = textOf(buildWhatsAppUrl(fields));
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('null');
    expect(text).toContain('الرسالة:');
  });
});
