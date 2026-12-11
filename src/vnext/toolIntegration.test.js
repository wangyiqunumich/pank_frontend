import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import queryResultReducer, { queryQueryResult } from '../redux/queryResultSlice';
import viewSchemaReducer from '../redux/viewSchemaSlice';
import searchReducer from '../redux/searchSlice';
import { flaskBackendAxiosInstanceNew } from '../axios/axios';
import { createResultOnce, pollResult, searchEntities } from './api';
import { getDevConfig } from './runtimeConfig';
import GWASExplorerPage from '../skills/GWASExplorerPage';
import QTLExplorerPage from '../skills/QTLExplorerPage';
import IntermediatePage from '../components/IntermediatePage';
import { getSummary, getDonors, getCohortTracesPng } from '../utils/functionalDataApi';
import { toolSearchState, toolViewSchema } from './toolSearch';
import { templateRequest, selectedResultParams } from './contracts';

jest.mock('../axios/axios', () => ({ flaskBackendAxiosInstanceNew: { post: jest.fn() } }));
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  createResultOnce: jest.fn(), pollResult: jest.fn(), searchEntities: jest.fn(),
  apiPath: path => `/pankgraph-vnext/api${path}`,
}));
jest.mock('./runtimeConfig', () => ({ getDevConfig: jest.fn() }));
jest.mock('../image/new_logos/gene+snp.svg', () => ({ ReactComponent: () => <svg /> }));
jest.mock('../components/AgentSidebar', () => () => <div>Existing sidebar</div>);
jest.mock('../components/IntermediateKG', () => ({ data }) => <pre data-testid="intermediate-graph">{JSON.stringify(data)}</pre>);
const makeStore = preloadedState => configureStore({ reducer: { queryResult: queryResultReducer, viewSchema: viewSchemaReducer, search: searchReducer }, preloadedState });
function RouteProbe() { const location = useLocation(); return <output data-testid="route">{location.pathname}{location.search}</output>; }
const mount = (element, store = makeStore()) => render(<Provider store={store}><MemoryRouter initialEntries={[window.location.pathname + window.location.search]}>{element}<RouteProbe /></MemoryRouter></Provider>);
beforeEach(() => {
  jest.clearAllMocks();
  getDevConfig.mockReturnValue({ vnextEnabled: true });
  window.history.replaceState({}, '', '/');
  searchEntities.mockResolvedValue({ items: [], coverage: { complete: true } });
  flaskBackendAxiosInstanceNew.post.mockResolvedValue({ data: { results: [{ snp: 'rs1016432' }] } });
});

test('typed search uses the dev namespace while existing raw consumers retain their backend', async () => {
  const store = makeStore();
  searchEntities.mockResolvedValue({ items: [{ id: 'rs1' }], coverage: { complete: false } });
  const typed = await store.dispatch(queryQueryResult({ kind: 'variant', term: 'rs1', rawResponse: true })).unwrap();
  expect(searchEntities).toHaveBeenCalledWith({ kind: 'variant', term: 'rs1' }, expect.objectContaining({ signal: expect.any(Object) }));
  expect(typed.results[0].snp).toBe('rs1');
  expect(typed.coverage.complete).toBe(false);
  expect(flaskBackendAxiosInstanceNew.post).not.toHaveBeenCalled();
  await store.dispatch(queryQueryResult({ isNeptune: false, rawResponse: true, query: 'legacy SQL' })).unwrap();
  expect(flaskBackendAxiosInstanceNew.post).toHaveBeenCalledWith('/RDSLambda', { query: 'legacy SQL' }, expect.any(Object));
});
test('disabled typed search fails closed without calling either service', async () => {
  getDevConfig.mockReturnValue({ vnextEnabled: false });
  await expect(makeStore().dispatch(queryQueryResult({ kind: 'gene', term: 'INS' })).unwrap()).rejects.toMatchObject({ message: 'The new search service is disabled.' });
  expect(searchEntities).not.toHaveBeenCalled();
  expect(flaskBackendAxiosInstanceNew.post).not.toHaveBeenCalled();
});
const signal = { snp: 'rs1016432', disease: 'MONDO:0005147', edge_id: 'a'.repeat(32), credible_set_id: 'CS1', data_source: 'T1D GWAS' };
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Go back</button>;
}
function mountFlow() {
  mount(<Routes>
    <Route path="/" element={<GWASExplorerPage />} />
    <Route path="/intermediate" element={<IntermediatePage />} />
    <Route path="/result-new2" element={<Back />} />
    <Route path="/result-new" element={<Back />} />
  </Routes>);
}
const continueSearch = () => screen.getByRole('button', { name: /Continue to .* results/i });
const clickGwasExample = () => fireEvent.click(screen.getByText(/Does rs1016432 have GWAS association/));

test('a single GWAS match opens its run directly and Back returns to the tool', async () => {
  searchEntities.mockResolvedValueOnce({ items: [{ id: signal.snp }] }).mockResolvedValue({ items: [signal, signal] });
  createResultOnce.mockResolvedValue({ result_id: 'formatter' });
  pollResult.mockResolvedValue({ run_id: 'simple-template-test', status: 'running' });
  mountFlow();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rs1016432' } });
  expect(continueSearch().disabled).toBe(true);
  await waitFor(() => expect(continueSearch().disabled).toBe(false));
  fireEvent.click(continueSearch());
  await screen.findByText('Go back');
  expect(screen.getByTestId('route').textContent).toBe('/result-new2?provider=vnext&run_id=simple-template-test');
  expect(createResultOnce).toHaveBeenCalledTimes(1);
  expect(createResultOnce.mock.calls[0][0].parameters).toMatchObject({ variant_id: signal.snp, edge_id: signal.edge_id });
  fireEvent.click(screen.getByText('Go back'));
  expect(screen.getByTestId('route').textContent).toBe('/');
  expect(flaskBackendAxiosInstanceNew.post).not.toHaveBeenCalled();
});

test('invalid GWAS input stays editable and never starts a credible-set lookup', async () => {
  mount(<GWASExplorerPage />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'xyz' } });
  await screen.findByText(/No matching variant/);
  expect(continueSearch().disabled).toBe(true);
  expect(searchEntities).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('route').textContent).toBe('/');
  clickGwasExample();
  await waitFor(() => expect(screen.queryByText(/No matching variant/)).toBeNull());
  expect(continueSearch().disabled).toBe(false);
});

test('GWAS validation failure allows a retry without changing the input', async () => {
  searchEntities.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ items: [{ id: signal.snp }] });
  mount(<GWASExplorerPage />);
  const input = screen.getByRole('combobox');
  fireEvent.change(input, { target: { value: signal.snp } });
  await screen.findByText(/Press Enter to retry/);
  expect(continueSearch().disabled).toBe(true);
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(continueSearch().disabled).toBe(false));
  expect(input.value).toBe(signal.snp);
  expect(screen.queryByText(/Press Enter to retry/)).toBeNull();
});

test('pending formatter snapshots wait for a run ID but do not wait for graph completion', async () => {
  searchEntities.mockResolvedValue({ items: [signal] });
  createResultOnce.mockResolvedValue({ result_id: 'qa-result' });
  pollResult.mockImplementationOnce(async (id, onUpdate, { stopWhen }) => {
    const queued = { status: 'queued' };
    const running = { status: 'running', run_id: 'simple-template-later' };
    if (stopWhen(queued) || !stopWhen(running)) throw new Error('Incorrect destination detection');
    return running;
  });
  mountFlow();
  clickGwasExample();
  fireEvent.click(continueSearch());
  await screen.findByText('Go back');
  expect(screen.getByTestId('route').textContent).toContain('run_id=simple-template-later');
});

test('a failed bookmark lookup can be opened again without leaving a single-match entry in history', async () => {
  searchEntities.mockResolvedValue({ items: [signal] });
  createResultOnce.mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValue({ result_id: 'ok', run_id: 'simple-template-retry' });
  render(<Provider store={makeStore()}><MemoryRouter initialEntries={['/skills', '/intermediate?sourceTerm=snp@rs1016432&relationship=GWAS&targetTerm=disease']}>
    <Routes>
      <Route path="/skills" element={<span>All tools</span>} />
      <Route path="/intermediate" element={<IntermediatePage />} />
      <Route path="/result-new2" element={<Back />} />
    </Routes>
  </MemoryRouter></Provider>);
  await screen.findByText(/Could not open this result/);
  fireEvent.click(screen.getByRole('button', { name: 'View' }));
  fireEvent.click(await screen.findByText('Go back'));
  await screen.findByText('All tools');
  expect(createResultOnce).toHaveBeenCalledTimes(2);
});

test('multiple matches reuse the search and View opens only the chosen saved result', async () => {
  const second = { ...signal, edge_id: 'b'.repeat(32), credible_set_id: 'CS2' };
  searchEntities.mockResolvedValue({ items: [signal, second], coverage: { complete: false } });
  createResultOnce.mockResolvedValue({ result_id: 'ec2-202612-selected' });
  mountFlow();
  clickGwasExample();
  fireEvent.click(continueSearch());
  const views = await screen.findAllByRole('button', { name: 'View' });
  expect(views).toHaveLength(2);
  expect(screen.getByTestId('route').textContent).toBe('/intermediate?sourceTerm=snp@rs1016432&relationship=GWAS&targetTerm=disease&resultLayout=new');
  expect(screen.getByText(/additional associations may not yet be indexed/)).toBeTruthy();
  expect(searchEntities).toHaveBeenCalledTimes(1);
  expect(createResultOnce).not.toHaveBeenCalled();
  fireEvent.click(views[1]);
  await screen.findByText('Go back');
  expect(screen.getByTestId('route').textContent).toMatch(/^\/result-new\?.*result_id=ec2-202612-selected/);
  expect(createResultOnce.mock.calls[0][0].parameters.edge_id).toBe(second.edge_id);
  expect(pollResult).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Go back'));
  await screen.findByRole('tab', { name: 'T1D GWAS (2)' });
  expect(searchEntities).toHaveBeenCalledTimes(1);
});

test('empty and failed searches keep the query and can be retried in place', async () => {
  searchEntities.mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ items: [], coverage: { complete: false } })
    .mockResolvedValue({ items: [signal] });
  createResultOnce.mockResolvedValue({ result_id: 'f', run_id: 'simple-template-quick' });
  mount(<GWASExplorerPage />);
  clickGwasExample();
  fireEvent.click(continueSearch());
  await screen.findByText(/Search is unavailable/);
  fireEvent.click(continueSearch());
  await screen.findByText(/Coverage is incomplete/);
  expect(screen.getByRole('combobox').value).toBe(signal.snp);
  expect(screen.getByTestId('route').textContent).toBe('/');
  fireEvent.click(continueSearch());
  await waitFor(() => expect(screen.getByTestId('route').textContent).toContain('run_id=simple-template-quick'));
  expect(pollResult).not.toHaveBeenCalled();
});

test('editing a query while a result is opening prevents a stale redirect', async () => {
  let done;
  searchEntities.mockResolvedValue({ items: [signal] });
  createResultOnce.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }));
  mount(<GWASExplorerPage />);
  clickGwasExample();
  fireEvent.click(continueSearch());
  await screen.findByText('Opening result…');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rs2' } });
  await act(async () => done({ result_id: 'old', run_id: 'simple-template-old' }));
  expect(screen.getByTestId('route').textContent).toBe('/');
});

test('QTL gene suggestions and auto-selection skip alternate IDs for the same symbol', async () => {
  searchEntities.mockResolvedValue({ items: [
    { name: 'CFTR', id: 'LRG_663' },
    { name: 'CFTR', id: 'ENSG00000001626' },
  ] });
  mount(<QTLExplorerPage />);
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'CFTR' } });
  await waitFor(() => expect(input.value).toBe('CFTR(ENSG00000001626)'));
  expect(continueSearch().disabled).toBe(false);
  expect(screen.queryByText('CFTR(LRG_663)')).toBeNull();
});

test('an unsupported QTL gene ID alone cannot appear as a selectable match', async () => {
  searchEntities.mockResolvedValue({ items: [{ name: 'CFTR', id: 'LRG_663' }] });
  mount(<QTLExplorerPage />);
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'LRG_663' } });
  const option = await screen.findByRole('option', { name: 'No matching Ensembl gene' });
  expect(option.getAttribute('aria-disabled')).toBe('true');
  expect(continueSearch().disabled).toBe(true);
});

test('a QTL SNP example preserves its gene and edge through direct result navigation', async () => {
  searchEntities.mockResolvedValue({ items: [{ snp: 'rs2402203', gene: 'ENSG00000001626', edge_id: 'c'.repeat(32), source_id: 'PKBDS2105PCON', credible_set_id: 'CFTR__cs1' }] });
  createResultOnce.mockResolvedValue({ result_id: 'ec2-202612-c' });
  mount(<QTLExplorerPage />);
  fireEvent.click(screen.getAllByText('Which gene is regulated by rs2402203 as a QTL?')[0]);
  fireEvent.click(continueSearch());
  await waitFor(() => expect(screen.getByTestId('route').textContent).toContain('result_id=ec2-202612-c'));
  expect(createResultOnce.mock.calls[0][0].parameters).toMatchObject({ variant_id: 'rs2402203', gene_id: 'ENSG00000001626', edge_id: 'c'.repeat(32), source_id: 'PKBDS2105PCON' });
});
test('GWAS fallback retains legacy validation and results route', async () => {
  getDevConfig.mockReturnValue({ vnextEnabled: false });
  mount(<GWASExplorerPage />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rs1016432' } });
  await waitFor(() => expect(continueSearch().disabled).toBe(false));
  expect(flaskBackendAxiosInstanceNew.post).toHaveBeenCalled();
  fireEvent.click(continueSearch());
  expect(screen.getByTestId('route').textContent).toBe('/result-new?sourceTerm=snp@rs1016432&relationship=GWAS&targetTerm=disease');
  expect(searchEntities).not.toHaveBeenCalled();
});
test('QTL gene autocomplete uses typed search without a legacy SQL request', async () => {
  searchEntities.mockResolvedValue({ items: [{ id: 'ENSG00000254647', name: 'INS' }] });
  mount(<QTLExplorerPage />);
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'INS' } });
  await waitFor(() => expect(searchEntities).toHaveBeenCalledWith({ kind: 'gene', term: 'INS' }, expect.any(Object)));
  expect(flaskBackendAxiosInstanceNew.post).not.toHaveBeenCalled();
});
test('intermediate reads the requested typed search, ignores stale autocomplete data, and keeps coverage', async () => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp@rs1&relationship=GWAS&targetTerm=disease');
  const rows = [1, 2].map(n => ({ credible_set: `set${n}`, snp: 'rs1', disease: 'MONDO:0005147', disease_name: 'Type 1 diabetes', data_source: 'T1D GWAS', pip: 0, n_snp: 5 }));
  searchEntities.mockResolvedValue({ items: rows, coverage: { complete: false } });
  const store = makeStore({ queryResult: { queryResult: { results: [{ credible_sets: [{ id: 'stale', name: 'INS' }] }] } } });
  mount(<IntermediatePage />, store);
  await screen.findByRole('tab', { name: 'T1D GWAS (2)' });
  expect(searchEntities).toHaveBeenCalledWith({ kind: 'credible_set', term: 'rs1', template_id: 'gwas_by_variant', variant_id: 'rs1' }, expect.any(Object));
  expect(screen.getByText(/additional associations may not yet be indexed/)).toBeTruthy();
  await waitFor(() => expect(JSON.parse(screen.getByTestId('intermediate-graph').textContent).credible_sets).toHaveLength(2));
  const graph = JSON.parse(screen.getByTestId('intermediate-graph').textContent);
  expect(graph.type).toBe('gwas');
  expect(graph.credible_sets).toHaveLength(2);
  expect(graph.credible_sets[0].disease_name).toBe('Type 1 diabetes');
  expect(screen.queryByRole('button', { name: 'download' })).toBeNull();
  expect(flaskBackendAxiosInstanceNew.post).not.toHaveBeenCalled();
});
test('selected QTL source and lead survive native typed result navigation', () => {
  const state = toolSearchState('?sourceTerm=snp@rs1&relationship=QTL&targetTerm=gene@ENSG1&targetSymbol=INS');
  expect(toolViewSchema(state).intermediate_page_table).toHaveLength(5);
  expect(templateRequest(selectedResultParams(state, { credible_set_id: 'cs1', lead_snp: 'rs2', data_source: 'GTEx; SusieR' }))).toEqual({ template_id: 'qtl_by_variant_gene', parameters: { variant_id: 'rs1', gene_id: 'ENSG1', credible_set_id: 'cs1', lead_variant_id: 'rs2', data_source: 'GTEx; SusieR' } });
});
test('functional API resolves its runtime base per request and preserves selected filters', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}), blob: async () => new Blob() });
  await getSummary();
  expect(fetch.mock.calls[0][0]).toBe('/pankgraph-vnext/api/functional/api/data/summary');
  await getDonors({ disease: 'T1D', sex: 'F', age_min: 0, bmi_max: 30 });
  expect(fetch.mock.calls[1][0]).toBe('/pankgraph-vnext/api/functional/api/data/donors?disease=T1D&sex=F&age_min=0&bmi_max=30');
  await getCohortTracesPng('ins_ieq', { center: 'Penn' });
  expect(fetch.mock.calls[2][0]).toBe('/pankgraph-vnext/api/functional/api/charts/cohort-traces.png?trace_type=ins_ieq&center=Penn');
  getDevConfig.mockReturnValue({ vnextEnabled: false });
  await getSummary();
  expect(fetch.mock.calls[3][0]).toBe('https://functional.pankgraph.org/api/data/summary');
});


test.each([401, 403])('intermediate denied status %s offers refresh and retry without reporting absent evidence', async (status) => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp@rs1&relationship=GWAS&targetTerm=disease');
  searchEntities.mockRejectedValue(Object.assign(new Error('Request denied'), { status }));
  mount(<IntermediatePage />);
  await screen.findByRole('heading', { name: 'Search access denied' });
  expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retry search' })).toBeTruthy();
  expect(screen.queryByText(/No matching records/)).toBeNull();
});
test('intermediate unavailable response can be retried and is never labeled no data', async () => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp@rs1&relationship=GWAS&targetTerm=disease');
  searchEntities.mockRejectedValueOnce(Object.assign(new Error('Service unavailable'), { status: 503 }))
    .mockResolvedValue({ items: [], coverage: { complete: false } });
  mount(<IntermediatePage />);
  await screen.findByRole('heading', { name: 'Search is unavailable' });
  expect(screen.getByText(/failure does not indicate an absence of associations/)).toBeTruthy();
  expect(screen.queryByText(/No matching records/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry search' }));
  await screen.findByRole('heading', { name: 'No matching records in the indexed sources' });
  expect(searchEntities).toHaveBeenCalledTimes(2);
});
test('empty partial-index search exposes coverage limits and cannot imply biological absence', async () => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp@rs1&relationship=QTL&targetTerm=gene');
  searchEntities.mockResolvedValue({ items: [], coverage: { complete: false } });
  mount(<IntermediatePage />);
  await screen.findByRole('heading', { name: 'No matching records in the indexed sources' });
  expect(screen.getByText(/Only currently indexed source files were searched/)).toBeTruthy();
  expect(screen.getByText(/does not establish that the association is absent/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retry search' })).toBeTruthy();
  expect(screen.queryByText(/No QTL records found in the dataset/)).toBeNull();
});

test('1104 PanKbase records use exact dataset URLs and retain all CFTR signals', async () => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp&relationship=QTL&targetTerm=gene@ENSG00000001626&targetSymbol=CFTR');
  const rows = [1, 2, 3].map(n => ({ edge_id: String(n).repeat(32), credible_set: `CFTR__credibleSet${n}`, snp: `rs${n}`, gene:'ENSG00000001626', gene_name:'CFTR', data_source:'PanKbase', data_source_url:'https://data.pankbase.org/curated-sets/PKBDS2105PCON/', source_id:'PKBDS2105PCON', pip:0, n_snp:3 }));
  searchEntities.mockResolvedValue({items:rows,coverage:{complete:true}});
  mount(<IntermediatePage />);
  await screen.findByRole('tab', {name:'Pancreatic splicing QTL (3)'});
  await waitFor(() => expect(screen.getAllByText('View', {exact:true})).toHaveLength(3));
  expect(screen.getByRole('tab',{name:'Pancreatic eQTL (0)'})).toBeTruthy();
});

test('phone QTL results keep View, download and the graph on the same page of records', async () => {
  const matchMedia = window.matchMedia;
  window.matchMedia = query => ({
    matches: query === '(max-width: 699px)', media: query,
    addListener: jest.fn(), removeListener: jest.fn(),
  });
  try {
    window.history.replaceState({}, '', '/intermediate?sourceTerm=snp&relationship=QTL&targetTerm=gene@ENSG00000001626');
    const rows = Array.from({ length: 6 }, (_, index) => ({
      edge_id: String(index + 1).repeat(32), credible_set_id: `set${index}`, snp: `rs${index + 1}`,
      gene: 'ENSG00000001626', gene_name: 'CFTR', source_id: 'PKBDS2105PCON',
      data_source: 'splicing; GTEx', download_url: 'https://api-dev.pankgraph.org/api/conventional/download?set=1',
    }));
    searchEntities.mockResolvedValue({ items: rows, coverage: { complete: true } });
    mount(<IntermediatePage />);
    await screen.findByRole('combobox', { name: 'Result category' });
    await screen.findByText('rs1');
    expect(screen.getAllByRole('button', { name: 'View' })).toHaveLength(5);
    expect(screen.getAllByRole('button', { name: 'download' })).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
    expect(screen.getByText('rs6')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'View' })).toHaveLength(1);
    expect(JSON.parse(screen.getByTestId('intermediate-graph').textContent).credible_sets)
      .toMatchObject([{ snp: 'rs6' }]);
  } finally {
    window.matchMedia = matchMedia;
  }
});

test('unrecognized sources stay visible instead of becoming false zero counts', async () => {
  window.history.replaceState({}, '', '/intermediate?sourceTerm=snp&relationship=QTL&targetTerm=gene@ENSG00000001626');
  searchEntities.mockResolvedValue({items:[1,2].map(n => ({credible_set:`s${n}`,snp:`rs${n}`,data_source:'PanKbase',data_source_url:'https://data.pankbase.org/curated-sets/UNKNOWN/'})),coverage:{complete:true}});
  mount(<IntermediatePage />);
  await screen.findByRole('tab',{name:'https://data.pankbase.org/curated-sets/UNKNOWN (2)'});
});

test('selected record retains exact edge, dataset and full credible-set identity', () => {
  const params=selectedResultParams({sourceTerm:'snp',targetTerm:'gene@ENSG00000001626',relationship:'QTL'}, {snp:'rs2402203',edge_id:'a'.repeat(32),source_id:'PKBDS2105PCON',credible_set_id:'ENSG00000001626__CFTR__event__credibleSet1'});
  expect(templateRequest(params).parameters).toMatchObject({edge_id:'a'.repeat(32),source_id:'PKBDS2105PCON',credible_set_id:'ENSG00000001626__CFTR__event__credibleSet1'});
});
