import { demoRunId, techdemoRequest } from './techdemoApi';
import { projectionForRun } from './contracts';
import { queryRecovery } from './QueryRecoveryDialog';
import fixture from './techdemoFixture.json';

test('the fixed ADCY3 demo only reads its saved final projection and viewer evidence', () => {
  const read = jest.fn();
  const run = techdemoRequest('/agent/v2/runs/' + demoRunId, {}, read);
  expect(run.question).toBe('ADCY3 expression across the pancreas');
  expect(queryRecovery(run)).toBeNull();
  const projection = projectionForRun(run);
  const result = techdemoRequest('/results', {method: 'POST', body: JSON.stringify(projection)}, read);
  expect(read).not.toHaveBeenCalled();
  const path = '/results/' + encodeURIComponent(result.result_id) + '?graph_revision=' + run.graph_revision;
  techdemoRequest(path, {}, read);
  expect(read).toHaveBeenCalledWith('/pankgraph-vnext/api' + path, {});
  techdemoRequest('/viewer/v1/schema?release_id=demo', {}, read);
  techdemoRequest('/viewer/v1/inspect', {method:'POST'}, read);
  expect(read).toHaveBeenCalledTimes(3);
  expect(() => techdemoRequest(path + '0', {}, read)).toThrow('fixed demo');
});

test.each([
  ['/agent/v2/plans','POST'], ['/agent/v2/runs/33333333-3333-4333-8333-333333333333','GET'],
  ['/results/another','GET'], ['/results','POST'], ['/viewer/v1/query','POST'],
])('blocks other runs, projections and commands on %s', (path, method) => {
  const read = jest.fn();
  expect(() => techdemoRequest(path, {method}, read)).toThrow('fixed demo');
  expect(read).not.toHaveBeenCalled();
});

test.each([
  [false, ['graph_viewer', 'genome_browser', 'functional_browser', 'qtl_browser']],
  [true, ['graph_viewer', 'single_cell_browser']],
])('the same complete fixture obeys the selected page schema (demo: %s)', (demo, expected) => {
  jest.isolateModules(() => {
    jest.doMock('./hosting', () => ({...jest.requireActual('./hosting'), TECH_DEMO: demo}));
    const {resolveResultPage} = require('./resultPageSchema');
    const page = resolveResultPage({result: fixture.result, state: {main_visual: 'graph_viewer'}, agentKeywords: ['scmap', 'genome_browser', 'pca_explorer']});
    expect(page.mainVisuals.map(view => view.id)).toEqual(expected);
    const {firstModuleContexts} = require('./ResultModules');
    expect(Object.keys(firstModuleContexts(fixture.result))).toEqual(expected.slice(1));
  });
});
