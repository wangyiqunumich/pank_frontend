import { fetchProfile, PROFILE_API_BASE, ProfileApiError, saveProfile } from './profileApi';

const reply = (status, body) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) });

afterEach(() => { delete global.fetch; });

test('GET sends the access token and never cookies', async () => {
  global.fetch = jest.fn(() => reply(200, { exists: false, profile: { email: 'a@example.org' } }));
  await expect(fetchProfile('tok')).resolves.toEqual({ exists: false, profile: { email: 'a@example.org' } });
  const [url, init] = global.fetch.mock.calls[0];
  expect(url).toBe(`${PROFILE_API_BASE}/me/profile`);
  expect(init.method).toBe('GET');
  expect(init.headers.Authorization).toBe('Bearer tok');
  expect(init.credentials).toBe('omit');
  expect(init.body).toBeUndefined();
});

test('PUT sends JSON', async () => {
  global.fetch = jest.fn(() => reply(200, { exists: true, profile: {} }));
  await saveProfile('tok', { sector: 'academia', orcid: null });
  const [, init] = global.fetch.mock.calls[0];
  expect(init.method).toBe('PUT');
  expect(init.headers['Content-Type']).toBe('application/json');
  expect(JSON.parse(init.body)).toEqual({ sector: 'academia', orcid: null });
});

test('server errors keep their message and status', async () => {
  global.fetch = jest.fn(() => reply(400, { error: 'Sector must be one of: academia, industry, other.' }));
  await expect(saveProfile('tok', { sector: 'x' })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/Sector/) });
  global.fetch = jest.fn(() => reply(401, { message: 'Unauthorized' }));
  await expect(fetchProfile('tok')).rejects.toBeInstanceOf(ProfileApiError);
});

test('no token or no network gives a readable error without calling out', async () => {
  global.fetch = jest.fn();
  await expect(fetchProfile(undefined)).rejects.toMatchObject({ status: 401 });
  expect(global.fetch).not.toHaveBeenCalled();
  global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
  await expect(fetchProfile('tok')).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/Could not reach/) });
});
