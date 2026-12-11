import React from 'react';
import {Navigate, useLocation} from 'react-router-dom';
import policy from './schema/release_surface.json';
export const hiddenReleasePath = path => policy.hidden_routes.some(prefix => path === prefix || path.startsWith(prefix + '/'));
export const hiddenReleaseQuery = (path, search, hostname) =>
  ['pankgraph.org', 'www.pankgraph.org'].includes(hostname)
  && /^\/result(?:-new2?)?\/?$/.test(path)
  && ['plandemo', 'mock_plan', 'debug'].some(key => new URLSearchParams(search).has(key));
export default function ReleaseSurface({children}) {
  const {pathname, search} = useLocation();
  return (hiddenReleasePath(pathname) || hiddenReleaseQuery(pathname, search, window.location.hostname)) ? <Navigate to="/" replace/> : children;
}
