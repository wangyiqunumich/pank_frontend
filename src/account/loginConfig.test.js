import { isLoginEnabled } from './loginConfig';

test('login is offered on the dev site and localhost by default', () => {
  expect(isLoginEnabled('dev.pankgraph.org', undefined)).toBe(true);
  expect(isLoginEnabled('localhost', undefined)).toBe(true);
});

test('production and unregistered hosts stay off unless the flag is set', () => {
  expect(isLoginEnabled('pankgraph.org', undefined)).toBe(false);
  expect(isLoginEnabled('127.0.0.1', undefined)).toBe(false);
  expect(isLoginEnabled('pankgraph.org', 'true')).toBe(true);
  expect(isLoginEnabled('dev.pankgraph.org', 'false')).toBe(false);
});
