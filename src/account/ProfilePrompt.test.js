import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProfilePrompt from './ProfilePrompt';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));

const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const renderAt = (path = '/') => render(
  <MemoryRouter initialEntries={[path]}>
    <ProfilePrompt />
    <Routes>
      <Route path="/" element={<div>Home page</div>} />
      <Route path="/account/profile" element={<div>Profile page</div>} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  mockAuth = { isAuthenticated: true, user: { access_token: 'tok', profile: { sub: 'sub-1' } } };
});
afterEach(() => { delete global.fetch; });

test('signed-out visitors are never prompted or checked', () => {
  mockAuth = { isAuthenticated: false };
  global.fetch = jest.fn();
  renderAt();
  expect(global.fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a user without a profile is offered it once and can skip', async () => {
  global.fetch = jest.fn(() => reply(200, { exists: false, profile: {} }));
  const { unmount } = renderAt();
  expect(await screen.findByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(window.localStorage.getItem('pank-profile-prompt-dismissed:sub-1')).toBeTruthy();
  unmount();

  window.sessionStorage.clear();
  renderAt();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('Complete profile goes to the profile page', async () => {
  global.fetch = jest.fn(() => reply(200, { exists: false, profile: {} }));
  renderAt();
  fireEvent.click(await screen.findByRole('button', { name: 'Complete profile' }));
  expect(await screen.findByText('Profile page')).toBeTruthy();
});

test('users with a saved profile, and API errors, show nothing', async () => {
  global.fetch = jest.fn(() => reply(200, { exists: true, profile: {} }));
  renderAt();
  await waitFor(() => expect(window.sessionStorage.getItem('pank-profile-checked:sub-1')).toBe('1'));
  expect(screen.queryByRole('dialog')).toBeNull();

  window.sessionStorage.clear();
  global.fetch = jest.fn(() => reply(500, { error: 'boom' }));
  renderAt();
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  expect(screen.queryByRole('dialog')).toBeNull();
});
