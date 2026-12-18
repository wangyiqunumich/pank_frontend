/* global globalThis */
import releaseSurface from './schema/release_surface.json';
// Amplify can serve the root SPA document for /techdemo/. Only the exact
// dev entry may select the fixed result. Local previews require the built marker.
export function isTechDemo({hostname, pathname} = {}, marked = false) {
  return releaseSurface.demo_enabled && /^\/techdemo\/?$/.test(pathname)
    && (hostname === 'dev.pankgraph.org' || (marked && ['localhost', '127.0.0.1'].includes(hostname)));
}
export const TECH_DEMO = isTechDemo(globalThis.location,
  globalThis.document?.querySelector('meta[name="pankgraph-page"]')?.content === 'techdemo');
const buildBase = process.env.PUBLIC_URL === '/pankgraph-vnext' ? process.env.PUBLIC_URL : '';
export const UI_BASE_PATH = TECH_DEMO ? '/techdemo' : buildBase;
export const uiPath = (path = '/') => {
  if (/^(https?:|mailto:|#|data:)/.test(path) || path.startsWith('//')) return path;
  const absolute = path.startsWith('/') ? path : `/${path}`;
  if (!UI_BASE_PATH || absolute === UI_BASE_PATH || absolute.startsWith(`${UI_BASE_PATH}/`)) return absolute;
  return `${UI_BASE_PATH}${absolute}`;
};

export const DEV_MODULES = TECH_DEMO || ['dev.pankgraph.org', 'localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
export const moduleApiPath = path => `${TECH_DEMO ? UI_BASE_PATH : '/techdemo'}/api${path}`;
