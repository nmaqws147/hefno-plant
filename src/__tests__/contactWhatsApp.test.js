import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { Toaster } from 'sonner';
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
    // Default to a successful open; individual tests override when they
    // need to simulate a popup blocker.
    jest.spyOn(window, 'open').mockImplementation(() => ({ opener: {} }));
    jest.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve({ ok: true }));
  });

  afterEach(() => {
    // Spies (not assignments), so this actually restores the originals.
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

  test('the toast itself says WhatsApp, never that the message was sent', async () => {
    // The banner lives in ContactSection's DOM; the toast only exists once a
    // <Toaster/> is mounted, which is why earlier tests never guarded it.
    render(
      <>
        <ContactSection />
        <Toaster />
      </>
    );

    fireEvent.change(screen.getByPlaceholderText('اسمك'), { target: { value: 'سارة' } });
    fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 's@mail.com' } });
    fireEvent.change(screen.getByPlaceholderText('اكتب رسالتك هنا...'), { target: { value: 'مرحبا' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال الرسالة/ }));

    const toast = await screen.findByText(/تم فتح واتساب — اضغط "إرسال" لإكمال الرسالة/);
    expect(toast).toBeInTheDocument();

    // Neither the toast nor the banner may claim the message already went out.
    expect(screen.queryByText(/تم إرسال رسالتك بنجاح/)).not.toBeInTheDocument();
    expect(screen.queryByText(/تم الإرسال بنجاح/)).not.toBeInTheDocument();
    expect(screen.queryByText(/تم إرسال رسالتك/)).not.toBeInTheDocument();
  });

  test('does not claim success or wipe the message when the popup is blocked', () => {
    window.open.mockImplementation(() => null);
    render(<ContactSection />);

    fireEvent.change(screen.getByPlaceholderText('اسمك'), { target: { value: 'سارة' } });
    fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 's@mail.com' } });
    fireEvent.change(screen.getByPlaceholderText('اكتب رسالتك هنا...'), { target: { value: 'مرحبا' } });
    fireEvent.click(screen.getByRole('button', { name: /إرسال الرسالة/ }));

    // No false "it opened" claim…
    expect(screen.queryByText(/تم فتح واتساب/)).not.toBeInTheDocument();
    // …the visitor's typed message survives…
    expect(screen.getByPlaceholderText('اسمك').value).toBe('سارة');
    expect(screen.getByPlaceholderText('اكتب رسالتك هنا...').value).toBe('مرحبا');
    // …and a real link carrying the prefilled message is offered instead.
    const link = screen.getByRole('link', { name: /افتح الرسالة في واتساب/ });
    expect(link.getAttribute('href')).toContain('https://wa.me/201102118765?text=');
    expect(decodeURIComponent(link.getAttribute('href').split('?text=')[1])).toContain('مرحبا');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
