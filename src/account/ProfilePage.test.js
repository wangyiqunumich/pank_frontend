import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import ProfilePage, { SignInCallback, validateProfileForm } from './ProfilePage';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));
jest.mock('../components/AgentSidebar', () => () => <aside>Sidebar</aside>);

const signedIn = { isAuthenticated: true, isLoading: false, user: { access_token: 'tok', profile: { sub: 'sub-1' } }, signinRedirect: jest.fn() };
const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname}{search}</output>;
}
const renderPage = (path = '/account/profile') => render(
  <MemoryRouter initialEntries={[path]}>
    <LocationProbe />
    <Routes>
      <Route path="/callback" element={<SignInCallback />} />
      <Route path="/account/profile" element={<ProfilePage />} />
      <Route path="/" element={<div>Home page</div>} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => { window.sessionStorage.clear(); jest.clearAllMocks(); });
afterEach(() => { delete global.fetch; });

test('signed-out visitors see that sign-in is optional and can start it', () => {
  mockAuth = { isAuthenticated: false, isLoading: false, signinRedirect: jest.fn() };
  global.fetch = jest.fn();
  renderPage();
  expect(screen.getByText(/Signing in is optional/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in or create account' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/account/profile' } });
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([
  ['/callback?error=access_denied&state=test', undefined],
  ['/callback?code=test&state=test', { source: 'signinCallback' }],
])('an incomplete sign-in clears the callback URL and offers a retry (%s)', async (url, error) => {
  mockAuth = { isAuthenticated: false, isLoading: false, error, signinRedirect: jest.fn() };
  renderPage(url);
  expect(await screen.findByText(/Sign-in wasn’t completed/)).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/account/profile');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in or create account' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/account/profile' } });
});

test('a callback waits for the provider before leaving the sign-in route', () => {
  mockAuth = { isLoading: true };
  renderPage('/callback?code=test&state=test');
  expect(screen.getByText('Signing you in…')).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/callback?code=test&state=test');
});

test('a new user sees prefilled names, can skip, and saves a cleaned profile', async () => {
  mockAuth = signedIn;
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(200, { exists: false, profile: { email: 'a@example.org', email_verified: true, first_name: 'Ada', last_name: null, orcid: null, sector: null, orcid_verified: false } }))
    .mockImplementationOnce((url, init) => reply(200, { exists: true, profile: { ...JSON.parse(init.body), email: 'a@example.org', email_verified: true, orcid_verified: false } }));
  renderPage();
  expect(await screen.findByDisplayValue('Ada')).toBeTruthy();
  expect(screen.getByDisplayValue('a@example.org')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Skip for now' })).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: ' Lovelace ' } });
  fireEvent.change(screen.getByLabelText('ORCID iD'), { target: { value: 'https://orcid.org/0000-0002-1825-0097' } });
  fireEvent.click(screen.getByLabelText('Industry'));
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));

  expect(await screen.findByText('Profile saved.')).toBeTruthy();
  const [, init] = global.fetch.mock.calls[1];
  expect(JSON.parse(init.body)).toEqual({ first_name: 'Ada', last_name: 'Lovelace', orcid: '0000-0002-1825-0097', sector: 'industry' });
  expect(screen.getByText('Not verified')).toBeTruthy();
  expect(window.sessionStorage.getItem('pank-profile-checked:sub-1')).toBe('1');
});

test('an ORCID typo is caught before anything is sent', async () => {
  mockAuth = signedIn;
  global.fetch = jest.fn(() => reply(200, { exists: true, profile: { email: 'a@example.org' } }));
  renderPage();
  fireEvent.change(await screen.findByLabelText('ORCID iD'), { target: { value: '0000-0002-1825-0098' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  expect(await screen.findByText(/has a typo/)).toBeTruthy();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('an expired session offers sign-in again', async () => {
  mockAuth = signedIn;
  global.fetch = jest.fn(() => reply(401, { message: 'Unauthorized' }));
  renderPage();
  expect(await screen.findByText('Unauthorized')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(signedIn.signinRedirect).toHaveBeenCalled();
});

test('an expired session during save offers a return to the profile', async () => {
  mockAuth = signedIn;
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(200, { exists: true, profile: {} }))
    .mockImplementationOnce(() => reply(401, {}));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Save profile' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect(signedIn.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/account/profile' } });
});

test('validateProfileForm clears empty fields and limits names', () => {
  expect(validateProfileForm({ first_name: ' ', last_name: '', orcid: '', sector: '' }).body)
    .toEqual({ first_name: null, last_name: null, orcid: null, sector: null });
  expect(validateProfileForm({ first_name: 'x'.repeat(101), last_name: '', orcid: '', sector: '' }).errors.first_name)
    .toMatch(/at most 100/);
});
