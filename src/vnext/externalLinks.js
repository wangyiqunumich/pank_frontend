import viewerTypeTitles from '../schema/graph_viewer_type_titles.json';
import panelPolicy from '../schema/graph_viewer_panel_schema.json';
import { publicIdHref } from './evidence/PublicId';
import { documentationGroups } from './evidence/PipelineLinks';
// Normalize new source groups and recover legacy labels only from exact saved URLs.
const list = value => Array.isArray(value) ? value : [];
const props = item => item?.properties || item?.['~properties'] || {};
const entity = node => ({ id: String(node?.id || node?.['~id'] || ''), name: String(props(node).name || node?.id || node?.['~id'] || ''), types: list(node?.labels || node?.['~labels']) });
const compare = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
const safe = url => { try { const parsed = new URL(url); return ['http:', 'https:'].includes(parsed.protocol) && Boolean(parsed.hostname) && !parsed.username && !parsed.password; } catch { return false; } };
function source(label, url) {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  const domains = [['kegg.jp', 'KEGG'], ['genome.jp', 'KEGG'], ['ensembl.org', 'Ensembl'], ['hpap.pmacs.upenn.edu', 'HPAP data portal']];
  const aliases = { kegg: 'KEGG', ensembl: 'Ensembl', dbsnp: 'dbSNP', hpap: 'HPAP data portal', 'hpap data portal': 'HPAP data portal' };
  if (['local', 'other ontology'].includes(String(label).trim().toLowerCase())) return { source_key: 'other-ontology', display_name: 'Other ontology' };
  const name = domains.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1]
    || (host === 'ncbi.nlm.nih.gov' && new URL(url).pathname.startsWith('/snp/') ? 'dbSNP' : '')
    || aliases[String(label).trim().toLowerCase()];
  return { source_key: name ? name.toLowerCase() : `${String(label || host).toLowerCase()}|${host}`, display_name: name || label || host };
}
// Ownership follows the dataset source, not the document's hosting domain.
export function normalizeInternalLinks(tabs = {}, evidence = {}, projection = {}, policy = panelPolicy) {
  const steps = Array.isArray(evidence.steps) ? evidence.steps : Object.values(evidence.steps || {});
  const records = [evidence, ...steps, projection].flatMap(g => [...list(g?.nodes), ...list(g?.edges)]);
  const links = new Map();
  for (const item of records) {
    const fields = props(item);
    const sources = Array.isArray(fields.data_source) ? fields.data_source : [fields.data_source];
    if (!sources.some(value => /^PanKbase(?:$|[ :/–-])/i.test(String(value || '').trim()))) continue;
    const type = item.type || item['~type'] || item.type_id;
    const labels = list(item.labels || item['~labels']);
    const profiles = Object.entries(viewerTypeTitles);
    const profile = type ? profiles.find(([key]) => key === `edge:${type}` || key.startsWith(`edge:${type}__`))
      : profiles.find(([key]) => labels.includes(key.replace(/^node:/,'')));
    const dataType = profile?.[1]?.title || String(type || labels[labels.length-1] || 'PanKbase data').replace(/_/g,' ');
    const pipelineFields = new Set((policy.pipeline_links?.groups || []).map(g=>g.field));
    for (const group of documentationGroups([fields],policy).filter(g=>pipelineFields.has(g.field))) {
      for (const url of group.urls) {
        if (!links.has(url)) links.set(url,new Set());
        links.get(url).add(`${dataType} · ${group.label}`);
      }
    }
  }
  const result = new Map(list(tabs.pankbase_links).filter(link=>Array.isArray(link)&&safe(link[1])).map(link=>[link[1],link]));
  for (const [url,titles] of links) result.set(url,[[...titles].sort(compare).join('; '),url]);
  return [...result.values()];
}
export function normalizeExternalLinks(tabs = {}, evidence = {}, projection = {}, policy = panelPolicy) {
  const internalUrls = new Set(normalizeInternalLinks(tabs,evidence,projection,policy).map(link=>link[1]));
  const steps = Array.isArray(evidence?.steps) ? evidence.steps : Object.values(evidence?.steps || {});
  const nodes = [...list(evidence?.nodes), ...steps.flatMap(step => list(step?.nodes)), ...list(projection?.nodes)];
  const edges = [...list(evidence?.edges), ...steps.flatMap(step => list(step?.edges)), ...list(projection?.edges)];
  const byId = new Map(nodes.map(node => [entity(node).id, node]));
  const contexts = new Map();
  const discovered = [];
  function discover(item, entities, provenance) {
    const fields = {...props(item)};
    if (!fields.id) fields.id = item.id || item['~id'];
    for (const group of documentationGroups([fields], policy)) {
      for (const url of group.urls) discovered.push({url, label: group.label, entities, provenance:[{...provenance,field:group.field}]});
    }
    for (const [field, value] of Object.entries(fields)) {
      for (const id of Array.isArray(value) ? value : [value]) {
        const url = publicIdHref(id,field,policy);
        if (url) discovered.push({url,label:String(id),entities,provenance:[{...provenance,field}]});
      }
    }
  }
  function record(url, label, entities, provenance) {
    if (!safe(url)) return;
    contexts.set(url, [...(contexts.get(url) || []), { label, entities, provenance }]);
  }
  nodes.forEach(node => {
    const e = entity(node);
    discover(node,[e],{kind:'node',id:e.id});
    record(props(node).data_source_url, e.name, [e], { kind: 'node', id: e.id, field: 'data_source_url' });
    if (/^ENSG\d{11}(?:\.\d+)?$/.test(e.id)) record(`https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=${encodeURIComponent(e.id)}`, e.name, [e], { kind: 'node', id: e.id, field: 'registered_identity_route' });
    if (/^rs\d+$/.test(e.id)) record(`https://www.ncbi.nlm.nih.gov/snp/${e.id}`, e.name, [e], { kind: 'node', id: e.id, field: 'registered_identity_route' });
  });
  edges.forEach(edge => {
    const ids = [edge.start_id || edge.source || edge.start || edge['~start'], edge.end_id || edge.target || edge.end || edge['~end']].filter(Boolean).map(String);
    const entities = ids.map(id => byId.has(id) ? entity(byId.get(id)) : { id, name: id, types: [] });
    const relation = edge.type || edge['~type'] || '';
    discover(edge,entities,{kind:'edge',id:String(edge.id || edge['~id'] || ''),relation});
    for (const id of ids) discover({id},entities,{kind:'edge',id:String(edge.id || edge['~id'] || ''),relation});
    record(props(edge).data_source_url, [entities.map(e => e.name).join(' → '), relation].filter(Boolean).join(' · '), entities,
      { kind: 'edge', id: String(edge.id || edge['~id'] || ''), field: 'data_source_url', relation });
  });
  const groups = new Map();
  const cccTitle = 'PanKbase Data Library';
  function add(group, item) {
    if (internalUrls.has(item?.url)) return;
    const ccc = group.source_key === 'pankbase-ccc' || group.display_name === 'JP Cartailler / PanKbase CCC'
      || list(item?.provenance).some(p => p.relation === 'LIGAND_RECEPTOR' && p.field === 'data_source_url');
    if (ccc) {
      const key = 'pankbase-ccc';
      if (!groups.has(key)) groups.set(key, {source_key:key, display_name:cccTitle, entries:new Map()});
      const entries = groups.get(key).entries;
      const url = safe(item?.url) ? new URL(item.url) : null;
      const record = url?.origin === 'https://data.pankbase.org' && /^\/[^/]+\/PKB[A-Z0-9]+\/?$/.test(url.pathname);
      if (record) {
        entries.delete('');
        entries.set(url.href, {...item, label:'Islet cell–cell communication dataset', entities:list(item.entities), provenance:list(item.provenance)});
      } else if (!entries.size) {
        entries.set('', {url:null, label:'Islet cell–cell communication dataset. The Data Library record link will be added when published.', entities:[], provenance:[]});
      }
      return;
    }
    if (!item || !safe(item.url)) return;
    const identity = source(group.display_name, item.url);
    const key = [...groups].find(([,g]) => g.entries.has(item.url))?.[0] || identity.source_key;
    if (!groups.has(key)) groups.set(key, { ...identity, entries: new Map() });
    const entries = groups.get(key).entries;
    const existing = entries.get(item.url) || { url: item.url, label: '', entities: [], provenance: [] };
    existing.label = existing.label || String(item.label || item.url);
    for (const field of ['entities', 'provenance']) {
      for (const value of list(item[field])) {
        if (!value || typeof value !== 'object') continue;
        if (!existing[field].some(old => JSON.stringify(old) === JSON.stringify(value))) existing[field].push(value);
      }
    }
    entries.set(item.url, existing);
  }
  const structuredUrls = new Set();
  list(tabs.external_link_groups).forEach(group => list(group?.entries).forEach(item => {
    if (item) { add(group, item); if (safe(item.url)) structuredUrls.add(item.url); }
  }));
  list(tabs.external_links).forEach(link => {
    if (!Array.isArray(link) || !safe(link[2]) || structuredUrls.has(link[2])) return;
    const [name, description, originalUrl] = link;
    const matches = contexts.get(originalUrl) || [];
    const parsed = new URL(originalUrl);
    const legacyGene = parsed.hostname.endsWith('ensembl.org') && parsed.pathname === '/Homo_sapiens/Gene/Summary' ? parsed.searchParams.get('g') : null;
    const url = (legacyGene && publicIdHref(legacyGene,'id',policy)) || originalUrl;
    add({display_name:name}, { url,
      label: [...new Set(matches.map(match => match.label).filter(Boolean))].join('; ') || description || url,
      entities: matches.flatMap(match => match.entities), provenance: matches.map(match => match.provenance) });
  });
  discovered.forEach(item => add({display_name:new URL(item.url).hostname.replace(/^www\./,'')},item));
  return [...groups.values()].map(group => ({ ...group, entries: [...group.entries.values()].sort((a, b) => compare(a.label, b.label) || compare(a.url, b.url)) }))
    .sort((a, b) => compare(a.display_name, b.display_name) || compare(a.source_key, b.source_key));
}
