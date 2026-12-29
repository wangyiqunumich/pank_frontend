import { completeSignIn, returnPathFromState } from './authCallback';

test('only same-site paths are used as the return target', () => {
  expect(returnPathFromState({ returnTo: '/skills?x=1#a' })).toBe('/skills?x=1#a');
  expect(returnPathFromState({ returnTo: '//evil.example' })).toBe('/');
  expect(returnPathFromState({ returnTo: '/\\evil.example' })).toBe('/');
  expect(returnPathFromState({ returnTo: 'https://evil.example' })).toBe('/');
  expect(returnPathFromState({ returnTo: '/callback?code=1' })).toBe('/');
  expect(returnPathFromState(undefined)).toBe('/');
  expect(returnPathFromState('/skills')).toBe('/');
});

test('completeSignIn removes the code from the URL and tells the router', () => {
  window.history.replaceState({ idx: 0 }, '', '/callback?code=abc&state=xyz');
  const onPop = jest.fn();
  window.addEventListener('popstate', onPop);
  try {
    completeSignIn({ state: { returnTo: '/account/profile' } });
    expect(window.location.pathname).toBe('/account/profile');
    expect(window.location.search).toBe('');
    expect(window.history.state).toEqual({ idx: 0 });
    expect(onPop).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener('popstate', onPop);
    window.history.replaceState(null, '', '/');
  }
});
