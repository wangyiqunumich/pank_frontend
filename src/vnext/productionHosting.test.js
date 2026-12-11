describe('production hosting contract', () => {
  const location = window.location;
  afterEach(() => { Object.defineProperty(window, 'location', {value: location, configurable: true}); jest.resetModules(); });
  test('production defaults to the published agent and isolated same-origin API', async () => {
    Object.defineProperty(window, 'location', {value: new URL('https://pankgraph.org/'), configurable: true});
    jest.resetModules();
    const runtime = require('./runtimeConfig');
    const hosting = require('./hosting');
    const api = require('./api');
    global.fetch = jest.fn();
    await runtime.loadDevConfig();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(runtime.getDevConfig()).toEqual({vnextEnabled:true,colocEnabled:false,apiBase:'/pankgraph-production/api'});
    expect(hosting.DEV_MODULES).toBe(true);
    expect(hosting.TECH_DEMO).toBe(false);
    expect(api.apiPath('/agent/v2/plans')).toBe('/pankgraph-production/api/agent/v2/plans');
    expect(api.sitePath('/scbrowser/embed.json')).toBe('/scbrowser/embed.json');
    expect(runtime.normalizeDevConfig({apiBase:runtime.DIRECT_API_BASE},'pankgraph.org').apiBase).toBe('/pankgraph-production/api');
  });
});
