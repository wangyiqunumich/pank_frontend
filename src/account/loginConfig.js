import { TECH_DEMO, UI_BASE_PATH } from '../vnext/hosting';

// Sign-in is optional in PanKgraph; nothing requires an account. It is offered only on
// hosts registered as callback URLs on Cognito app client 7anmab22h1r3968o5tinp682kj.
// pankgraph.org is registered too but stays off until REACT_APP_ENABLE_LOGIN=true.
const LOGIN_HOSTS = ['dev.pankgraph.org', 'localhost'];

export const PROFILE_PATH = '/account/profile';
export const PANCREATLAS_HISTORY_PATH = '/account/pancreatlas-history';

export function isLoginEnabled(
  hostname = typeof window === 'undefined' ? '' : window.location.hostname,
  flag = process.env.REACT_APP_ENABLE_LOGIN,
) {
  // The Cognito callback is <origin>/callback, so prefixed builds cannot complete sign-in.
  if (TECH_DEMO || UI_BASE_PATH) return false;
  const value = String(flag || '').trim().toLowerCase();
  if (value === 'true') return true;
  if (value === 'false') return false;
  return LOGIN_HOSTS.includes(hostname);
}
