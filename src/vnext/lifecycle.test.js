import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import AgentResultView, { ConventionalResultView, useProjectedResult, readPriorConversation } from './ResultView';
import ConnectionNotice from './ConnectionNotice';
import * as api from './api';

jest.mock('react-markdown', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div> }));
jest.mock('remark-gfm', () => ({ __esModule: true, default: () => {} }));
jest.mock('react-slick', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div> }));
jest.mock('./KnowledgeGraph', () => ({ __esModule: true, default: ({ graphData }) => <div data-testid="graph">{graphData.nodes.map((node) => node['~id']).join(',')}</div> }));
jest.mock('./api', () => ({ ...jest.requireActual('./api'), getRun: jest.fn(), getResult: jest.fn(), createPlanOnce: jest.fn(), createResultOnce: jest.fn(), pollResult: jest.fn(), watchRun: jest.fn(), revisePlan: jest.fn(), confirmPlan: jest.fn(), cancelRun: jest.fn(), cancelRequest: jest.fn(), retryFormatter: jest.fn() }));

const snapshot = (id = 'r1', question = 'Which cells express INS?') => ({ run_id: id, plan_id: `p-${id}`, session_id: 's1', question, status: 'awaiting_confirmation', event_sequence: 40, plan: { interpreted_question: question, steps: [{ id: 's1', title: 'Check expression', question }] }, preview: { status: 'complete', evidence: {graph_version:'test'} }, include_context: true });
beforeEach(() => {
  jest.clearAllMocks(); localStorage.clear(); sessionStorage.clear();
  api.getRun.mockImplementation(async (id) => snapshot(id));
  api.createResultOnce.mockImplementation(async ({ run_id, phase }) => ({ result_id: `${run_id}-${phase}` }));
  api.pollResult.mockImplementation(async (id, update) => { const result = { status: 'ready', component_status: { resources: 'not_applicable' }, combined_query_result: { nodes: [{ '~id': id }], edges: [] }, resources_tabs: {} }; update(result); return result; });
  api.watchRun.mockReturnValue(jest.fn());
  api.cancelRun.mockResolvedValue({ status: 'cancelled' });
  api.cancelRequest.mockResolvedValue({ cancel_requested: true });
  api.retryFormatter.mockResolvedValue({ run_id: 'r1', status: 'running' });
});
const mount = () => render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}><AgentResultView contentAnchorPrefix="lifecycle" onContentMeta={jest.fn()} /></MemoryRouter>);

test('graph projection publishes one complete snapshot and holds it through pending updates', async () => {
  let update;
  api.pollResult.mockImplementation(async (_, onUpdate) => { update = onUpdate; });
  mount();
  await waitFor(() => expect(update).toBeDefined());
  const frame = (id, graphStatus) => ({ status: 'processing', component_status: { graph: { status: graphStatus } },
    combined_query_result: { nodes: [{ '~id': id }], edges: [] } });
  act(() => update(frame('first-partial', 'preparing')));
  expect(screen.getByRole('status', { name: 'Loading graph' })).toBeTruthy();
  expect(screen.queryByTestId('graph')).toBeNull();
  act(() => update(frame('first-complete', 'ready')));
  const graph = screen.getByTestId('graph');
  expect(graph.textContent).toBe('first-complete');
  act(() => update(frame('next-partial', 'processing')));
  expect(screen.getByTestId('graph')).toBe(graph);
  expect(graph.textContent).toBe('first-complete');
  act(() => update(frame('next-complete', 'ready')));
  expect(screen.getByTestId('graph')).toBe(graph);
  expect(graph.textContent).toBe('next-complete');
});
function RouteProbe() { return <div data-testid="current-route">{useLocation().pathname}</div>; }

test('follow-ups are numbered in conversation order and retain their numbers after reopening', async () => {
  api.getRun.mockImplementation(async id => ({ ...snapshot(id, `Question ${id}`), status: 'completed', graph_answer: `Answer ${id}`, graph_complete: true, evidence: { graph_version: 'test' } }));
  api.getResult.mockImplementation(async id => ({ result_id: id, status: 'ready', combined_query_result: { nodes: [], edges: [] } }));
  api.createPlanOnce.mockResolvedValueOnce({ run_id: 'r2' }).mockResolvedValueOnce({ run_id: 'r3' });
  const meta = jest.fn();
  const first = render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}><AgentResultView contentAnchorPrefix="numbering" onContentMeta={meta} /></MemoryRouter>);
  await screen.findByText('Answer r1');
  expect(screen.getAllByText(/^Q\d+$/).map(chip => chip.textContent)).toEqual(['Q1']);
  await act(async () => { await meta.mock.calls.at(-1)[0].followUpHandler('Second question'); });
  await screen.findByText('Answer r2');
  expect(screen.getAllByText(/^Q\d+$/).map(chip => chip.textContent)).toEqual(['Q1', 'Q2']);
  await act(async () => { await meta.mock.calls.at(-1)[0].followUpHandler('Third question'); });
  await screen.findByText('Answer r3');
  expect(screen.getAllByText(/^Q\d+$/).map(chip => chip.textContent)).toEqual(['Q1', 'Q2', 'Q3']);
  first.unmount();
  const earlier = render(<MemoryRouter initialEntries={['/result-new2?run_id=r2&session_id=s1']}><AgentResultView contentAnchorPrefix="earlier" /></MemoryRouter>);
  await screen.findByText('Answer r1');
  expect(await screen.findByText('Answer r2')).toBeTruthy();
  expect(screen.queryByText('Answer r3')).toBeNull();
  expect(JSON.parse(localStorage.getItem('pank-vnext:session:s1'))).toEqual(['r1', 'r2', 'r3']);
  earlier.unmount();
  render(<MemoryRouter initialEntries={['/result-new2?provider=vnext&session_id=s1']}><AgentResultView contentAnchorPrefix="reopened" /></MemoryRouter>);
  await screen.findByText('Answer r1');
  await screen.findByText('Answer r3');
  expect(screen.getAllByText(/^Q\d+$/).map(chip => chip.textContent)).toEqual(['Q1', 'Q2', 'Q3']);
});

test('switching saved conversations removes the previous answer while the new read is pending or fails', async () => {
  let rejectRead;
  api.getRun.mockImplementation(id => id === 'r1'
    ? Promise.resolve({ ...snapshot(id), status: 'completed', graph_answer: 'First conversation answer' })
    : new Promise((_, reject) => { rejectRead = reject; }));
  function SwitchConversation() {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/result-new2?run_id=other')}>Switch conversation</button>;
  }
  const meta = jest.fn();
  render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}><SwitchConversation /><AgentResultView onContentMeta={meta} /></MemoryRouter>);
  await screen.findByText('First conversation answer');
  fireEvent.click(screen.getByRole('button', { name: 'Switch conversation' }));
  await waitFor(() => expect(rejectRead).toBeDefined());
  expect(screen.queryByText('First conversation answer')).toBeNull();
  expect(meta.mock.calls.at(-1)[0].isQuestionComplete).toBe(false);
  await act(async () => rejectRead(new Error('Saved read failed')));
  expect(screen.getByRole('button', { name: 'Retry', exact: true })).toBeTruthy();
  expect(screen.queryByText('First conversation answer')).toBeNull();
  expect(api.createPlanOnce).not.toHaveBeenCalled();
});

test('saved run hydrates preview, resumes cursor, and does not create a model call', async () => {
  const { unmount } = mount();
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r1-preview'));
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(api.watchRun).toHaveBeenCalledWith('r1', 40, expect.any(Function), expect.any(Function), expect.any(Function));
  expect(api.createResultOnce).toHaveBeenCalledTimes(1);
  unmount();
  expect(api.watchRun.mock.results[0].value).toHaveBeenCalled();
});

test('formatter failure retries only formatting on the existing run', async () => {
  api.getRun.mockResolvedValueOnce({ ...snapshot(), status: 'partial', graph_complete: true, evidence: { graph_version: 'test' }, errors: [{ component: 'formatter', message: 'Formatting failed' }] }).mockResolvedValue({ ...snapshot(), status: 'running' });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry answer' }));
  await waitFor(() => expect(api.retryFormatter).toHaveBeenCalledWith('r1'));
  expect(api.createPlanOnce).not.toHaveBeenCalled(); expect(api.revisePlan).not.toHaveBeenCalled();
});

test('failed projection admission reconnects without creating another investigation', async () => {
  api.createResultOnce.mockRejectedValueOnce(new Error('Projection unavailable')).mockResolvedValue({ result_id: 'projection' });
  function Probe() {
    const [result, , connection] = useProjectedResult({ run_id: 'r1', phase: 'preview', graph_revision: 2 });
    return <><ConnectionNotice status={connection.status} onReconnect={connection.reconnect} /><output>{result?.graph_revision}</output></>;
  }
  api.pollResult.mockImplementation(async (_, update) => update({ status: 'ready', graph_revision: 2 }));
  render(<Probe />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2'));
  expect(api.createResultOnce).toHaveBeenCalledTimes(2);
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(api.pollResult).toHaveBeenCalledWith('projection', expect.any(Function), expect.objectContaining({ graph_revision: 2 }));
});
test('cancel leaves immediately while plan creation is still pending, then cancels the created run', async () => {
  let finishCreation;
  api.createPlanOnce.mockReturnValue(new Promise((resolve) => { finishCreation = resolve; }));
  api.cancelRun.mockReturnValue(new Promise(() => {}));
  render(<MemoryRouter initialEntries={[`/result-new2?question=${btoa('Which cells express INS?')}`]}>
    <AgentResultView contentAnchorPrefix="lifecycle" onContentMeta={jest.fn()} />
    <RouteProbe />
  </MemoryRouter>);
  const cancel = await screen.findByRole('button', { name: 'Cancel and ask a new question' });
  fireEvent.click(cancel);
  expect(screen.getByTestId('current-route').textContent).toBe('/');
  expect(api.cancelRequest).toHaveBeenCalledWith(api.createPlanOnce.mock.calls[0][2]);
  finishCreation({ run_id: 'created-run' });
  await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith('created-run'));
});

test('cancel still cancels the current run when an in-flight confirmation fails', async () => {
  let rejectConfirm;
  api.confirmPlan.mockReturnValue(new Promise((_, reject) => { rejectConfirm = reject; }));
  render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}>
    <AgentResultView contentAnchorPrefix="lifecycle" />
    <RouteProbe />
  </MemoryRouter>);
  await screen.findByTestId('graph');
  fireEvent.click(document.getElementById('lifecycle-plan-proceed-button'));
  await waitFor(() => expect(api.confirmPlan).toHaveBeenCalledWith('p-r1', 'r1'));
  // Exercise cancel from a recovery dialog while the confirmation is uncertain.
  const emit = api.watchRun.mock.calls[0][2];
  act(() => emit({ seq: 41, type: 'terminal', payload: { status: 'failed', error: { message: 'Confirmation failed' } } }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel query' }));
  expect(screen.getByTestId('current-route').textContent).toBe('/');
  expect(api.cancelRun).toHaveBeenCalledWith('r1');
  await act(async () => rejectConfirm(new Error('Confirmation connection lost')));
  await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith('r1'));
});

test('cancel also cleans up a late replacement run even when cancelling the current run fails', async () => {
  let finishRevision;
  api.revisePlan.mockReturnValue(new Promise(resolve => { finishRevision = resolve; }));
  api.cancelRun.mockRejectedValueOnce(new Error('Temporary cancel outage')).mockResolvedValue({ status: 'cancelled' });
  render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}>
    <AgentResultView contentAnchorPrefix="lifecycle" />
    <RouteProbe />
  </MemoryRouter>);
  await screen.findByTestId('graph');
  fireEvent.change(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters'), { target: { value: 'Use SST instead' } });
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await waitFor(() => expect(api.revisePlan).toHaveBeenCalled());
  act(() => api.watchRun.mock.calls[0][2]({ seq: 41, type: 'terminal', payload: { status: 'failed', error: { message: 'Revision interrupted' } } }));
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel query' }));
  expect(screen.getByTestId('current-route').textContent).toBe('/');
  expect(api.cancelRun).toHaveBeenCalledWith('r1');
  await act(async () => finishRevision({ run_id: 'replacement' }));
  await waitFor(() => expect(api.cancelRun).toHaveBeenCalledWith('replacement'));
});

test('revision creates a fresh run and graph while preserving the edited biological question', async () => {
  api.revisePlan.mockResolvedValue({ run_id: 'r2' });
  api.getRun.mockImplementation(async (id) => snapshot(id, id === 'r2' ? 'Which cells express SST?' : 'Which cells express INS?'));
  mount();
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r1-preview'));
  expect(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters').value).toBe('');
  fireEvent.change(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters'), { target: { value: 'Which cells express SST?' } });
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r2-preview'));
  expect(api.revisePlan).toHaveBeenCalledWith('p-r1', 'Which cells express SST?', true, expect.any(String));
  expect(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters').value).toBe('');
  expect(api.createPlanOnce).not.toHaveBeenCalled();
});
test('SSE text is appended once and final evidence requests one final projection', async () => {
  api.getRun.mockResolvedValue({ ...snapshot(), status: 'running', graph_answer: 'Already saved ' });
  mount();
  await waitFor(() => expect(api.watchRun).toHaveBeenCalled());
  const emit = api.watchRun.mock.calls[0][2];
  act(() => {
    emit({ sequence: 41, type: 'graph_answer', payload: { text: 'new text', delta: true } });
    emit({ sequence: 41, type: 'graph_answer', payload: { text: 'new text', delta: true } });
  });
  expect(screen.getByText('Already saved new text')).toBeTruthy();
  act(() => emit({ sequence: 42, type: 'graph_answer', payload: { answer: 'Final [G1]', delta: false, evidence: { graph_version:'test', completeness: 'complete' } } }));
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r1-final'));
  expect(api.createResultOnce.mock.calls.map(([payload]) => payload.phase)).toEqual(['preview', 'final']);
  expect(screen.getByText('Final [G1]')).toBeTruthy();
});

test('preview stays mounted while final projection is pending, then updates in place', async () => {
  api.getRun.mockResolvedValue({ ...snapshot(), status: 'running' });
  let finalUpdate;
  const originalPoll = api.pollResult.getMockImplementation();
  api.pollResult.mockImplementation((id, update, options) => {
    if (id.endsWith('-final')) { finalUpdate = update; update({status:'queued'}); return Promise.resolve(); }
    return originalPoll(id, update, options);
  });
  mount();
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r1-preview'));
  const graph = screen.getByTestId('graph');
  const emit = api.watchRun.mock.calls[0][2];
  act(() => emit({ sequence: 41, type:'graph_answer', payload:{answer:'Final answer', evidence:{graph_version:'test', completeness:'complete'}} }));
  await waitFor(() => expect(finalUpdate).toBeDefined());
  expect(screen.getByTestId('graph')).toBe(graph);
  expect(graph.textContent).toBe('r1-preview');
  act(() => finalUpdate({status:'ready', combined_query_result:{nodes:[{'~id':'final-evidence'}], edges:[]}, resources_tabs:{}}));
  expect(screen.getByTestId('graph')).toBe(graph);
  expect(graph.textContent).toBe('final-evidence');
});

test('manual result reconnect reads the existing result and preserves its graph', async () => {
  let calls = 0;
  api.pollResult.mockImplementation(async (id, update) => {
    calls += 1;
    update({ result_id: id, status: 'ready', combined_query_result: { nodes: [{ '~id': 'preserved' }], edges: [] } });
    if (calls === 1) throw new Error('Temporary read outage');
  });
  function Probe() {
    const [result, , connection] = useProjectedResult({ run_id: 'r1', phase: 'preview' });
    return <><ConnectionNotice status={connection.status} onReconnect={connection.reconnect} />{result && <div data-testid="saved-graph">{result.combined_query_result.nodes[0]['~id']}</div>}</>;
  }
  render(<Probe />);
  const reconnect = await screen.findByRole('button', { name: 'Retry' });
  const graph = screen.getByTestId('saved-graph');
  fireEvent.click(reconnect);
  await waitFor(() => expect(api.pollResult).toHaveBeenCalledTimes(2));
  expect(api.createResultOnce).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('saved-graph')).toBe(graph);
  expect(api.createPlanOnce).not.toHaveBeenCalled();
});

test('a failed saved-run read offers read-only reconnect instead of a new query', async () => {
  api.getRun.mockRejectedValueOnce(new Error('Read unavailable')).mockResolvedValue(snapshot());
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await screen.findByTestId('graph');
  expect(api.getRun).toHaveBeenCalledTimes(2);
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Retry original question' })).toBeNull();
});

test('late result updates after changing scope cannot replace the current graph', async () => {
  const updates = {};
  api.pollResult.mockImplementation(async (id, update) => { updates[id] = update; });
  function Probe({ id }) { const [result] = useProjectedResult({ run_id: id, phase: 'preview' }); return <output>{result?.result_id || 'waiting'}</output>; }
  const { rerender } = render(<Probe id="old" />);
  await waitFor(() => expect(updates['old-preview']).toBeDefined());
  rerender(<Probe id="new" />);
  await waitFor(() => expect(updates['new-preview']).toBeDefined());
  act(() => updates['new-preview']({ result_id: 'new-preview', status: 'ready' }));
  act(() => updates['old-preview']({ result_id: 'old-preview', status: 'ready' }));
  expect(screen.getByRole('status').textContent).toBe('new-preview');
});


test('unknown session history does not create an investigation from a saved question', async () => {
  render(<MemoryRouter initialEntries={['/agent-vnext?session_id=legacy&question=SU5T']}><AgentResultView /></MemoryRouter>);
  await screen.findByText(/This saved investigation is not available/);
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(api.getRun).not.toHaveBeenCalled();
});


test('saved conversation hydration reads prior final snapshots without creating work', async () => {
  localStorage.setItem('pank-vnext:presentation:r0:final', JSON.stringify('saved-result'));
  api.getRun.mockImplementation(async (id) => ({...snapshot(id), status: id === 'superseded' ? 'superseded' : 'completed', graph_answer: 'Recorded answer'}));
  api.getResult.mockResolvedValue({ result_id:'saved-result', status:'ready', combined_query_result:{nodes:[],edges:[]} });
  const history = await readPriorConversation(['r0','superseded','r1'], 'r1');
  expect(history.items.map(item=>item.run.run_id)).toEqual(['r0']);
  expect(api.getResult).toHaveBeenCalledWith('saved-result', {});
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(api.createResultOnce).not.toHaveBeenCalled();
});
test('missing prior presentation preserves the saved answer with an explicit graph notice', async () => {
  api.getRun.mockResolvedValue({...snapshot('r0'),status:'completed',graph_answer:'Recorded answer'});
  const history = await readPriorConversation(['r0'], 'r1');
  expect(history.items[0].run.graph_answer).toBe('Recorded answer');
  expect(history.items[0].error).toMatch(/saved graph presentation is unavailable/);
  expect(api.getResult).not.toHaveBeenCalled();
  expect(api.createResultOnce).not.toHaveBeenCalled();
});

test('native follow-up handler keeps the previous answer visible until new plan creation succeeds', async () => {
  api.getRun.mockImplementation(async id => ({...snapshot(id), status:'completed', graph_answer:'Recorded answer', evidence:{graph_version:'test'}, graph_complete:true}));
  let rejectPlan;
  api.createPlanOnce.mockImplementation(() => new Promise((_, reject) => { rejectPlan = reject; }));
  const onContentMeta = jest.fn();
  render(<MemoryRouter initialEntries={['/result-new2?run_id=r1&provider=vnext']}><AgentResultView onContentMeta={onContentMeta} /></MemoryRouter>);
  await screen.findByText('Recorded answer');
  const handler = onContentMeta.mock.calls.at(-1)[0].followUpHandler;
  act(() => { handler('What about SST?'); handler('What about SST?'); });
  expect(api.createPlanOnce).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Recorded answer')).toBeTruthy();
  await act(async () => rejectPlan(new Error('Temporary plan failure')));
  expect(screen.getByText('Recorded answer')).toBeTruthy();
  expect(onContentMeta.mock.calls.at(-1)[0].isQuestionComplete).toBe(true);
  expect(screen.getByText('What about SST?')).toBeTruthy();
  api.createPlanOnce.mockResolvedValueOnce({run_id:'r2'});
  fireEvent.click(screen.getByRole('button',{name:'Retry follow-up'}));
  await waitFor(() => expect(api.createPlanOnce).toHaveBeenCalledTimes(2));
  expect(api.createPlanOnce.mock.calls[1]).toEqual(['What about SST?', 's1', expect.any(String), 'r1']);
  expect(api.createPlanOnce.mock.calls[1][2]).toBe(api.createPlanOnce.mock.calls[0][2]);
  expect(api.createPlanOnce.mock.calls[1][0]).not.toBe('Which cells express INS?');
});


test('explicit saved conventional identity performs only reads, even with original query parameters', async () => {
  render(<MemoryRouter initialEntries={['/result-new?provider=vnext&result_id=saved-result&sourceTerm=snp@rs1&targetTerm=disease&relationship=GWAS']}><ConventionalResultView /></MemoryRouter>);
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('saved-result'));
  expect(api.createResultOnce).not.toHaveBeenCalled();
  expect(api.createPlanOnce).not.toHaveBeenCalled();
  expect(api.pollResult).toHaveBeenCalledWith('saved-result',expect.any(Function),expect.any(Object));
});


test('follow-up loading keeps earlier answers outside the loading body through plan hydration', async () => {
  const completed = { ...snapshot(), status: 'completed', graph_answer: 'Earlier answer remains readable', evidence: { graph_version: 'test' }, graph_complete: true };
  let resolveFollowUp;
  api.getRun.mockImplementation(id => id === 'r2'
    ? new Promise(resolve => { resolveFollowUp = resolve; })
    : Promise.resolve(completed));
  api.createPlanOnce.mockResolvedValue({ run_id: 'r2' });
  const onContentMeta = jest.fn();
  render(<MemoryRouter initialEntries={['/result-new2?run_id=r1&provider=vnext']}><AgentResultView onContentMeta={onContentMeta} /></MemoryRouter>);
  await screen.findByText('Earlier answer remains readable');
  await waitFor(() => expect(screen.getByTestId('graph').textContent).toBe('r1-final'));
  act(() => { onContentMeta.mock.calls.at(-1)[0].followUpHandler('What about SST?'); });
  await waitFor(() => expect(resolveFollowUp).toBeDefined());
  const loading = screen.getByRole('status', { name: 'Loading current question' });
  expect(loading.textContent).toContain('While you wait:');
  expect(loading.textContent).not.toMatch(/seconds elapsed/);
  expect(screen.getByText('Earlier answer remains readable')).toBeTruthy();
  expect(within(loading).queryByText('Earlier answer remains readable')).toBeNull();
  expect(screen.getByTestId('graph').textContent).toBe('r1-final');
  await act(async () => resolveFollowUp({ ...snapshot('r2', 'What about SST?'), status: 'planning', plan: null, preview: null }));
  expect(screen.getByText('Earlier answer remains readable')).toBeTruthy();
  expect(screen.getByRole('status', { name: 'Loading current question' })).toBeTruthy();
  const emit = api.watchRun.mock.calls.find(([id]) => id === 'r2')[2];
  act(() => emit({ sequence: 41, type: 'plan_ready', payload: { plan: { ...snapshot('r2', 'What about SST?').plan, review_ready: true }, plan_id: 'p-r2' } }));
  await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading current question' })).toBeNull());
  expect(screen.getByText('Earlier answer remains readable')).toBeTruthy();
});


test('follow-up while literature loads retains and updates the earlier run', async () => {
  const first = {...snapshot(),status:'running',stage:'searching_literature',followup_ready:true,graph_answer:'Earlier graph answer',evidence:{graph_version:'test'},graph_complete:true};
  api.getRun.mockImplementation(async id => id === 'r1' ? first : {...snapshot('r2'),status:'planning'});
  api.createPlanOnce.mockResolvedValue({run_id:'r2'});
  const meta=jest.fn();
  const {unmount}=render(<MemoryRouter initialEntries={['/result-new2?run_id=r1']}><AgentResultView onContentMeta={meta} /></MemoryRouter>);
  await screen.findByText('Earlier graph answer');
  await waitFor(() => expect(meta.mock.calls.at(-1)[0].isQuestionComplete).toBe(true));
  await act(async () => { await meta.mock.calls.at(-1)[0].followUpHandler('What about it?'); });
  await waitFor(() => expect(api.watchRun.mock.calls.filter(call => call[0]==='r1').length).toBeGreaterThan(1));
  const background=api.watchRun.mock.calls.filter(call=>call[0]==='r1').at(-1)[2];
  act(() => background({seq:41,type:'literature_sources',payload:{sources:{hirn:{status:'complete',answer:'Late HIRN answer',references:[]},glkb:{status:'running'}}}}));
  await screen.findByText('Late HIRN answer');
  expect(screen.getByText('Earlier graph answer')).toBeTruthy();
  expect(api.createPlanOnce.mock.calls[0][3]).toBe('r1');
  unmount();
  expect(api.watchRun.mock.results.every(result=>result.value.mock.calls.length>0)).toBe(true);
});

test('schema loop suggestions use the existing follow-up click and session contract', async () => {
  const question = 'Which other markers distinguish these populations?';
  api.getRun.mockImplementation(async (id) => ({ ...snapshot(id), status: 'completed', graph_complete: true,
    followup_ready: true, graph_answer: `Answer ${id}`, evidence: { follow_up_questions: id === 'r1' ? [question] : [] } }));
  api.createPlanOnce.mockResolvedValue({ run_id: 'r2', session_id: 's1' });
  mount();
  const suggestion = await screen.findByText(question);
  fireEvent.click(suggestion);
  await waitFor(() => expect(api.createPlanOnce).toHaveBeenCalled());
  expect(api.createPlanOnce.mock.calls[0].slice(0, 2)).toEqual([question, 's1']);
  await screen.findByText('Answer r2');
  expect(screen.getByText('Answer r1')).toBeTruthy();
});
