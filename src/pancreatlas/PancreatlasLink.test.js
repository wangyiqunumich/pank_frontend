import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { isLoginEnabled } from '../account/loginConfig';
import { PROFILE_API_BASE } from '../account/profileApi';
import PancreatlasLink from './PancreatlasLink';
import { isPancreatlasUrl, pancreatlasImageUrl } from './pancreatlasLinks';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));
jest.mock('../account/loginConfig', () => ({ ...jest.requireActual('../account/loginConfig'), isLoginEnabled: jest.fn() }));

const IMAGE = 'https://www.pancreatlas.org/datasets/1138/explore/24015';
const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const signedIn = () => ({ isAuthenticated: true, isLoading: false, user: { access_token: 'tok' }, signinRedirect: jest.fn() });

const renderLink = (props = {}) => render(
  <MemoryRouter initialEntries={['/result?q=INS']}>
    <PancreatlasLink href={IMAGE} labelGroups={['beta cells', 'alpha cells']} {...props} />
  </MemoryRouter>,
);

const fakeTab = () => ({ closed: false, close: jest.fn(), location: { replace: jest.fn() }, document: { body: {} } });

beforeEach(() => {
  isLoginEnabled.mockReturnValue(true);
  jest.spyOn(window, 'open');
});
afterEach(() => {
  window.open.mockRestore();
  delete global.fetch;
});

test('signed out: asks for sign-in and returns to the same page, without opening Pancreatlas', () => {
  mockAuth = { isAuthenticated: false, isLoading: false, signinRedirect: jest.fn() };
  global.fetch = jest.fn();
  renderLink();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to open in Pancreatlas' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/result?q=INS' } });
  expect(window.open).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

test('signed in: records the view, then sends the new tab to Pancreatlas', async () => {
  mockAuth = signedIn();
  const tab = fakeTab();
  window.open.mockReturnValue(tab);
  const onOpened = jest.fn();
  global.fetch = jest.fn(() => reply(201, { access_id: 'a1', url: IMAGE, today_views: 1 }));
  renderLink({ onOpened });

  fireEvent.click(screen.getByRole('button', { name: 'Open in Pancreatlas' }));
  expect(window.open).toHaveBeenCalledWith('', '_blank');   // opened inside the click
  expect(tab.opener).toBeNull();
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(IMAGE));

  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toBe(`${PROFILE_API_BASE}/me/pancreatlas/access`);
  expect(init.method).toBe('POST');
  expect(init.headers.Authorization).toBe('Bearer tok');
  expect(JSON.parse(init.body)).toEqual({ url: IMAGE, label_groups: ['beta cells', 'alpha cells'], source_path: '/result?q=INS' });
  expect(onOpened).toHaveBeenCalledWith(expect.objectContaining({ access_id: 'a1' }));
});

test('label groups (Pancreatlas cell types) are optional', async () => {
  mockAuth = signedIn();
  const tab = fakeTab();
  window.open.mockReturnValue(tab);
  global.fetch = jest.fn(() => reply(201, { access_id: 'a1', url: IMAGE, today_views: 1 }));
  render(<MemoryRouter initialEntries={['/result?q=INS']}><PancreatlasLink href={IMAGE} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Open in Pancreatlas' }));
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(IMAGE));
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).not.toHaveProperty('label_groups');
});

test('if the view cannot be recorded, Pancreatlas is not opened', async () => {
  mockAuth = signedIn();
  const tab = fakeTab();
  window.open.mockReturnValue(tab);
  global.fetch = jest.fn(() => reply(500, { error: 'The Pancreatlas access log had a problem. Try again later.' }));
  renderLink();
  fireEvent.click(screen.getByRole('button', { name: 'Open in Pancreatlas' }));
  expect(await screen.findByText(/Pancreatlas was not opened/)).toBeTruthy();
  expect(tab.close).toHaveBeenCalled();
  expect(tab.location.replace).not.toHaveBeenCalled();
});

test('an expired session offers sign-in again', async () => {
  mockAuth = signedIn();
  window.open.mockReturnValue(fakeTab());
  global.fetch = jest.fn(() => reply(401, { message: 'Unauthorized' }));
  renderLink();
  fireEvent.click(screen.getByRole('button', { name: 'Open in Pancreatlas' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/result?q=INS' } });
});

test('a blocked pop-up still gets a link after the view is recorded', async () => {
  mockAuth = signedIn();
  window.open.mockReturnValue(null);
  global.fetch = jest.fn(() => reply(201, { access_id: 'a1', url: IMAGE, today_views: 1 }));
  renderLink();
  fireEvent.click(screen.getByRole('button', { name: 'Open in Pancreatlas' }));
  const link = await screen.findByRole('link', { name: 'Continue to Pancreatlas' });
  expect(link.getAttribute('href')).toBe(IMAGE);
  expect(link.getAttribute('rel')).toBe('noopener noreferrer');
});

test('where login is off, the link is shown disabled; non-Pancreatlas links render nothing', () => {
  mockAuth = signedIn();
  isLoginEnabled.mockReturnValue(false);
  renderLink();
  expect(screen.getByRole('button', { name: 'Open in Pancreatlas' }).disabled).toBe(true);

  isLoginEnabled.mockReturnValue(true);
  const { container } = render(
    <MemoryRouter><PancreatlasLink href="https://evil.example/datasets/1/explore/2" /></MemoryRouter>,
  );
  expect(container.innerHTML).toBe('');
});

test('URL helpers follow Pancreatlas routes and refuse other hosts', () => {
  expect(pancreatlasImageUrl({ datasetId: 1138, imageId: 24015 })).toBe(IMAGE);
  expect(pancreatlasImageUrl({ imageId: 'a/b' })).toBe('https://www.pancreatlas.org/explore-all-images/a%2Fb');
  expect(isPancreatlasUrl('https://pancreatlas.org/about')).toBe(true);
  for (const bad of ['http://www.pancreatlas.org/', 'https://pancreatlas.org.evil.test/', 'https://u:p@pancreatlas.org/', 'https://pancreatlas.org:8443/', 'nope']) {
    expect(isPancreatlasUrl(bad)).toBe(false);
  }
});
