import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import IidpConnectionPanel from './IidpConnectionPanel';
import { PROFILE_API_BASE } from './profileApi';

const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });

afterEach(() => { delete global.fetch; });

test('runs the handshake with the current access token and shows the result', async () => {
  global.fetch = jest.fn(() => reply(200, {
    ok: true, tool: 'semantic_handshake_summary', server: { name: 'consilience' },
    is_error: false, text: ['{"donors": 3}'], structured: { donors: 3 },
  }));
  render(<IidpConnectionPanel getToken={() => 'tok'} />);
  expect(screen.getByText(/test values for now/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Test IIDP connection' }));
  expect(await screen.findByText('Connected to IIDP (consilience).')).toBeTruthy();
  expect(screen.getByLabelText('IIDP response').textContent).toContain('"donors": 3');
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toBe(`${PROFILE_API_BASE}/me/iidp/handshake`);
  expect(init.headers.Authorization).toBe('Bearer tok');
  expect(init.credentials).toBe('omit');
});

test('a failed step is named so it can be reported to IIDP', async () => {
  global.fetch = jest.fn(() => reply(502, {
    ok: false, step: 'entra_token', upstream_status: 401, error: "IIDP's sign-in service did not accept PanKgraph.",
  }));
  render(<IidpConnectionPanel getToken={() => 'tok'} />);
  fireEvent.click(screen.getByRole('button', { name: 'Test IIDP connection' }));
  expect(await screen.findByText("IIDP's sign-in service did not accept PanKgraph.")).toBeTruthy();
  expect(screen.getByText('Failed at: entra_token (HTTP 401)')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Test IIDP connection' })).toBeTruthy();
});

test('a tool error is shown as a warning, not as success', async () => {
  global.fetch = jest.fn(() => reply(200, { ok: true, is_error: true, text: ['denied'], structured: null }));
  render(<IidpConnectionPanel getToken={() => 'tok'} />);
  fireEvent.click(screen.getByRole('button', { name: 'Test IIDP connection' }));
  expect(await screen.findByText('The gateway answered, but the IIDP tool reported an error.')).toBeTruthy();
  expect(screen.getByLabelText('IIDP response').textContent).toBe('denied');
});

test('signed out: no request is made', async () => {
  global.fetch = jest.fn();
  render(<IidpConnectionPanel getToken={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: 'Test IIDP connection' }));
  expect(await screen.findByText('Sign in to connect to IIDP.')).toBeTruthy();
  expect(global.fetch).not.toHaveBeenCalled();
});
