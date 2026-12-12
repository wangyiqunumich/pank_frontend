import { useEffect, useRef } from 'react';
import { useAuth } from 'react-oidc-context';

const RENEW_SOURCES = new Set(['signinSilent', 'renewSilent']);

/** Cognito answers invalid_grant when the refresh token has expired or been revoked. */
export const refreshTokenRejected = (error) =>
  Boolean(error && RENEW_SOURCES.has(error.source) && error.innerError?.error === 'invalid_grant');

/**
 * Keeps a user signed in for as long as their refresh token lasts (7 days, set on the
 * Cognito app client), across reloads, new tabs and browser restarts.
 *
 * Access tokens last 60 minutes. While a page is open, oidc-client-ts renews them before
 * they expire. It does not renew a token that had already expired when the page opened,
 * so this does that once per page load. When Cognito rejects the refresh token, the
 * stale sign-in is cleared and the user simply appears signed out.
 */
export default function SessionRenewal() {
  const auth = useAuth();
  const attempted = useRef(false);
  const { isLoading, activeNavigator, user, error } = auth;

  useEffect(() => {
    if (attempted.current || isLoading || activeNavigator) return;
    if (!user?.expired || !user.refresh_token) return;
    attempted.current = true;
    auth.signinSilent();
  }, [auth, isLoading, activeNavigator, user]);

  useEffect(() => {
    if (refreshTokenRejected(error) && user) auth.removeUser();
  }, [auth, error, user]);

  return null;
}
