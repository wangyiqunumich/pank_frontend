// The demo reopens one completed dev result. No new plan, projection or session.
export const demoRunId = 'simple-qwen-f1b23f26394b4da888052a0a4ca152f9';
export const demoTab = { id: 'single_cell_browser' };
const title = 'ADCY3 expression across the pancreas';
const revision = 2;
const resultId = demoRunId + ':final';

export function techdemoRequest(path, options = {}, read) {
  const route = path.split('?')[0];
  const method = options.method || 'GET';
  if (method === 'GET' && route === '/agent/v2/runs/' + demoRunId) {
    return {
      run_id: demoRunId, session_id: 'scbrowser-adcy3-demo', question: title,
      status: 'completed', graph_complete: true, graph_revision: revision,
      plan: { original_question: title, steps: [{id: 'graph', title: 'Retrieve the requested nodes and relationships'}] },
      evidence: { graph_version: demoRunId + ':enriched', follow_up_questions: [] },
    };
  }
  if (method === 'POST' && route === '/results') {
    const body = JSON.parse(options.body || '{}');
    if (body.run_id === demoRunId && body.phase === 'final' && body.graph_revision === revision) {
      return { result_id: resultId };
    }
  }
  if (method === 'GET' && path === '/results/' + encodeURIComponent(resultId) + '?graph_revision=' + revision) {
    return read('/pankgraph-vnext/api' + path, options);
  }
  // Retain the standard graph's read-only evidence cards and tables.
  if ((method === 'GET' && route === '/viewer/v1/schema')
      || (method === 'POST' && ['/viewer/v1/inspect', '/viewer/v1/table'].includes(route))) {
    return read('/pankgraph-vnext/api' + path, options);
  }
  if (route.endsWith('/interactions') && method === 'POST') return {status:'ignored_fixed_demo'};
  throw Object.assign(new Error('This fixed demo does not run agent queries.'), {status: 404});
}
