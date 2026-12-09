// Client for the PanKgraph user API (aws/user-profile, aws/iidp-handshake and
// aws/pancreatlas-access): an HTTP API
// whose routes accept only access tokens from Cognito pool us-east-1_yUEKWJIVn.
export const PROFILE_API_BASE = (
  process.env.REACT_APP_PROFILE_API_URL || 'https://87eoyspf5h.execute-api.us-east-1.amazonaws.com'
).replace(/\/+$/, '');

export const SECTORS = [
  { value: 'academia', label: 'Academia' },
  { value: 'industry', label: 'Industry' },
  { value: 'other', label: 'Other' },
];

export class ProfileApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ProfileApiError';
    this.status = status;
    this.data = data;
  }
}

const PROFILE = { path: '/me/profile', service: 'profile service', signIn: 'Sign in to use your profile.', timeoutMs: 15000 };
// The gateway scales to zero, so a first call can take ~10 s on top of the Entra exchange.
const IIDP = { path: '/me/iidp/handshake', service: 'IIDP connection', signIn: 'Sign in to connect to IIDP.', timeoutMs: 35000 };
const PANCREATLAS = { path: '/me/pancreatlas/access', service: 'Pancreatlas access log', signIn: 'Sign in to open Pancreatlas images.', timeoutMs: 10000 };

async function request(method, accessToken, body, { path, service, signIn, timeoutMs } = PROFILE) {
  if (!accessToken) throw new ProfileApiError(signIn, 401);
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response;
  try {
    response = await fetch(`${PROFILE_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      signal: controller?.signal,
    });
  } catch (_) {
    throw new ProfileApiError(`Could not reach the ${service}. Check your connection and try again.`, 0);
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data = {};
  try { data = await response.json(); } catch (_) { /* Empty or non-JSON body. */ }
  if (!response.ok) {
    const fallback = response.status === 401
      ? 'Your session has expired. Sign in again.'
      : `The ${service} returned an error (${response.status}).`;
    throw new ProfileApiError((data && (data.error || data.message)) || fallback, response.status, data);
  }
  return data;
}

/** GET /me/profile -> { exists, profile } */
export const fetchProfile = (accessToken) => request('GET', accessToken);

/** PUT /me/profile with { first_name, last_name, orcid, sector }; null clears a field. */
export const saveProfile = (accessToken, changes) => request('PUT', accessToken, changes);

/**
 * GET /me/iidp/handshake -> { ok, tool, server, is_error, text: [], structured }.
 * Runs IIDP's handshake tool through the Consilience gateway for the signed-in user.
 * On failure the error's data holds { step, upstream_status }.
 */
export const runIidpHandshake = (accessToken) => request('GET', accessToken, undefined, IIDP);

/**
 * POST /me/pancreatlas/access with { url, label_groups, source_path }
 * -> { access_id, logged_at, url, today_views }. Records the view; open the returned url.
 */
export const recordPancreatlasAccess = (accessToken, access) => request('POST', accessToken, access, PANCREATLAS);

/** GET /me/pancreatlas/access -> { items, next_cursor, summary? }: the user's own records, newest first. */
export const fetchPancreatlasHistory = (accessToken, { cursor, before, limit } = {}) => {
  const query = new URLSearchParams();
  if (limit) query.set('limit', String(limit));
  if (before) query.set('before', before);
  if (cursor) query.set('cursor', cursor);
  const search = query.toString();
  return request('GET', accessToken, undefined, {
    ...PANCREATLAS,
    path: search ? `${PANCREATLAS.path}?${search}` : PANCREATLAS.path,
  });
};

// Remembered per user so the post-sign-in prompt appears at most once.
export const promptDismissedKey = (sub) => `pank-profile-prompt-dismissed:${sub}`;
// Remembered per browser session so the prompt check costs one request per session.
export const profileCheckedKey = (sub) => `pank-profile-checked:${sub}`;
