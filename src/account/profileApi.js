// Client for the PanKgraph user profile API (aws/user-profile): an HTTP API whose
// routes accept only access tokens from Cognito pool us-east-1_yUEKWJIVn.
export const PROFILE_API_BASE = (
  process.env.REACT_APP_PROFILE_API_URL || 'https://87eoyspf5h.execute-api.us-east-1.amazonaws.com'
).replace(/\/+$/, '');

export const SECTORS = [
  { value: 'academia', label: 'Academia' },
  { value: 'industry', label: 'Industry' },
  { value: 'other', label: 'Other' },
];

export class ProfileApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ProfileApiError';
    this.status = status;
  }
}

async function request(method, accessToken, body, timeoutMs = 15000) {
  if (!accessToken) throw new ProfileApiError('Sign in to use your profile.', 401);
  const controller = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let response;
  try {
    response = await fetch(`${PROFILE_API_BASE}/me/profile`, {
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
    throw new ProfileApiError('Could not reach the profile service. Check your connection and try again.', 0);
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data = {};
  try { data = await response.json(); } catch (_) { /* Empty or non-JSON body. */ }
  if (!response.ok) {
    const fallback = response.status === 401
      ? 'Your session has expired. Sign in again.'
      : `The profile service returned an error (${response.status}).`;
    throw new ProfileApiError((data && (data.error || data.message)) || fallback, response.status);
  }
  return data;
}

/** GET /me/profile -> { exists, profile } */
export const fetchProfile = (accessToken) => request('GET', accessToken);

/** PUT /me/profile with { first_name, last_name, orcid, sector }; null clears a field. */
export const saveProfile = (accessToken, changes) => request('PUT', accessToken, changes);

// Remembered per user so the post-sign-in prompt appears at most once.
export const promptDismissedKey = (sub) => `pank-profile-prompt-dismissed:${sub}`;
// Remembered per browser session so the prompt check costs one request per session.
export const profileCheckedKey = (sub) => `pank-profile-checked:${sub}`;
