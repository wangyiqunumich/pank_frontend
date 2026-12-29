const { createProxyMiddleware } = require('http-proxy-middleware');

const target = process.env.PANKGRAPH_DEV_PROXY_TARGET || 'https://api-dev.pankgraph.org';
const upstreamOrigin = new URL(target).origin;
const apiPath = /^\/pankgraph-vnext\/(?:api|access)(?:\/|$)/;

module.exports = function setupProxy(app) {
  const proxy = createProxyMiddleware({
    target,
    changeOrigin: true,
    secure: true,
    logLevel: 'warn',
    onProxyReq(proxyReq, req) {
      // The local origin was checked below. Keep Origin aligned with the upstream Host.
      if (req.headers.origin) proxyReq.setHeader('origin', upstreamOrigin);
      proxyReq.removeHeader('cookie');
      proxyReq.removeHeader('referer');
    },
    onProxyRes(proxyRes) {
      delete proxyRes.headers['set-cookie'];
    },
  });

  app.use((req, res, next) => {
    if (!apiPath.test(req.path)) return next();
    const { host, origin } = req.headers;
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
    const sameOrigin = origin === `${req.protocol}://${host}`;
    const read = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!local || req.headers['sec-fetch-site'] === 'cross-site' || (!sameOrigin && (origin || !read))) {
      return res.sendStatus(403);
    }
    return proxy(req, res, next);
  });
};
