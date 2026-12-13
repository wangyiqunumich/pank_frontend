import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { PlanConfirmationPage } from './ResultComponent';
import { ResultSection } from './ResultView';

jest.mock('react-markdown', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div> }));
jest.mock('remark-gfm', () => ({ __esModule: true, default: () => {} }));
jest.mock('rehype-raw', () => ({ __esModule: true, default: () => {} }));
jest.mock('./KnowledgeGraph', () => ({ __esModule: true, default: ({ graphData }) => <div data-testid="actual-graph">{graphData.nodes.length} graph nodes</div> }));
jest.mock('react-slick', () => ({ __esModule: true, default: ({ children }) => <div>{children}</div> }));

test('revision input starts empty and sends only the requested change', () => {
  const revise = jest.fn();
  const data = { originalQuestion: 'Which cells express INS?', revisionQuestion: 'Which cells express INS?', revisionKey: 'p1', agentPlan: 'Check expression evidence.', onSendFeedback: revise };
  const { rerender } = render(<PlanConfirmationPage data={data} />);
  const input = screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters');
  expect(input.value).toBe('');
  fireEvent.change(input, { target: { value: 'Use GCG instead, keeping ND' } });
  fireEvent.click(screen.getByRole('button', { name: 'send' }));
  expect(revise).toHaveBeenCalledWith('Use GCG instead, keeping ND');
  expect(input.value).toBe('Use GCG instead, keeping ND');
  rerender(<PlanConfirmationPage data={{ ...data, revisionQuestion: 'Which cells express SST?', revisionKey: 'p2' }} />);
  expect(input.value).toBe('');
});

test('saved plan without preview disables confirmation and keeps revision usable', () => {
  render(<ResultSection planning run={{ status: 'awaiting_confirmation', question: 'INS?', plan_id: 'old', plan: { steps: [] } }} anchorPrefix="test" />);
  expect(screen.getByText(/This saved plan needs an initial evidence check/)).toBeTruthy();
  const proceed = document.getElementById('test-plan-proceed-button');
  expect(proceed.disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'send' }).disabled).toBe(true);
  fireEvent.change(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters'), {target:{value:'Use spleen instead'}});
  expect(screen.getByRole('button', { name: 'send' }).disabled).toBe(false);
});

test('failed checked preview with exhausted candidate budget keeps revision available without a false retry', () => {
  render(<ResultSection planning run={{ status: 'awaiting_confirmation', question: 'INS?', plan_id: 'p', preview: { status: 'failed', confirmation_eligible: false }, plan: { steps: [] } }} anchorPrefix="test" />);
  expect(screen.getByText(/query preview failed/)).toBeTruthy();
  expect(document.getElementById('test-plan-proceed-button').disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'send' }).disabled).toBe(true);
  fireEvent.change(screen.getByPlaceholderText('e.g. Use spleen instead, keeping the same donor filters'), {target:{value:'Use spleen instead'}});
  expect(screen.getByRole('button', { name: 'send' }).disabled).toBe(false);
});

test('plan review uses the actual projected graph and clarified entities disable confirmation', () => {
  const result = { combined_query_result: { nodes: [{ '~id': 'INS' }], edges: [] } };
  render(<ResultSection planning result={result} run={{ status: 'awaiting_confirmation', question: 'INS?', plan_id: 'p', preview: { status: 'not_requested' }, plan: { clarification: 'Resolve the indicated entity.', steps: [] } }} anchorPrefix="test" />);
  expect(screen.getByTestId('actual-graph').textContent).toBe('1 graph nodes');
  expect(screen.getByText(/Resolve the indicated entity/)).toBeTruthy();
  expect(document.getElementById('test-plan-proceed-button').disabled).toBe(true);
});
test('plan review shows node names without evidence commentary and keeps confirmation enabled', () => {
  const plan = {metapath:{nodes:[{label:'Gene',filters:[{property:'id',op:'eq',value:'g'}]}]},
    literature:true, steps:[{semantic_issues:['Unrelated conclusion']}]};
  const result = {combined_query_result:{nodes:[{id:'g',properties:{name:'ADCY3'}}],edges:[]}};
  render(<ResultSection planning result={result} run={{status:'awaiting_confirmation',plan_id:'p',preview:{status:'complete'},plan}} anchorPrefix="test" />);
  expect(screen.getByText(/Look up.*ADCY3/)).toBeTruthy();
  expect(screen.getByText(/Search.*HIRN and GLKB/)).toBeTruthy();
  expect(screen.queryByText(/Literature evidence|Initial evidence check|Unrelated conclusion/)).toBeNull();
  expect(document.getElementById('test-plan-proceed-button').disabled).toBe(false);
});
test('existing answer sections show pending and unavailable literature while retaining graph and valid references', () => {
  const run = { status: 'running', question: 'CFTR?', graph_answer: 'Graph answer remains visible.', plan: { literature: true } };
  const { rerender } = render(<ResultSection run={run} anchorPrefix="test" />);
  expect(screen.getByText('Literature evidence is pending.')).toBeTruthy();
  const perspective = { id: 'm', label: 'Mechanism', answer: 'Available literature context.', references: [{ pmid: '12345678', title: 'Supplied paper title', journal: 'Supplied journal' }] };
  rerender(<ResultSection run={{ ...run, status: 'partial', literature: { status: 'unavailable', perspectives: [perspective] } }} anchorPrefix="test" />);
  expect(screen.getByText('Graph answer remains visible.')).toBeTruthy();
  expect(screen.getByText(/HIRN literature is unavailable/)).toBeTruthy();
  expect(screen.getByText('Available literature context.')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Supplied paper title/ }).getAttribute('href')).toBe('https://pubmed.ncbi.nlm.nih.gov/12345678/');
});
test('saved result literature is visible when the run wrapper has no literature field', () => {
  render(<ResultSection run={{ status: 'completed', question: 'CFTR?', graph_answer: 'Graph answer.' }} result={{ literature: { status: 'complete', perspectives: [{ id: 'm', label: 'Mechanism', answer: 'Saved literature context.' }] } }} anchorPrefix="test" />);
  expect(screen.getByText('Saved literature context.')).toBeTruthy();
  expect(screen.queryByText('Literature evidence is pending.')).toBeNull();
});


test('literature-only answers do not retain the graph-writing placeholder', () => {
  render(<ResultSection run={{status:'completed',plan:{plan_mode:'literature_only',steps:[],literature:true},literature:{sources:{hirn:{status:'complete',answer:'HIRN evidence',references:[]},glkb:{status:'complete',answer:'Broader evidence',references:[]}}}}} anchorPrefix="literature-only" />);
  expect(screen.queryByText('Writing the grounded answer…')).toBeNull();
  expect(screen.getByText('HIRN evidence')).toBeTruthy();
  expect(screen.getByText('Broader evidence')).toBeTruthy();
});
