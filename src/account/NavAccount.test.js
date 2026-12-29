import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import NavBar from '../NavBar';
import { cognitoLogoutUrl, signOut } from './accountActions';
import { isLoginEnabled } from './loginConfig';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));
jest.mock('./loginConfig', () => ({ ...jest.requireActual('./loginConfig'), isLoginEnabled: jest.fn() }));

const signedOut = () => ({ isAuthenticated: false, isLoading: false, signinRedirect: jest.fn(), removeUser: jest.fn() });
const signedIn = () => ({ ...signedOut(), isAuthenticated: true, user: { profile: { email: 'a@example.org' } } });

const renderNav = (path = '/skills?tab=1') => render(
  <MemoryRouter initialEntries={[path]}>
    <NavBar />
    <Routes>
      <Route path="/account/profile" element={<div>Profile page</div>} />
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => { isLoginEnabled.mockReturnValue(true); });

test('signed out: the top-right Login starts sign-in and returns to the same page', () => {
  mockAuth = signedOut();
  renderNav();
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/skills?tab=1' } });
});

test('signed in: the top-right item becomes Account with Profile and Log out', () => {
  mockAuth = signedIn();
  renderNav();
  expect(screen.queryByRole('button', { name: 'Login' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Account' }));
  expect(screen.getByText('a@example.org')).toBeTruthy();
  expect(screen.getByRole('menuitem', { name: 'Log out' })).toBeTruthy();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Profile' }));
  expect(screen.getByText('Profile page')).toBeTruthy();
});

test('where login is off, Login stays a greyed-out placeholder', () => {
  isLoginEnabled.mockReturnValue(false);
  mockAuth = signedOut();
  renderNav();
  expect(screen.queryByRole('button', { name: 'Login' })).toBeNull();
  expect(screen.getByText('Login')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Open context navigation' }));
  expect(within(screen.getByRole('presentation')).queryByText('Login')).toBeNull();
});

test('the mobile drawer offers the same sign-in', () => {
  mockAuth = signedOut();
  renderNav('/');
  fireEvent.click(screen.getByRole('button', { name: 'Open context navigation' }));
  fireEvent.click(within(screen.getByRole('presentation')).getByRole('button', { name: 'Login' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/' } });
});

test('the logout URL returns to an origin registered on the app client', () => {
  expect(cognitoLogoutUrl({}, 'https://dev.pankgraph.org')).toBe(
    'https://us-east-1yuekwjivn.auth.us-east-1.amazoncognito.com/logout'
    + '?client_id=7anmab22h1r3968o5tinp682kj&logout_uri=https%3A%2F%2Fdev.pankgraph.org',
  );
});

test('sign-out clears the local session before leaving for Cognito', async () => {
  const original = window.location;
  const order = [];
  delete window.location;
  window.location = { origin: 'http://localhost:3000', assign: jest.fn(() => order.push('assign')) };
  try {
    const auth = { removeUser: jest.fn(() => { order.push('removeUser'); return Promise.resolve(); }) };
    await signOut(auth);
    expect(order).toEqual(['removeUser', 'assign']);
    expect(window.location.assign.mock.calls[0][0]).toContain('logout_uri=http%3A%2F%2Flocalhost%3A3000');
  } finally {
    window.location = original;
  }
});
