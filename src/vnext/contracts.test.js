import { groundedLiterature } from './contracts';
import { applyRunEvent, literatureNotice, liveProgress, planMarkdown, projectionForRun, selectedResultParams, stageLabel, templateRequest, withLiteratureReferences } from './contracts';
import { graphElements, routeStyle } from './graphBindings';

test('projection requests pin graph revisions and cancelled runs retain checked previews', () => {
  const preview = { status: 'complete', evidence: { graph_version: 'v1', graph_revision: 2 } };
  expect(projectionForRun({ run_id: 'r1', status: 'cancelled', preview })).toEqual({ run_id: 'r1', phase: 'preview', graph_revision: 2 });
  expect(projectionForRun({ run_id: 'r1', status: 'running', graph_complete: true, evidence: { graph_version: 'v1' }, graph_revision: 3, preview })).toEqual({ run_id: 'r1', phase: 'final', graph_revision: 3 });
});

test('events from another run or an older graph revision cannot replace current evidence', () => {
  const run = { run_id: 'r1', event_sequence: 8, graph_revision: 3, evidence: { graph_version: 'current' } };
  expect(applyRunEvent(run, { run_id: 'other', seq: 100, type: 'graph_step', payload: { graph_revision: 4 } })).toBe(run);
  const next = applyRunEvent(run, { run_id: 'r1', seq: 9, type: 'graph_step', payload: { graph_revision: 2, evidence: { graph_version: 'old' } } });
  expect(next.graph_revision).toBe(3); expect(next.evidence).toEqual(run.evidence);
});

test.each([
  ['snp', 'gene@ENSG1', 'QTL', 'qtl_by_gene'],
  ['snp@rs1', 'gene@ENSG1', 'QTL', 'qtl_by_variant_gene'],
  ['snp@rs1', 'gene', 'QTL', 'qtl_by_variant'],
  ['snp@rs1', 'disease', 'GWAS', 'gwas_by_variant'],
  ['gene@ENSG1', 'disease', 'COLOC', 'coloc_by_gene'],
  ['gene@ENSG1', 'cell_type', 'express_in', 'expression_by_gene'],
])('maps conventional triplet %s/%s/%s to approved template', (sourceTerm, targetTerm, relationship, expected) => {
  const result = templateRequest({ sourceTerm, targetTerm, relationship });
  expect(result.template_id).toBe(expected);
  expect(result).not.toHaveProperty('query');
});
test('selected credible set and lead variant survive result navigation', () => {
  expect(templateRequest(new URLSearchParams('sourceTerm=snp@rs1&targetTerm=gene@ENSG1&relationship=QTL&credible_set_id=c1&lead_snp=rs2&data_source=GTEx')).parameters).toEqual({ gene_id: 'ENSG1', variant_id: 'rs1', credible_set_id: 'c1', lead_variant_id: 'rs2', data_source: 'GTEx' });
});
test.each(['snp', 'snp@rs10'])('selected credible set survives intermediate navigation from %s search', (sourceTerm) => {
  const params = selectedResultParams({ sourceTerm, targetTerm: 'gene@ENSG1', relationship: 'QTL' }, { snp: 'rs10', gene: 'ENSG1', credible_set_id: 'ENSG1__GCLC__credibleSet1', lead_snp: 'rs11', data_source: 'GTEx; SusieR' });
  expect(templateRequest(params)).toEqual({ template_id: 'qtl_by_variant_gene', parameters: { variant_id: 'rs10', gene_id: 'ENSG1', credible_set_id: 'ENSG1__GCLC__credibleSet1', lead_variant_id: 'rs11', data_source: 'GTEx; SusieR' } });
});
test('unknown selected filters are omitted rather than serialized as undefined', () => {
  const params = selectedResultParams({ sourceTerm: 'snp', targetTerm: 'gene@ENSG1', relationship: 'QTL' }, { snp: 'rs1' });
  expect(params.has('credible_set_id')).toBe(false);
  expect(params.has('lead_snp')).toBe(false);
  expect(params.has('data_source')).toBe(false);
});
test('actual sequence envelope preserves delta then final replacement', () => {
  const initial = { event_sequence: 2, graph_answer: 'A' };
  const duplicate = applyRunEvent(initial, { sequence: 2, type: 'graph_answer', payload: { text: 'bad', delta: true } });
  expect(duplicate).toBe(initial);
  const streamed = applyRunEvent(initial, { sequence: 3, type: 'graph_answer', payload: { text: 'B', delta: true } });
  expect(streamed.graph_answer).toBe('AB');
  const final = applyRunEvent(streamed, { sequence: 4, type: 'graph_answer', payload: { answer: 'AB [G1]', evidence: { completeness: 'partial' }, delta: false } });
  expect(final.graph_answer).toBe('AB [G1]');
  expect(final.evidence.completeness).toBe('partial');
});
test('failed preview remains reviewable; legacy/clarification plans explain revision', () => {
  expect(planMarkdown({ status: 'awaiting_confirmation', plan: { steps: [] } })).toContain('Revise the plan');
  expect(planMarkdown({ preview: { status: 'failed' }, plan: { steps: [] } })).toContain('failed');
  expect(planMarkdown({ preview: { status: 'not_requested' }, plan: { clarification: 'Resolve this entity', steps: [] } })).toContain('Resolve this entity');
  expect(stageLabel('preparing_execution')).toBe('Preparing the investigation');
});
test('plan lists only requested node identities and never alters the executable plan', () => {
  const gene = {label:'Gene',filters:[{property:'id',op:'eq',value:'ENSG00000138031'}]};
  const run = {preview:{status:'complete'},plan:{literature:true,metapath:{nodes:[
    gene,{label:'variants',filters:[{property:'id',op:'in',value:['rs13393590']}]},gene,
    {label:'disease',filters:[{property:'id',op:'eq',value:'MONDO_0005147'}]},
  ]},steps:[{title:'Retrieve nodes',semantic_issues:['Colocalization is not proof of causality.']}]}};
  const graph={nodes:[
    {'~id':'ENSG00000138031','~properties':{name:'ADCY3'}},
    {id:'MONDO_0005147',properties:{name:'type 1 diabetes mellitus'}},
    {id:'other',properties:{name:'unrelated'}},
  ]};
  const before=JSON.stringify(run);
  expect(planMarkdown(run,graph)).toBe('- Look up **ADCY3**, **rs13393590**, and **type 1 diabetes mellitus** in PanKgraph.\n- Search **HIRN and GLKB** for related studies and link to relevant papers.');
  expect(planMarkdown(run)).toContain('ENSG00000138031');
  expect(JSON.stringify(run)).toBe(before);
});
test('expression plans explain the planned lookup and honor the effective literature preference', () => {
  const plan = {
    interpreted_question:'Which pancreatic cell types express CFTR?',
    literature:true, literature_intent:{included:false},
    metapath:{nodes:[{label:'Gene',filters:[{property:'id',op:'eq',value:'g'}]}, {label:'anatomical_structure'}],
      edges:[{type:'GENE_DETECTED_IN'}, {type:'GENE_ENRICHED_IN'}]},
  };
  const graph = {nodes:[{id:'g',properties:{name:'CFTR'}}]};
  expect(planMarkdown({plan},graph)).toBe('- Look up **CFTR** in PanKgraph to see which pancreatic cell types express it and where its expression is enriched.');
  plan.literature_intent.included=true;
  expect(planMarkdown({plan},graph)).toContain('Search **HIRN and GLKB**');
  plan.metapath.edges.pop();
  expect(planMarkdown({plan},graph)).not.toMatch(/enriched|Anatomical structure/);
});
test('unbound node types stay generic and result filters are not identities', () => {
  expect(planMarkdown({plan:{metapath:{nodes:[{label:'cell_type',filters:[{property:'count',op:'gt',value:3}]}]}}})).toBe('- Search PanKgraph for cell type records.');
});
test('literature progress distinguishes pending, partial, missing and unavailable outcomes', () => {
  const run = { status: 'running', plan: { literature: true } };
  expect(literatureNotice(run)).toBe('Literature evidence is pending.');
  expect(literatureNotice({ ...run, status: 'completed' })).toBe('No literature outcome is recorded for this run.');
  expect(literatureNotice(run, { status: 'not_requested' })).toContain('no search is recorded');
  expect(literatureNotice({ ...run, plan: { literature: false } }, { status: 'not_requested' })).toBe('');
  const partial = { status: 'partial', perspectives: [{ id: 'mechanism' }] };
  expect(literatureNotice(run, partial)).toContain('still arriving');
  expect(literatureNotice({ ...run, literature_complete: true }, partial)).toContain('Literature evidence is partial.');
  expect(literatureNotice(run, { ...partial, status: 'unavailable' })).toContain('Available perspectives and references are preserved.');
  expect(literatureNotice(run, { status: 'complete', perspectives: [] })).toBe('The literature search returned no validated perspectives.');
  expect(literatureNotice({ status: 'completed', plan: { literature: false } }, { status: 'running', repair: { requested_by: 'user' } })).toBe('Literature evidence is pending.');
});
test('literature events retain progressive perspectives and mark the final outcome', () => {
  const start = { event_sequence: 1, status: 'running', plan: { literature: true } };
  const progress = applyRunEvent(start, { sequence: 2, type: 'literature_progress', payload: { status: 'running' } });
  expect(progress.literature.status).toBe('running');
  const perspective = { id: 'm', label: 'Mechanism', answer: 'Grounded context', references: [{ pmid: '12345678' }] };
  const partial = applyRunEvent(progress, { sequence: 3, type: 'literature_perspective', payload: perspective });
  const continued = applyRunEvent(partial, { sequence: 4, type: 'literature_progress', payload: { status: 'running' } });
  expect(continued.literature.perspectives).toEqual([perspective]);
  const final = applyRunEvent(continued, { sequence: 5, type: 'literature_complete', payload: { status: 'partial', perspectives: [perspective] } });
  expect(final.literature_complete).toBe(true);
  expect(literatureNotice(final)).toContain('Literature evidence is partial.');
});
test('graph binding preserves endpoints, IDs and real disease labels despite property collisions', () => {
  const input = { nodes: [{ '~id': 'a', '~labels': ['gene'], '~properties': { name: 'INS', id: 'wrong' }, display_type: 'coding_elements' }, { '~id': 'b', '~labels': ['disease'], '~properties': { name: 'Type 2 diabetes' } }], edges: [{ '~id': 'e1', '~start': 'a', '~end': 'b', '~type': 'ASSOCIATED_WITH', '~properties': { source: 'paper', target: 'paper2', id: 'bad' }, display_type: 'associated_with' }] };
  const before = JSON.stringify(input);
  const bound = graphElements(input, { a: { x: 1, y: 2 }, b: { x: 30, y: 40 } });
  expect(bound.nodes[0].data.id).toBe('a');
  expect(bound.nodes[1].data.label).toBe('Type 2 diabetes');
  expect(bound.edges[0].data).toMatchObject({ id: 'e1', source: 'a', target: 'b', raw_type: 'ASSOCIATED_WITH' });
  expect(JSON.stringify(input)).toBe(before);
});
test('provided routes retain finite geometry without suppressing evidence labels', () => {
  const style = routeStyle({ route_type: 'bezier', source_port: [5, 0], target_port: [95, 0], control_points: [[30, 20], [70, 20]], label_visible: false }, { x: 0, y: 0 }, { x: 100, y: 0 });
  expect(style).toMatchObject({ 'curve-style': 'unbundled-bezier', 'control-point-weights': [0.3, 0.7], 'control-point-distances': [20, 20] });
  expect(style).not.toHaveProperty('text-opacity', 0);
});
test('immutable presentation is not created from incomplete preflight or the first execution step', () => {
  const run = { run_id: 'r', status: 'planning', preview: { status: 'partial', pending_step_ids: ['step2'] }, evidence: null };
  expect(projectionForRun(run)).toBe(null);
  const ready = { ...run, status: 'awaiting_confirmation', preview: { status: 'complete', evidence: {graph_version:'test'} } };
  expect(projectionForRun(ready)).toEqual({ run_id: 'r', phase: 'preview' });
  const executing = { ...ready, status: 'running', stage: 'querying_graph', evidence: { graph_version:'test', steps: [{ id: 'step1' }] } };
  expect(projectionForRun(executing)).toEqual({ run_id: 'r', phase: 'preview' });
  expect(projectionForRun({ ...executing, graph_complete: true })).toEqual({ run_id: 'r', phase: 'final' });
  expect(projectionForRun({ ...executing, status: 'completed' })).toEqual({ run_id: 'r', phase: 'final' });
});
test('live progress preserves four real-event rows alongside a separate presentation estimate', () => {
  const progress = liveProgress({ run_id: 'r', stage: 'querying_graph', elapsed_ms: 12000 }, 'connected');
  expect(progress.entries).toHaveLength(4);
  expect(progress.entryStates[2]).toEqual({ step: 0, isFinished: false });
  expect(progress.entryStates[3]).toEqual({ step: -1, isFinished: false });
  expect(progress.tip).not.toMatch(/seconds|elapsed|time/i);
  expect(progress.indeterminate).toBe(false);
  expect(progress.estimatedProgress).toMatchObject({runKey:'r',phase:3,paused:false});
  expect(progress).not.toHaveProperty('progress');
});
test('progressive literature references join the existing tab without an external lookup', () => {
  const tabs = { references: { graph: { id: 'graph', pmid: '12345678', title: 'PubMed 12345678' } } };
  const merged = withLiteratureReferences(tabs, { perspectives: [{ label: 'Mechanism', references: [{ pmid: '12345678', title: 'An observed paper title', document_id: 'doc1', source_type: 'paper' }, { id: 'unsafe', url: 'javascript:alert(1)', title: 'No active link' }] }] });
  expect(Object.keys(merged.references)).toHaveLength(2);
  expect(merged.references['pmid:12345678']).toMatchObject({ title: 'An observed paper title', href: 'https://pubmed.ncbi.nlm.nih.gov/12345678/', document_id: 'doc1' });
  expect(merged.references.unsafe.href).toBeUndefined();
  expect(tabs.references.graph.title).toBe('PubMed 12345678');
});
test('shared PMID retains both perspectives and actual journal/date/source metadata', () => {
  const literature = { perspectives: [
    { label: 'Mechanism', references: [{ pmid: '12345678', title: 'Reported preprint title', journal: 'bioRxiv', date: '2025-04-02', source: 'tdm', source_type: 'preprint', document_id: 'doc1' }] },
    { label: 'Alternative explanation', references: [{ pmid: '12345678', title: 'Reported preprint title', journal: 'bioRxiv', source: 'pmc_oa' }] },
  ] };
  const before = JSON.stringify(literature);
  const result = withLiteratureReferences({}, literature);
  const ref = result.references['pmid:12345678'];
  expect(Object.keys(result.references)).toHaveLength(1);
  expect(ref).toMatchObject({ source_type: 'preprint', document_id: 'doc1', date: '2025-04-02', perspective_labels: ['Mechanism', 'Alternative explanation'] });
  ['bioRxiv', '2025-04-02', 'tdm', 'pmc_oa', 'preprint', 'doc1', 'Mechanism', 'Alternative explanation'].forEach((value) => expect(ref.subtitle).toContain(value));
  expect(ref.subtitle.match(/bioRxiv/g)).toHaveLength(1);
  expect(withLiteratureReferences(result, literature).references['pmid:12345678'].subtitle.split(' • ').filter((value) => value === 'Mechanism')).toHaveLength(1);
  expect(JSON.stringify(literature)).toBe(before);
});

test('validated plan is visible without advancing confirmation and replay is idempotent', () => {
  const event = {sequence: 3, type: 'plan_validated', payload: {plan_id: 'p1', plan: {review_ready: true, steps: [{id: 's1', question: 'INS expression'}]}}};
  const run = applyRunEvent({status: 'planning', event_sequence: 2}, event);
  expect(run.plan.review_ready).toBe(true);
  expect(run.status).toBe('planning');
  expect(projectionForRun(run)).toBeFalsy();
  expect(applyRunEvent(run, event)).toBe(run);
});

test('terminology interpretation and historical advisory use existing plan text', () => {
  const text = planMarkdown({status:'awaiting_confirmation',rerun_advisory:'Rerun this saved donor result.',plan:{steps:[{id:'s1',question:'HPAP donors',semantic_summary:'RNA includes documented multiome components.'}]}});
  expect(text).toContain('RNA includes documented multiome components.');
  expect(text).toContain('Rerun this saved donor result.');
});

test('groups multiple checks without dropping their readable scope', () => {
  const run = {plan:{steps:[
    {id:'a',title:'Check detection'}, {id:'b',title:'Check enrichment'}, {id:'c',title:'Check genetic support'}
  ],display_groups:[{id:'cells',title:'Cell context',step_ids:['a','b']},{id:'genetics',title:'Genetic evidence',step_ids:['c']}]}};
  const text = planMarkdown(run);
  expect(text).toContain('Cell context');
  expect(text).toContain('Check detection');
  expect(text).toContain('Check enrichment');
  expect(text).toContain('Genetic evidence');
});

test('old empty-result literature is hidden without deleting saved evidence', () => {
 const run={plan:{steps:[{id:'s1'}],literature:true},evidence:{steps:[{status:'empty',nodes:[],edges:[],rows:[]}]},literature:{status:'complete',perspectives:[{answer:'Unrelated'}]}};
 const visible=groundedLiterature(run);
 expect(visible.perspectives).toEqual([]);expect(literatureNotice(run,visible)).toBe('');
 expect(run.literature.perspectives).toHaveLength(1);
 expect(groundedLiterature({...run,plan:{steps:[],answer_mode:'skills'}}).perspectives).toEqual([]);
});

test('plan explains corrected anatomy and offers ambiguous candidates without false resolution', () => {
  const text=planMarkdown({plan:{steps:[{id:'s',question:'Find cells',resolved_entities:[
    {state:'resolved',original_term:'ductla cells',name:'ductal cell',id:'CL_0002079',match_kind:'spelling_correction'},
    {state:'ambiguous',requested:{value:'blood'},candidates:[{name:'blood tissue',id:'t'},{name:'blood cells',id:'c'}]}
  ]}]}});
  expect(text).toContain('ductla cells → ductal cell (spelling correction)');
  expect(text).toContain('more than one possible match');
  expect(text).toContain('blood tissue (t)');
});

test('functional selection bypasses planning while retaining cohort filters', () => {
  const filters={disease:'T1D',age_min:18,age_max:60,trace_type:'ins_ieq'};
  expect(templateRequest(new URLSearchParams({functional_filters:JSON.stringify(filters)})))
    .toEqual({template_id:'functional_traces',parameters:{...filters,age_min:'18',age_max:'60'}});
});

test('GWAS signal selection keeps distinct disease identities through result creation', () => {
  const state = { sourceTerm:'snp@rs1', targetTerm:'disease', relationship:'GWAS' };
  const records = [
    { disease:'MONDO:0005147', disease_name:'Type 1 diabetes' },
    { disease:'MONDO:0005148', disease_name:'Type 2 diabetes' },
  ];
  const requests = records.map(record => templateRequest(selectedResultParams(state, {
    ...record, snp:'rs1', lead_snp:'rs2', credible_set_id:'set1', data_source:'GWAS source',
  })));
  expect(requests.map(request => request.parameters.disease_id)).toEqual(['MONDO:0005147','MONDO:0005148']);
  for (const request of requests) expect(request).toMatchObject({template_id:'gwas_by_variant',parameters:{variant_id:'rs1',lead_variant_id:'rs2',credible_set_id:'set1',data_source:'GWAS source'}});
  expect(templateRequest(new URLSearchParams('sourceTerm=snp@rs1&relationship=GWAS&targetTerm=disease')).parameters).not.toHaveProperty('disease_id');
});


test('plan presentation is short and readable without mutating execution data', () => {
  const run = {preview:{status:'not_requested'},plan:{steps:[{
    id:'q1_g', title:'Check GENE_DETECTED_IN and GENE_ENRICHED_IN for CFTR',
    rationale:'Long explanation '.repeat(100) + 'Graph to retrieve: q1_g Gene',
    semantic_summary:'Use pancreatic ductal cells. Graph to retrieve: q1_t anatomical_structure',
    resolved_entities:[{state:'resolved',name:'CFTR',id:'ENSG00000001626'}],
  }]}};
  const before = JSON.stringify(run);
  const text = planMarkdown(run);
  expect(text).toContain('Check gene detected in and gene enriched in for CFTR');
  expect(text).toContain('Use pancreatic ductal cells.');
  expect(text).not.toMatch(/_|Graph to retrieve|Long explanation|ENSG00000001626/);
  expect(text.length).toBeLessThan(500);
  expect(JSON.stringify(run)).toBe(before);
});
