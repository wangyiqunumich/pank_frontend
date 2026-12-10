import React from 'react';
import {Navigate, useLocation} from 'react-router-dom';
import policy from './schema/release_surface.json';
export const hiddenReleasePath = path => policy.hidden_routes.some(prefix => path === prefix || path.startsWith(prefix + '/'));
export default function ReleaseSurface({children}) {
  const {pathname} = useLocation();
  return hiddenReleasePath(pathname) ? <Navigate to="/" replace/> : children;
}
