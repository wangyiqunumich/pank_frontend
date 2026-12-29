const { createProxyMiddleware } = require('http-proxy-middleware');
const setupProxy = require('./setupProxy');

jest.mock('http-proxy-middleware', () => ({ createProxyMiddleware: jest.fn() }));

const proxy = jest.fn();
const next = jest.fn();
const res = { sendStatus: jest.fn() };
let handle;

beforeEach(() => {
  jest.clearAllMocks();
  createProxyMiddleware.mockReturnValue(proxy);
  setupProxy({ use: middleware => { handle = middleware; } });
});

test('the local query forwards its original path and matches the upstream origin', () => {
  const req = {
    method: 'POST', path: '/pankgraph-vnext/api/agent/v2/plans', protocol: 'http',
    headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
  };
  handle(req, res, next);
  expect(proxy).toHaveBeenCalledWith(req, res, next);
  const options = createProxyMiddleware.mock.calls[0][0];
  const upstream = { setHeader: jest.fn(), removeHeader: jest.fn() };
  options.onProxyReq(upstream, req);
  expect(upstream.setHeader).toHaveBeenCalledWith('origin', new URL(options.target).origin);
  expect(upstream.removeHeader).toHaveBeenCalledWith('cookie');
});

test('polling is proxied while account and other non-vNext routes stay local', () => {
  const req = { method: 'GET', protocol: 'http', headers: { host: '127.0.0.1:3000' } };
  handle({ ...req, path: '/pankgraph-vnext/api/agent/v2/runs/example' }, res, next);
  handle({ ...req, path: '/account/profile' }, res, next);
  expect(proxy).toHaveBeenCalledTimes(1);
  expect(next).toHaveBeenCalledTimes(1);
});

test('a different browser origin cannot submit through the local proxy', () => {
  handle({
    method: 'POST', path: '/pankgraph-vnext/api/agent/v2/plans', protocol: 'http',
    headers: { host: 'localhost:3000', origin: 'http://localhost:3001' },
  }, res, next);
  expect(res.sendStatus).toHaveBeenCalledWith(403);
  expect(proxy).not.toHaveBeenCalled();
});
