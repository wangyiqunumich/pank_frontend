import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { PROFILE_API_BASE } from '../account/profileApi';
import PancreatlasAccessPanel from './PancreatlasAccessPanel';

const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });
const renderPanel = () => render(<MemoryRouter><PancreatlasAccessPanel getToken={() => 'tok'} /></MemoryRouter>);

afterEach(() => { delete global.fetch; });

test('the profile card shows the counts and links to the history page, without the table', async () => {
  global.fetch = jest.fn(() => reply(200, { items: [{ access_id: 'a1' }], next_cursor: 'x', summary: { today: 1, last_30_days: 4 } }));
  renderPanel();
  expect(await screen.findByText('Today: 1 · Last 30 days: 4')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'View access history' }).getAttribute('href')).toBe('/account/pancreatlas-history');
  expect(screen.queryByRole('table')).toBeNull();
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toBe(`${PROFILE_API_BASE}/me/pancreatlas/access?limit=1`);
  expect(init.headers.Authorization).toBe('Bearer tok');
});

test('if the counts fail, the link still works and the counts can be retried', async () => {
  global.fetch = jest.fn()
    .mockImplementationOnce(() => reply(500, { error: 'The Pancreatlas access log had a problem. Try again later.' }))
    .mockImplementationOnce(() => reply(200, { items: [], next_cursor: null, summary: { today: 0, last_30_days: 0 } }));
  renderPanel();
  expect(screen.getByRole('link', { name: 'View access history' })).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Today: 0 · Last 30 days: 0')).toBeTruthy();
});
