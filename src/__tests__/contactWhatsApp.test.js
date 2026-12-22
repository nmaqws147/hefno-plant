import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import ContactSection from '../component/contact';

// jsdom does not implement IntersectionObserver, which framer-motion's
// `whileInView` (used throughout ContactSection) requires in order to render.
class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
global.IntersectionObserver = IntersectionObserverStub;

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

  test('shows the contact number in the agreed display format', () => {
    render(<ContactSection />);
    expect(screen.getByText('+20 11 02118765')).toBeInTheDocument();
  });
});
