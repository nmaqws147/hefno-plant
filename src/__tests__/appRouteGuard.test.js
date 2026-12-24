/**
 * AppRouteGuard — public route whitelist.
 *
 * The observable that matters is the router's FINAL location: after a
 * redirect to /login the guard re-renders children there ( /login is
 * public), so "is content in the document" cannot tell "stayed" from
 * "redirected then re-rendered at login". The LocationProbe can.
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import AppRouteGuard from '../component/AppRouteGuard';
import { useAuth } from '../context/AuthContext';

// Same factory every router test in this repo uses: CRA's Jest 27 cannot
// resolve react-router v7's exports map (`react-router/dom`), so swap in the
// real react-router core (real matchPath/MemoryRouter/Navigate/useLocation).
jest.mock('react-router-dom', () => {
  if (typeof global.TextEncoder === 'undefined') {
    const util = require('util');
    global.TextEncoder = util.TextEncoder;
    global.TextDecoder = util.TextDecoder;
  }
  const reactRouter = require('react-router');
  return { __esModule: true, ...reactRouter };
});

import { MemoryRouter, useLocation } from 'react-router-dom';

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
  'keeps a signed-out visitor on %s (no redirect to login)',
  (path) => {
    useAuth.mockReturnValue({ user: null, loading: false });
    renderAt(path);
    expect(screen.getByTestId('location').textContent).toBe(path);
    expect(screen.getByText('guarded content')).toBeInTheDocument();
  }
);

test.each(['/diagnose', '/profile'])(
  'redirects a signed-out visitor off the protected route %s to login with a redirect param',
  (path) => {
    useAuth.mockReturnValue({ user: null, loading: false });
    renderAt(path);
    expect(screen.getByTestId('location').textContent).toBe(
      `/login?redirect=${encodeURIComponent(path)}`
    );
  }
);

test('keeps a signed-in user on /books', () => {
  useAuth.mockReturnValue({ user: { uid: 'u1' }, loading: false });
  renderAt('/books');
  expect(screen.getByTestId('location').textContent).toBe('/books');
  expect(screen.getByText('guarded content')).toBeInTheDocument();
});

test('still shows the loader instead of content while auth is loading', () => {
  useAuth.mockReturnValue({ user: null, loading: true });
  renderAt('/books');
  expect(screen.queryByText('guarded content')).not.toBeInTheDocument();
  expect(screen.getByTestId('location').textContent).toBe('/books');
});
