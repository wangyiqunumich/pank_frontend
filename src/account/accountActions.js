const DEFAULT_CLIENT_ID = '7anmab22h1r3968o5tinp682kj';
const DEFAULT_COGNITO_DOMAIN = 'https://us-east-1yuekwjivn.auth.us-east-1.amazoncognito.com';

export const currentReturnPath = (location) => `${location.pathname}${location.search}${location.hash}`;

/** Hosted Cognito sign-in; after it, authCallback sends the user back to returnTo. */
export function startSignIn(auth, returnTo) {
  return auth.signinRedirect({ state: { returnTo } });
}

/** Cognito only accepts logout_uri values listed on the app client (the site origins). */
export function cognitoLogoutUrl(env = process.env, origin = window.location.origin) {
  const clientId = env.REACT_APP_COGNITO_CLIENT_ID || DEFAULT_CLIENT_ID;
  const domain = env.REACT_APP_COGNITO_DOMAIN || DEFAULT_COGNITO_DOMAIN;
  const logoutUri = env.REACT_APP_COGNITO_LOGOUT_URI || origin;
  return `${domain}/logout?client_id=${encodeURIComponent(clientId)}&logout_uri=${encodeURIComponent(logoutUri)}`;
}

/** Drop the local session first, then end the hosted Cognito session. */
export function signOut(auth) {
  return Promise.resolve()
    .then(() => auth.removeUser())
    .catch(() => {})
    .then(() => { window.location.assign(cognitoLogoutUrl()); });
}
