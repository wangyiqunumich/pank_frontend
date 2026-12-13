export const TEMPLATE_IDS = ['qtl_by_gene', 'qtl_by_variant_gene', 'qtl_by_variant', 'gwas_by_variant', 'coloc_by_gene', 'expression_by_gene'];
const literatureIncluded = (plan) => typeof plan?.literature_intent?.included === 'boolean' ? plan.literature_intent.included : typeof plan?.literature === 'boolean' ? plan.literature : null;

export function groundedLiterature(run, result) {
  const saved = run?.literature ?? result?.literature;
  const plan = run?.plan;
  const evidence = run?.evidence ?? result?.evidence;
  const noNewGraph = ['skills', 'skill_only', 'explanation'].includes(plan?.answer_mode) || (Array.isArray(plan?.steps) && plan.steps.length === 0);
  const steps = Array.isArray(evidence?.steps) ? evidence.steps : evidence?.steps && Object.values(evidence.steps);
  const usable = steps?.some((s) => s.purpose !== 'context' && ['complete', 'partial'].includes(s.status)
    && ((s.nodes?.length || s.edges?.length) || (s.rows || []).some((row) => Object.values(row || {}).some((v) => typeof v === 'number' && Number.isFinite(v) && v !== 0))));
  if (!saved?.sources && plan?.plan_mode !== 'literature_only' && plan?.literature_intent?.reason !== 'explicit_request' && (noNewGraph || (steps && !usable))) return {status:'not_requested', perspectives:[], reason:'no_usable_graph_evidence'};
  return saved;
}

export function literatureNotice(run, literature = run?.literature) {
  if (['no_usable_graph_evidence', 'no_new_graph_requested', 'no_graph_answer', 'graph_answer_failed'].includes(literature?.reason)) return '';
  const included = literatureIncluded(run?.plan);
  const state = literature?.status;
  const hasPerspectives = Boolean(literature?.perspectives?.length);
  const terminal = ['completed', 'complete', 'partial', 'failed', 'cancelled', 'interrupted', 'superseded'].includes(run?.status);
  const preserved = hasPerspectives ? ' Available perspectives and references are preserved.' : '';
  if (['unavailable', 'failed', 'timeout'].includes(state)) return `Literature evidence is unavailable.${preserved}`;
  if (['cancelled', 'interrupted'].includes(state)) return `Literature retrieval was ${state}.${preserved}`;
  if (state === 'not_requested') return included === true ? 'Literature enrichment was included in the plan, but no search is recorded for this run.' : '';
  if (state === 'complete' || state === 'completed') return hasPerspectives ? '' : 'The literature search returned no validated perspectives.';
  if (state === 'partial') return terminal || run?.literature_complete
    ? `Literature evidence is partial.${preserved}`
    : 'Literature evidence is still arriving; available perspectives are shown below.';
  if (['pending', 'queued', 'running', 'searching'].includes(state)) return terminal && !literature?.repair
    ? `Literature retrieval did not finish.${preserved}` : 'Literature evidence is pending.';
  if (included !== true) return '';
  if (terminal) return 'No literature outcome is recorded for this run.';
  if (['planning', 'awaiting_confirmation'].includes(run?.status)) return 'Literature evidence will be retrieved after confirmation.';
  return 'Literature evidence is pending.';
}

export function projectionForRun(run) {
  if (!run?.run_id) return null;
  const terminal = ['completed', 'complete', 'partial', 'failed', 'cancelled', 'interrupted'].includes(run.status);
  if (run.evidence?.graph_version && (run.graph_complete || (terminal && run.preview?.evidence?.graph_revision === undefined) || run.stage === 'searching_literature')) return { run_id: run.run_id, phase: 'final', ...(run.graph_revision !== undefined ? { graph_revision: run.graph_revision } : {}) };
  const pending = run.preview?.pending_step_ids || run.preview?.evidence?.pending_step_ids || [];
  if (run.preview && run.preview.status !== 'not_requested' && run.preview.evidence?.graph_version && !pending.length && ['awaiting_confirmation', 'queued', 'running', 'completed', 'complete', 'partial', 'cancelled', 'interrupted', 'superseded'].includes(run.status)) return { run_id: run.run_id, phase: 'preview', ...(run.preview.evidence.graph_revision !== undefined ? { graph_revision: run.preview.evidence.graph_revision } : {}) };
  return null;
}
export function withLiteratureReferences(tabs = {}, literature, runId = 'main') {
  const references = {};
  const keyFor = (ref) => ref.pmid ? `pmid:${ref.pmid}` : ref.doi ? `doi:${String(ref.doi).toLowerCase()}` : String(ref.id || ref.document_id || ref.href || ref.url || ref.link || '');
  Object.values(tabs.references || {}).forEach((ref) => { const key = keyFor(ref); if (key) references[key] = { ...ref }; });
  const units = literature?.sources ? Object.entries(literature.sources).flatMap(([source, value]) => (value.perspectives?.length ? value.perspectives : [value]).map(unit => ({ ...unit, source }))) : (literature?.perspectives || []).map(unit => ({ ...unit, source: 'hirn' }));
  units.forEach((perspective) => (perspective.references || []).forEach((ref) => {
    const key = keyFor(ref);
    if (!key) return;
    const previous = references[key] || {};
    const merged = { ...previous, ...Object.fromEntries(Object.entries(ref).filter(([, value]) => value !== undefined && value !== null && value !== '')) };
    const url = ref.href || ref.url || ref.link || (ref.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${ref.pmid}/` : ref.doi ? `https://doi.org/${ref.doi}` : '');
    const href = /^https?:\/\//i.test(url) ? url : undefined;
    const perspectiveLabels = [...new Set([...(previous.perspective_labels || []), perspective.label].filter(Boolean))];
    const metadata = [merged.journal, merged.date, merged.year, merged.source, merged.source_type, merged.document_id].filter((value) => (typeof value === 'string' || typeof value === 'number') && String(value).trim()).map(String);
    const subtitle = [...new Set([...metadata, ...(previous.subtitle || '').split(' • '), ...perspectiveLabels].filter(Boolean))].join(' • ');
    references[key] = { ...merged, id: key, href,
      title: ref.title || previous.title || (ref.pmid ? `PubMed ${ref.pmid}` : ref.document_id || ref.id),
      perspective_labels: perspectiveLabels, subtitle,
      sources: [...new Set([...(previous.sources || []), perspective.source].filter(Boolean))],
    };
  }));
  const registry = literature?.references || [];
  registry.forEach(ref => {
    const key = keyFor(ref) || ref.keys?.[0];
    if (key) references[key] = { ...references[key], ...ref, id: key,
      title: references[key]?.title || ref.title || (ref.pmid ? `PubMed ${ref.pmid}` : ref.document_id || ref.id),
      href: references[key]?.href || ref.url || (ref.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${ref.pmid}/` : undefined),
      sources: [...new Set([...(references[key]?.sources || []), ...(ref.sources || [])])], citation_number: ref.number };
  });
  let next = Math.max(0, ...registry.map(ref => ref.number || 0));
  Object.values(references).forEach(ref => {
    if (!ref.citation_number) ref.citation_number = ++next;
    ref.anchorId = `${runId}-reference-${ref.citation_number}`;
  });
  return { ...tabs, references: Object.fromEntries(Object.entries(references).sort((a,b) => a[1].citation_number - b[1].citation_number)) };
}

export function templateRunPath(runId) {
  return typeof runId === 'string' && runId.startsWith('simple-template-')
    ? `/result-new2?${new URLSearchParams({ provider: 'vnext', run_id: runId })}`
    : null;
}

export function selectedResultParams(searchState, item) {
  const { sourceTerm, targetTerm, relationship } = searchState;
  return new URLSearchParams({
    ...Object.fromEntries(['credible_set_id', 'lead_snp', 'data_source', 'edge_id', 'source_id'].filter((key) => item[key] !== undefined && item[key] !== null && item[key] !== '').map((key) => [key, item[key]])),
    sourceTerm: sourceTerm.includes('@') ? sourceTerm : `${sourceTerm}@${item[sourceTerm]}`,
    targetTerm: targetTerm.includes('@') ? targetTerm : `${targetTerm}@${item[targetTerm]}`,
    relationship,
  });
}

const termId = (value = '') => String(value).split('@').slice(1).join('@');
export function templateRequest(input) {
  const get = (key) => input instanceof URLSearchParams ? input.get(key) : input[key];
  if (get('functional_filters')) {
    const parameters = JSON.parse(get('functional_filters'));
    if (!parameters || Array.isArray(parameters) || typeof parameters !== 'object') throw new Error('Invalid functional filters');
    return {template_id:'functional_traces',parameters:Object.fromEntries(Object.entries(parameters).filter(([,v])=>v!==null && v!==undefined).map(([k,v])=>[k,String(v)]))};
  }
  const source = get('sourceTerm') || '';
  const target = get('targetTerm') || '';
  const relationship = get('relationship');
  const geneId = source.startsWith('gene@') ? termId(source) : (target.startsWith('gene@') ? termId(target) : '');
  const variantId = source.startsWith('snp@') ? termId(source) : '';
  const diseaseId = target.startsWith('disease@') ? termId(target) : (source.startsWith('disease@') ? termId(source) : '');
  let templateId;
  if (relationship === 'express_in') templateId = 'expression_by_gene';
  else if (relationship === 'COLOC') templateId = 'coloc_by_gene';
  else if (relationship === 'GWAS') templateId = 'gwas_by_variant';
  else if (relationship === 'QTL') templateId = variantId ? (geneId ? 'qtl_by_variant_gene' : 'qtl_by_variant') : 'qtl_by_gene';
  else throw new Error('This conventional search template is unavailable in this demo.');
  const parameters = {
    ...(geneId ? { gene_id: geneId } : {}), ...(variantId ? { variant_id: variantId } : {}),
    ...(relationship === 'GWAS' && diseaseId ? { disease_id: diseaseId } : {}),
    ...(get('credible_set_id') ? { credible_set_id: get('credible_set_id') } : {}),
    ...(get('lead_snp') ? { lead_variant_id: get('lead_snp') } : {}),
    ...(get('data_source') ? { data_source: get('data_source') } : {}),
    ...(get('edge_id') ? { edge_id: get('edge_id') } : {}),
    ...(get('source_id') ? { source_id: get('source_id') } : {}),
  };
  return { template_id: templateId, parameters };
}

export function applyRunEvent(state, event) {
  const sequence = Number(event.seq ?? event.sequence);
  if ((event.run_id && event.run_id !== state.run_id) || !Number.isFinite(sequence) || sequence <= Number(state.event_sequence || 0)) return state;
  const payload = event.payload || {};
  const next = { ...state, event_sequence: sequence, elapsed_ms: event.elapsed_ms, stage: event.stage || state.stage, queue_elapsed_ms: event.queue_elapsed_ms ?? state.queue_elapsed_ms, status: event.status || state.status };
  if (event.type === 'plan_validated') Object.assign(next, { plan: payload.plan, plan_id: payload.plan_id });
  if (event.type === 'plan_ready') Object.assign(next, { plan: payload.plan, plan_id: payload.plan_id, preview: payload.preview, graph_revision: payload.graph_revision ?? state.graph_revision, kg_release: payload.kg_release ?? state.kg_release, status: 'awaiting_confirmation' });
  if (event.type === 'preview_step') next.preview = payload.preview;
  if (event.type === 'graph_step' && Number(payload.graph_revision || 0) >= Number(state.graph_revision || 0)) Object.assign(next, payload);
  if (event.type === 'followup_ready') { next.followup_ready = payload.followup_ready === true; if (payload.references) next.literature = { ...next.literature, references: payload.references }; }
  if (event.type === 'literature_sources') next.literature = payload;
  if (event.type === 'graph_answer') {
    next.graph_answer = payload.delta ? (state.graph_answer || '') + (payload.text || '') : (payload.answer ?? payload.text ?? state.graph_answer);
    if (!payload.delta) { next.evidence = payload.evidence; next.graph_complete = true; }
  }
  if (event.type === 'literature_perspective') {
    const perspectives = [...(state.literature?.perspectives || [])];
    const index = perspectives.findIndex((p) => p.id === payload.id);
    if (index < 0) perspectives.push(payload); else perspectives[index] = payload;
    next.literature = { ...state.literature, status: 'partial', perspectives };
  }
  if (event.type === 'literature_progress') next.literature = { ...state.literature, status: state.literature?.perspectives?.length ? 'partial' : 'running' };
  if (event.type === 'literature_complete') { next.literature = payload; next.literature_complete = true; }
  if (event.type === 'terminal') Object.assign(next, { status: payload.status || event.status, errors: payload.errors || state.errors, error: payload.error || payload.errors?.[0] || state.error, replacement_run_id: payload.replacement_run_id });
  return next;
}

export function normalizeRun(run) {
  return run ? { ...run, error: run.error || run.errors?.[0] } : run;
}

// Presentation only: keep the executable plan untouched and omit its query dump.
function planDisplayText(value, limit = 180) {
  const text = String(value || '')
    .split(/(?:Graph to retrieve|Cypher query|Query details)\s*:/i)[0]
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\b([A-Z]{2,})_(\d+)\b/g, '$1:$2')
    .replace(/\b[A-Za-z]+(?:_[A-Za-z]+)+\b/g, token => token.replace(/_/g, ' ').toLowerCase())
    .replace(/_/g, ' ')
    .replace(/[`*]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).replace(/\s+\S*$/, '').trim()}…`;
}

// Only the planned nodes determine scope. Preview records supply names by
// exact ID, never extra targets or conclusions from the retrieved subgraph.
function plannedQuery(plan, graph) {
  const nodes = plan.metapath?.nodes;
  if (!Array.isArray(nodes) || !nodes.length || plan.answer_mode === 'explanation') return '';
  const names = new Map();
  for (const node of graph?.nodes || []) {
    const props = node['~properties'] || node.properties || {};
    const name = props.HGNC_symbol || props.gene_symbol || props.symbol || props.name || node.name;
    if (typeof name === 'string' && name.trim()) names.set(node['~id'] || node.id, name.trim());
  }
  const groups = new Map();
  for (const node of nodes) {
    const raw = planDisplayText(node.label);
    if (!raw) continue;
    const label = /^variants?$/i.test(raw) ? 'Variant' : raw[0].toUpperCase() + raw.slice(1);
    if (!groups.has(label)) groups.set(label, new Set());
    const values = groups.get(label);
    for (const filter of node.filters || []) {
      if (!['eq', 'in'].includes(filter.op) ||
          !/^(id|name|symbol|HGNC_symbol|gene_symbol|Ensembl_ID|rsid|label)$/i.test(filter.property)) continue;
      for (const value of [].concat(filter.value)) {
        if (!['string', 'number'].includes(typeof value) || !String(value).trim()) continue;
        const name = names.get(String(value)) || String(value);
        values.add(name.replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|]/g, '\\$&'));
      }
    }
  }
  const join = values => new Intl.ListFormat('en', { type: 'conjunction' }).format(values);
  const named = [...new Set(Array.from(groups.values()).flatMap(values => [...values]))];
  const targets = named.slice(0, 6).map(name => '**' + name + '**');
  if (named.length > 6) targets.push((named.length - 6) + ' more');
  if (!targets.length) {
    const types = [...groups.keys()].map(label => label.toLowerCase());
    return types.length ? 'Search PanKgraph for ' + join(types) + ' records.' : '';
  }

  const lookup = 'Look up ' + join(targets) + ' in PanKgraph';
  const edges = new Set((plan.metapath.edges || []).map(edge => String(edge.type).toUpperCase()));
  const detection = edges.has('GENE_DETECTED_IN');
  const enrichment = edges.has('GENE_ENRICHED_IN');
  const question = plan.interpreted_question || plan.original_question || '';
  const cellQuery = /\bcell types?\b/i.test(question) && /\bpancrea(?:s|tic)\b/i.test(question);
  if (cellQuery && groups.get('Gene')?.size === 1 && named.length === 1 &&
      edges.size === Number(detection) + Number(enrichment) && edges.size) {
    const action = detection ? 'which pancreatic cell types express it' : 'where its expression is enriched in the pancreas';
    return lookup + ' to see ' + action + (detection && enrichment ? ' and where its expression is enriched' : '') + '.';
  }
  const checks = [];
  if (edges.has('SIGNAL_COLOC_WITH')) checks.push('whether the GWAS and molecular QTL signals colocalize');
  if (edges.has('PART_OF_GWAS_SIGNAL') || edges.has('PART_OF_QTL_SIGNAL')) {
    const signals = [edges.has('PART_OF_GWAS_SIGNAL') && 'GWAS', edges.has('PART_OF_QTL_SIGNAL') && 'QTL'].filter(Boolean);
    checks.push('which variants belong to the ' + join(signals) + ' signals');
  }
  if (detection) checks.push('where expression was detected');
  if (enrichment) checks.push('where expression was enriched');
  if (edges.has('T1D_DEG_IN')) checks.push('how expression differs by diabetes status');
  if (edges.has('EFFECTOR_GENE_OF')) checks.push('which genes are linked to the trait as potential effector genes');
  return lookup + (checks.length ? ' to check ' + join(checks) : '') + '.';
}

export function planMarkdown(run, graph) {
  const plan = run?.plan || {};
  const notice = run?.rerun_advisory || plan.clarification ||
    (!run?.preview && run?.status === 'awaiting_confirmation' ? 'This saved plan needs an initial evidence check. Revise the plan to continue.'
      : run?.preview?.status === 'failed' ? 'The query preview failed. Revise the plan to continue.' : '');
  const query = plannedQuery(plan, graph);
  const literature = literatureIncluded(plan) === true
    ? '- Search **HIRN and GLKB** for related studies and link to relevant papers.' : '';
  const targets = query ? ['- ' + query, literature].filter(Boolean).join('\n') : '';
  if (targets) return [targets, planDisplayText(notice, 320)].filter(Boolean).join('\n\n');
  const checks = plan.steps || [];
  const displaySteps = plan.display_groups?.length && checks.length > 2
    ? plan.display_groups.map(group => ({
        title: group.title,
        question: group.title,
        semantic_summary: group.step_ids.map(id => { const check = checks.find(s => s.id === id); return check?.title || check?.question || ''; }).filter(Boolean).join('; '),
        resolved_entities: group.step_ids.flatMap(id => checks.find(s => s.id === id)?.resolved_entities || []),
      })) : checks;
  const text = displaySteps.map((step, index) => {
    const entities = (step.resolved_entities || []).map((entity) => {
      if (entity.state === 'resolved') {
        const matched = planDisplayText(entity.name || entity.id);
        return ['spelling_correction','verified_alias','dataset_proxy'].includes(entity.match_kind)
          ? `${planDisplayText(entity.original_term || entity.original_requested?.value || entity.requested?.value)} → ${matched} (${entity.match_kind.replace(/_/g, ' ')})` : matched;
      }
      return `${entity.requested?.value || 'Entity'}: ${{needs_clarification:'please choose a match',ambiguous:'more than one possible match',not_found:'no verified match'}[entity.state] || entity.state}${entity.candidates?.length ? `; candidates: ${entity.candidates.map((c) => `${c.name} (${c.id})`).join(', ')}` : ''}`;
    });
    const title = planDisplayText(step.title || step.question || 'Check available evidence');
    // The title carries the scope. Long rationales and raw graph specifications
    // stay in the saved plan, rather than competing with the confirmation UI.
    const summary = String(step.semantic_summary || '').split(/Graph to retrieve\s*:/i)[0].trim();
    const scope = summary.length <= 160 && !/\b(?:[A-Za-z]+_[A-Za-z_]+|ENSG\d+|(?:CL|UBERON)[_:]\d+)\b/.test(summary)
      ? planDisplayText(summary, 160) : '';
    const corrections = entities.filter((_, i) => {
      const entity = step.resolved_entities[i];
      return entity.state !== 'resolved' || ['spelling_correction','verified_alias','dataset_proxy'].includes(entity.match_kind);
    }).map(entity => planDisplayText(entity));
    const details = [...(scope ? [scope] : []), ...corrections];
    return `${index + 1}. **${title}**${step.purpose === 'context' ? ' — Related context' : ''}${details.length ? `\n\n   ${details.join(' ')}` : ''}`;
  }).join('\n\n');
  const fallback = plan.plan_mode === 'literature_only' ? 'Search the literature.' : '';
  return [text || (!literature && fallback), literature, planDisplayText(notice, 320)].filter(Boolean).join('\n\n');
}

const STAGES = { queued: 'Waiting for capacity', planning: 'Preparing the query', preparing_preview: 'Checking available data', resolving_entities: 'Matching biological entities', generating_cypher: 'Preparing the graph query', validating: 'Checking the graph query', enriching_graph: 'Retrieving linked graph context', querying_graph: 'Checking graph evidence', preparing_execution: 'Preparing the investigation', reusing_preview: 'Using the checked graph evidence', writing_answer: 'Writing the grounded answer', searching_literature: 'Searching literature', awaiting_confirmation: 'Ready for your review', waiting_for_model_service: 'Waiting for the model service', recovering_model_response: 'Retrying the model response' };
export function stageLabel(stage) { return STAGES[stage] || 'Preparing the investigation'; }
const STAGE_DETAILS = {
  planning: 'Working through your question and the available evidence.',
  preparing_preview: 'Checking which data and relationships are available.',
  resolving_entities: 'Matching names and identifiers to graph entities.',
  generating_cypher: 'Building a query for your question.',
  validating: 'Checking the query before retrieving evidence.',
  querying_graph: 'Retrieving records for the current query.',
  enriching_graph: 'Retrieving linked context for the selected evidence.',
  waiting_for_model_service: 'Waiting for the model service to become available.',
  recovering_model_response: 'Retrying the response with the saved context.',
};
const WAITING_TIPS = [
  'Review the plan before continuing.',
  'Specific genes or cell types focus your question.',
  'Explore source records in the evidence view.',
];
export function liveProgress(run, connection) {
  const stage = run?.stage || (run?.status === 'queued' ? 'queued' : '');
  const received = Boolean(run?.run_id);
  const queued = stage === 'queued';
  const disconnected = ['reconnecting', 'exhausted'].includes(connection);
  const terminal = ['completed', 'complete', 'partial', 'failed', 'cancelled', 'interrupted', 'superseded'].includes(run?.status);
  const graphAvailable = Boolean(run?.preview?.evidence?.graph_version || run?.evidence?.graph_version);
  const reviewReady = run?.status === 'awaiting_confirmation' && Boolean(run?.plan);
  const checkingGraph = ['querying_graph', 'enriching_graph', 'reusing_preview'].includes(stage);
  const current = !received || queued ? 0 : reviewReady || graphAvailable ? 3 : checkingGraph ? 2 : 1;
  const detail = STAGE_DETAILS[stage] || 'Preparing the next step of your investigation.';
  const entries = [
    { title: queued ? 'Request Queued' : 'Question Received', steps: [received ? (queued ? 'Waiting for an available slot.' : 'Your question is saved for this investigation.') : 'Sending your question...'] },
    { title: 'Preparing the Query', steps: [detail] },
    { title: 'Checking Graph Evidence', steps: [graphAvailable ? 'Graph evidence is available for review.' : checkingGraph ? detail : 'Evidence will appear when a graph query returns.'] },
    { title: 'Reviewing the Plan', steps: [reviewReady ? 'Your plan is ready to review.' : 'Preparing the proposed query and evidence for your review.'] },
  ];
  // Tool use and model reasoning can alternate. A later stage alone is not
  // evidence that earlier work succeeded; only returned artifacts earn ticks.
  const completed = [received && !queued, reviewReady, graphAvailable, reviewReady];
  return {
    title: 'Answering your question...',
    shortTitle: disconnected ? 'Reconnecting for updates' : terminal ? 'Investigation stopped' : stageLabel(stage),
    entries,
    entryStates: entries.map((_, index) => ({ step: completed[index] ? 1 : index === current && !disconnected && !terminal ? 0 : -1, isFinished: completed[index] })),
    indeterminate: false, useFakeTimer: false,
    estimatedProgress: {
      runKey: run?.run_id || 'submitting',
      phase: graphAvailable || reviewReady ? 4 : checkingGraph ? 3 : ['resolving_entities', 'preparing_preview', 'generating_cypher', 'validating'].includes(stage) ? 2 : received ? 1 : 0,
      paused: !received || disconnected || terminal || queued || ['waiting_for_model_service', 'recovering_model_response'].includes(stage),
    },
    tip: disconnected ? 'Reconnecting to your saved investigation.' : terminal ? 'Your available results are preserved.' : queued ? 'Your question will start when capacity is available.' : 'Updates appear as your investigation progresses.',
    waitingTips: disconnected || terminal || queued ? [] : WAITING_TIPS,
    timerKey: run?.run_id || 'submitting',
    cancel: 'Cancel and ask a new question',
  };
}

export const canFollowUp = run => Boolean(run?.followup_ready || ['completed', 'complete', 'partial', 'failed', 'cancelled', 'interrupted'].includes(run?.status));
