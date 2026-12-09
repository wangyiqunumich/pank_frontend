import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { isLoginEnabled } from '../account/loginConfig';
import { PROFILE_API_BASE } from '../account/profileApi';
import PancreatlasHistoryPage from './PancreatlasHistoryPage';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));
jest.mock('../components/AgentSidebar', () => () => null);
jest.mock('../account/loginConfig', () => ({ ...jest.requireActual('../account/loginConfig'), isLoginEnabled: jest.fn() }));

const API = `${PROFILE_API_BASE}/me/pancreatlas/access`;
const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const record = (id, extra = {}) => ({
  access_id: id, logged_at: '2026-12-09T15:04:05.000Z', url: `https://www.pancreatlas.org/datasets/1138/explore/${id}`,
  resource_type: 'image', dataset_id: '1138', image_id: id, ...extra,
});
const renderPage = () => render(<MemoryRouter><PancreatlasHistoryPage /></MemoryRouter>);

beforeEach(() => {
  isLoginEnabled.mockReturnValue(true);
  mockAuth = { isAuthenticated: true, isLoading: false, user: { access_token: 'tok' }, signinRedirect: jest.fn() };
});
afterEach(() => { delete global.fetch; });

test('shows one page of history, newest first, with no label-group column', async () => {
  global.fetch = jest.fn(() => reply(200, {
    items: [record('24015', { label_groups: ['beta cells'], source_path: '/result?q=INS' })],
    next_cursor: null, summary: { today: 1, last_30_days: 4 },
  }));
  renderPage();
  const table = await screen.findByRole('table', { name: 'Pancreatlas access history' });
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Opened', 'Pancreatlas page', 'From PanKgraph page']);
  expect(within(table).queryByText('beta cells')).toBeNull();
  expect(within(table).getByRole('button', { name: /Image 24015 · dataset 1138/ })).toBeTruthy();
  expect(within(table).getByRole('link', { name: '/result?q=INS' }).getAttribute('href')).toBe('/result?q=INS');
  expect(screen.getByText('Today: 1 · Last 30 days: 4')).toBeTruthy();
  expect(screen.getByText(/your IP address and your browser type/)).toBeTruthy();
  expect(screen.queryByRole('navigation', { name: 'History pages' })).toBeNull();
  expect(global.fetch.mock.calls[0][0]).toBe(`${API}?limit=20`);
});

test('Older and Newer move one page at a time and keep only one page on screen', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(200, { items: [record('2')], next_cursor: 'c/1', summary: { today: 2, last_30_days: 2 } }))
    .mockImplementationOnce(() => reply(200, { items: [record('1')], next_cursor: null }))
    .mockImplementationOnce(() => reply(200, { items: [record('2')], next_cursor: 'c/1', summary: { today: 2, last_30_days: 2 } }));
  renderPage();
  await screen.findByRole('button', { name: /Image 2 ·/ });
  fireEvent.click(screen.getByRole('button', { name: 'Older →' }));
  expect(await screen.findByRole('button', { name: /Image 1 ·/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Image 2 ·/ })).toBeNull();
  expect(global.fetch.mock.calls[1][0]).toBe(`${API}?limit=20&cursor=c%2F1`);
  expect(screen.getByText('Page 2')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Older →' }).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: '← Newer' }));
  expect(await screen.findByRole('button', { name: /Image 2 ·/ })).toBeTruthy();
  expect(global.fetch.mock.calls[2][0]).toBe(`${API}?limit=20`);
  expect(screen.getByRole('button', { name: '← Newer' }).disabled).toBe(true);
});

test('Go to date starts the list at that day, and Back to latest returns', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(200, { items: [record('9')], next_cursor: null, summary: { today: 1, last_30_days: 1 } }))
    .mockImplementationOnce(() => reply(200, { items: [], next_cursor: null, summary: { today: 1, last_30_days: 1 } }))
    .mockImplementationOnce(() => reply(200, { items: [record('9')], next_cursor: null, summary: { today: 1, last_30_days: 1 } }));
  renderPage();
  await screen.findByRole('button', { name: /Image 9 ·/ });
  fireEvent.change(screen.getByLabelText('Go to date'), { target: { value: '2026-03-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Go' }));
  expect(await screen.findByText('No Pancreatlas links opened on or before 2026-03-01.')).toBeTruthy();
  expect(global.fetch.mock.calls[1][0]).toBe(`${API}?limit=20&before=2026-03-01`);
  fireEvent.click(screen.getByRole('button', { name: 'Back to latest' }));
  expect(await screen.findByRole('button', { name: /Image 9 ·/ })).toBeTruthy();
  expect(global.fetch.mock.calls[2][0]).toBe(`${API}?limit=20`);
});

test('an empty history says so, and a failed load can be retried', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(500, { error: 'The Pancreatlas access log had a problem. Try again later.' }))
    .mockImplementationOnce(() => reply(200, { items: [], next_cursor: null, summary: { today: 0, last_30_days: 0 } }));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/haven't opened any Pancreatlas links/)).toBeTruthy();
});

test('signed out: asks for sign-in and comes back to this page', () => {
  mockAuth = { isAuthenticated: false, isLoading: false, signinRedirect: jest.fn() };
  global.fetch = jest.fn();
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/account/pancreatlas-history' } });
  expect(global.fetch).not.toHaveBeenCalled();
});
