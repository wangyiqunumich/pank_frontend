import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { isLoginEnabled } from '../account/loginConfig';
import { PROFILE_API_BASE } from '../account/profileApi';
import PancreatlasAccessPanel from './PancreatlasAccessPanel';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));
jest.mock('../account/loginConfig', () => ({ ...jest.requireActual('../account/loginConfig'), isLoginEnabled: jest.fn() }));

const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const ITEM = {
  access_id: 'a2', logged_at: '2026-12-09T15:04:05.000Z', url: 'https://www.pancreatlas.org/datasets/1138/explore/24015',
  resource_type: 'image', dataset_id: '1138', image_id: '24015', label_groups: ['beta cells'], source_path: '/result?q=INS',
};
const OLDER = { access_id: 'a1', logged_at: '2026-12-08T10:00:00.000Z', url: 'https://www.pancreatlas.org/about', resource_type: 'page', label_groups: [] };

const renderPanel = () => render(
  <MemoryRouter><PancreatlasAccessPanel getToken={() => 'tok'} /></MemoryRouter>,
);

beforeEach(() => {
  isLoginEnabled.mockReturnValue(true);
  mockAuth = { isAuthenticated: true, isLoading: false, user: { access_token: 'tok' }, signinRedirect: jest.fn() };
});
afterEach(() => { delete global.fetch; });

test('shows what is recorded, the counts and the history, newest first', async () => {
  global.fetch = jest.fn(() => reply(200, { items: [ITEM], next_cursor: null, summary: { today: 1, last_30_days: 4 } }));
  renderPanel();
  expect(screen.getByText(/your IP address and your browser type/)).toBeTruthy();
  const table = await screen.findByRole('table', { name: 'Pancreatlas access history' });
  const row = within(table).getAllByRole('row')[1];
  expect(within(row).getByRole('button', { name: /Image 24015 · dataset 1138/ })).toBeTruthy();
  expect(within(table).queryByText(/label groups|cell types/i)).toBeNull();
  expect(within(row).getByRole('link', { name: '/result?q=INS' }).getAttribute('href')).toBe('/result?q=INS');
  expect(screen.getByText('Today: 1 · Last 30 days: 4')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open a sample Pancreatlas page' })).toBeTruthy();
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toBe(`${PROFILE_API_BASE}/me/pancreatlas/access`);
  expect(init.headers.Authorization).toBe('Bearer tok');
});

test('older records load with the cursor', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(200, { items: [ITEM], next_cursor: 'abc/+=', summary: { today: 1, last_30_days: 2 } }))
    .mockImplementationOnce(() => reply(200, { items: [OLDER], next_cursor: null }));
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Show older' }));
  expect(await screen.findByRole('button', { name: /^\/about/ })).toBeTruthy();
  expect(global.fetch.mock.calls[1][0]).toBe(`${PROFILE_API_BASE}/me/pancreatlas/access?cursor=abc%2F%2B%3D`);
  expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
  expect(screen.getAllByRole('row')).toHaveLength(3);
});

test('an empty history says so', async () => {
  global.fetch = jest.fn(() => reply(200, { items: [], next_cursor: null, summary: { today: 0, last_30_days: 0 } }));
  renderPanel();
  expect(await screen.findByText(/haven't opened any Pancreatlas links/)).toBeTruthy();
});

test('a failed load can be retried', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(500, { error: 'The Pancreatlas access log had a problem. Try again later.' }))
    .mockImplementationOnce(() => reply(200, { items: [ITEM], next_cursor: null, summary: { today: 1, last_30_days: 1 } }));
  renderPanel();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('table', { name: 'Pancreatlas access history' })).toBeTruthy();
});
