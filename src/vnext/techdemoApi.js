// Only the standalone dev document reads this static asset. No run, result,
// literature or graph-viewer lookup is needed to display the saved page.
export const demoRunId = 'techdemo-adcy3-20261218';
export const demoTab = { id: 'single_cell_browser' };
const resultId = demoRunId + ':final';
const asset = '/techdemo/adcy3-20261218.json';
let snapshot;

export async function techdemoRequest(path, options = {}, read) {
  const route = path.split('?')[0];
  const method = options.method || 'GET';
  if (method === 'GET' && route === '/agent/v2/runs/' + demoRunId) {
    if (!snapshot) snapshot = await read(asset, {signal: options.signal});
    const {title, graph_revision} = snapshot.result;
    return {
      run_id: demoRunId, session_id: demoRunId, question: title,
      status: 'partial', graph_complete: true, graph_revision,
      plan: { original_question: title, steps: [{id: 'graph', title: 'Retrieve the requested nodes and relationships'}] },
      evidence: { graph_version: demoRunId, follow_up_questions: [] },
    };
  }
  if (snapshot && method === 'POST' && route === '/results') {
    const body = JSON.parse(options.body || '{}');
    if (body.run_id === demoRunId && body.phase === 'final' && body.graph_revision === snapshot.result.graph_revision) {
      return { result_id: resultId };
    }
  }
  if (snapshot && method === 'GET' && path === '/results/' + encodeURIComponent(resultId) + '?graph_revision=' + snapshot.result.graph_revision) {
    return { ...snapshot.result, result_id: resultId, run_id: demoRunId };
  }
  if (snapshot && method === 'GET' && route === '/viewer/v1/schema') return snapshot.schema;
  if (snapshot && method === 'POST' && ['/viewer/v1/inspect','/viewer/v1/table'].includes(route)) {
    const {ref, release_id} = JSON.parse(options.body || '{}');
    const card = snapshot.cards.find(item => item.ref.kind === ref?.kind && item.ref.type_id === ref.type_id && item.ref.id === ref.id);
    if (card && release_id === snapshot.result.kg_release) {
      if (route === '/viewer/v1/inspect') return card;
      // Only explicit drill-down requests use the normal paginated evidence API.
      return read('/pankgraph-vnext/api/viewer/v1/table', options);
    }
  }
  if (route.endsWith('/interactions') && method === 'POST') return {status:'ignored_fixed_demo'};
  throw Object.assign(new Error('This fixed demo does not run agent queries.'), {status: 404});
}
