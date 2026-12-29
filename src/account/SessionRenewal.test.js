import React from 'react';
import { render } from '@testing-library/react';

import SessionRenewal, { refreshTokenRejected } from './SessionRenewal';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));

const auth = (overrides = {}) => ({
  isLoading: false,
  activeNavigator: undefined,
  user: null,
  error: undefined,
  signinSilent: jest.fn(() => Promise.resolve(null)),
  removeUser: jest.fn(() => Promise.resolve()),
  ...overrides,
});
const storedUser = (overrides = {}) => ({ expired: true, refresh_token: 'stored-refresh', ...overrides });
const rejected = (source) => ({ source, name: 'ErrorResponse', message: 'invalid_grant', innerError: { error: 'invalid_grant' } });

test('a page opened after the access token expired renews it once from the stored refresh token', () => {
  mockAuth = auth({ user: storedUser() });
  const { rerender } = render(<SessionRenewal />);
  mockAuth = { ...mockAuth, user: storedUser() };
  rerender(<SessionRenewal />);
  expect(mockAuth.signinSilent).toHaveBeenCalledTimes(1);
  expect(mockAuth.removeUser).not.toHaveBeenCalled();
});

test('nothing happens while auth is loading, for a valid token, or without a refresh token', () => {
  for (const state of [
    auth({ isLoading: true, user: storedUser() }),
    auth({ activeNavigator: 'signinRedirect', user: storedUser() }),
    auth({ user: storedUser({ expired: false }) }),
    auth({ user: storedUser({ refresh_token: undefined }) }),
    auth(),
  ]) {
    mockAuth = state;
    const { unmount } = render(<SessionRenewal />);
    expect(state.signinSilent).not.toHaveBeenCalled();
    expect(state.removeUser).not.toHaveBeenCalled();
    unmount();
  }
});

test('a refresh token Cognito rejects (expired after 7 days, or revoked) clears the stale sign-in', () => {
  for (const source of ['signinSilent', 'renewSilent']) {
    mockAuth = auth({ isLoading: false, user: storedUser(), error: rejected(source) });
    mockAuth.signinSilent = jest.fn();
    const { unmount } = render(<SessionRenewal />);
    expect(mockAuth.removeUser).toHaveBeenCalledTimes(1);
    unmount();
  }
});

test('a network failure keeps the stored sign-in so the next page load can try again', () => {
  const offline = { source: 'signinSilent', name: 'TypeError', message: 'Failed to fetch', innerError: new TypeError('Failed to fetch') };
  mockAuth = auth({ user: storedUser(), error: offline });
  render(<SessionRenewal />);
  expect(mockAuth.removeUser).not.toHaveBeenCalled();
  expect(refreshTokenRejected(offline)).toBe(false);
  expect(refreshTokenRejected(rejected('signinRedirect'))).toBe(false);
});
