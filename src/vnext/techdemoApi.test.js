import { demoRunId, techdemoRequest } from './techdemoApi';
import { projectionForRun } from './contracts';
import { queryRecovery } from './QueryRecoveryDialog';
import fixture from './techdemoFixture.json';

test('run, projection and cards share a single static ADCY3 snapshot', async () => {
  const ref = {kind:'node',type_id:'Gene',id:'ENSG00000138031'};
  const data = {
    result: {title:'ADCY3 expression across pancreatic cell types',graph_revision:2,kg_release:'demo',answer:'Saved summary'},
    schema: {release_id:'demo'}, cards: [{ref, title:'ADCY3'}],
  };
  const read = jest.fn().mockResolvedValue(data);
  const run = await techdemoRequest('/agent/v2/runs/' + demoRunId, {}, read);
  expect(run.question).toBe(data.result.title);
  expect(queryRecovery(run)).toBeNull();
  const projection = projectionForRun(run);
  const result = await techdemoRequest('/results', {method: 'POST', body: JSON.stringify(projection)}, read);
  const path = '/results/' + encodeURIComponent(result.result_id) + '?graph_revision=' + run.graph_revision;
  expect(await techdemoRequest(path, {}, read)).toMatchObject(data.result);
  expect(await techdemoRequest('/viewer/v1/schema?release_id=demo', {}, read)).toEqual(data.schema);
  const inspect = {method:'POST', body:JSON.stringify({ref,release_id:'demo'})};
  expect(await techdemoRequest('/viewer/v1/inspect', inspect, read)).toEqual(data.cards[0]);
  await expect(techdemoRequest(path + '0', {}, read)).rejects.toThrow('fixed demo');
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith('/techdemo/adcy3-20261218.json', expect.anything());
});

test.each([
  ['/agent/v2/plans','POST'], ['/agent/v2/runs/33333333-3333-4333-8333-333333333333','GET'],
  ['/results/another','GET'], ['/results','POST'], ['/viewer/v1/query','POST'],
])('blocks other runs, projections and commands on %s', async (path, method) => {
  const read = jest.fn();
  await expect(techdemoRequest(path, {method}, read)).rejects.toThrow('fixed demo');
  expect(read).not.toHaveBeenCalled();
});

test.each([
  [false, ['graph_viewer', 'genome_browser', 'functional_browser', 'qtl_browser']],
  [true, ['graph_viewer', 'single_cell_browser', 'genome_browser', 'qtl_browser']],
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
