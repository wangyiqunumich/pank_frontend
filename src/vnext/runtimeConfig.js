import { UI_BASE_PATH, TECH_DEMO, uiPath } from './hosting';
const DEFAULTS = Object.freeze({ vnextEnabled: TECH_DEMO, colocEnabled: false, apiBase: TECH_DEMO ? `${UI_BASE_PATH}/api` : '/pankgraph-vnext/api' });
export const DIRECT_API_BASE = 'https://api-dev.pankgraph.org/pankgraph-vnext/api';
let config = DEFAULTS;
const isLocalHost = hostname => hostname === 'localhost' || hostname === '127.0.0.1';
export const isDevHost = (hostname) => isLocalHost(hostname) || hostname === 'dev.pankgraph.org' || (Boolean(UI_BASE_PATH) && hostname === 'jieliulab3.dcmb.med.umich.edu');
export const normalizeDevConfig = (value, hostname) => ({
  vnextEnabled: isDevHost(hostname) && value?.vnextEnabled === true,
  colocEnabled: isDevHost(hostname) && value?.colocEnabled === true,
  // Local browsers use the same-origin CRA proxy. The direct API accepts the deployed dev origin.
  apiBase: !isLocalHost(hostname) && isDevHost(hostname) && value?.apiBase === DIRECT_API_BASE ? DIRECT_API_BASE : DEFAULTS.apiBase,
});
export const getDevConfig = () => config;
export async function loadDevConfig() {
  if (TECH_DEMO) return config;
  if (!isDevHost(window.location.hostname)) return config;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(uiPath('/pankgraph-dev-config.json'), { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
    if (response.ok && /application\/json/i.test(response.headers.get('content-type') || '')) config = normalizeDevConfig(await response.json(), window.location.hostname);
  } catch (_) { /* Missing or unavailable config leaves the legacy default intact. */ }
  finally { clearTimeout(timer); }
  return config;
}
