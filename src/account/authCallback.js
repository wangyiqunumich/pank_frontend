import { UI_BASE_PATH } from '../vnext/hosting';

/** The in-app path to return to after sign-in; only same-site absolute paths are accepted. */
export function returnPathFromState(state) {
  const returnTo = state && typeof state === 'object' ? state.returnTo : null;
  if (typeof returnTo !== 'string' || !returnTo.startsWith('/') || returnTo.startsWith('//') || returnTo.includes('\\')) {
    return '/';
  }
  return returnTo.startsWith('/callback') ? '/' : returnTo;
}

/**
 * onSigninCallback for react-oidc-context: drop ?code&state from the URL and show the page
 * the user signed in from. The popstate event makes React Router render the new URL;
 * replaceState alone changes the address bar but leaves the /callback page on screen.
 */
export function completeSignIn(user) {
  const nextPath = returnPathFromState(user?.state);
  window.history.replaceState(window.history.state, document.title, `${UI_BASE_PATH || ''}${nextPath}`);
  window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
}
