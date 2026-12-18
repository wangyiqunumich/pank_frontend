describe('isolated techdemo hosting', () => {
  const original = process.env.PUBLIC_URL;
  afterEach(() => { process.env.PUBLIC_URL = original; jest.resetModules(); });
  test('all demo resources use the dedicated same-origin prefix', () => {
    window.history.replaceState({}, '', '/techdemo/');
    const marker = document.createElement('meta');
    marker.name = 'pankgraph-page'; marker.content = 'techdemo';
    document.head.append(marker);
    jest.resetModules();
    const { sitePath, apiPath } = require('./api');
    marker.remove();
    window.history.replaceState({}, '', '/');
    const { isDevHost } = require('./runtimeConfig');
    expect(sitePath('/scbrowser/embed.json')).toBe('/techdemo/scbrowser/embed.json');
    expect(sitePath('/api/pankbase-data/v1/expression')).toBe('/techdemo/api/pankbase-data/v1/expression');
    expect(apiPath('/results')).toBe('/techdemo/api/results');
    expect(isDevHost('jieliulab3.dcmb.med.umich.edu')).toBe(true);
    expect(isDevHost('pankgraph.org')).toBe(false);
  });
  test('root build retains existing API and asset routes', () => {
    process.env.PUBLIC_URL = ''; jest.resetModules();
    const { sitePath, apiPath } = require('./api');
    expect(sitePath('/scbrowser/embed.json')).toBe('/scbrowser/embed.json');
    expect(apiPath('/results')).toBe('/pankgraph-vnext/api/results');
  });
});

test('only the exact dev path or a marked local preview selects scBrowser', () => {
  const {isTechDemo} = require('./hosting');
  for (const pathname of ['/techdemo', '/techdemo/']) {
    expect(isTechDemo({hostname: 'dev.pankgraph.org', pathname})).toBe(true);
    for (const hostname of ['pankgraph.org','www.pankgraph.org','jieliulab3.dcmb.med.umich.edu']) {
      expect(isTechDemo({hostname, pathname}, true)).toBe(false);
    }
  }
  for (const pathname of ['/', '/tech_demo', '/techdemo/result-new2', '/result-new2', '/result-new', '/techdemo/index.html']) {
    expect(isTechDemo({hostname: 'dev.pankgraph.org', pathname}, true)).toBe(false);
  }
});

test('local demo selection requires both the dedicated document and its path', () => {
  const marker = document.createElement('meta');
  marker.name = 'pankgraph-page';
  marker.content = 'techdemo';
  const originalUrl = window.location.href;
  try {
    document.head.append(marker);
    window.history.replaceState({}, '', '/result-new2?profile=techdemo');
    jest.resetModules();
    expect(require('./hosting').TECH_DEMO).toBe(false);
    window.history.replaceState({}, '', '/techdemo/');
    jest.resetModules();
    expect(require('./hosting').TECH_DEMO).toBe(true);
    marker.remove();
    jest.resetModules();
    expect(require('./hosting').TECH_DEMO).toBe(false);
  } finally {
    marker.remove();
    window.history.replaceState({}, '', originalUrl);
    jest.resetModules();
  }
});

 test('release policy disables fixtures even with a demo document and path', () => {
  jest.doMock('./schema/release_surface.json', () => ({demo_enabled: false}));
  const marker = document.createElement('meta'); marker.name='pankgraph-page'; marker.content='techdemo';
  const originalUrl = window.location.href;
  try {
    document.head.append(marker); window.history.replaceState({}, '', '/techdemo/');
    jest.isolateModules(() => {
      expect(require('./hosting').TECH_DEMO).toBe(false);
      expect(require('./hosting').moduleApiPath('/qtl/catalog')).toBe('/techdemo/api/qtl/catalog');
    });
  } finally {
    jest.dontMock('./schema/release_surface.json');
    marker.remove();
    window.history.replaceState({}, '', originalUrl);
  }
});
