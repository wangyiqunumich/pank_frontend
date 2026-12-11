import {zeroPValue, ZERO_P_DISPLAY} from '../pValueDisplay';
import {presentationText} from './presentationText';
import defaultPolicy from '../../schema/graph_viewer_panel_schema.json';
// All display decisions are declared in viewer.schema.json. Stored records,
// typed references, exact lookup keys, URLs and cursors remain unchanged.
const matches = (pattern,value) => new RegExp(pattern).test(String(value));
export const displayText = (value,policy={}) => typeof value === 'string' && policy.replace_underscores ? presentationText(value,policy) : value;
export function publicId(value,policy={},key='id') {
  const panelPolicy=policy.panel_presentation || defaultPolicy;
  if(panelPolicy.preserved_source_ids.includes(key))return value;
  if(['variant_id','id'].includes(key) && /^(?:chr)?(?:[1-9]|1[0-9]|2[0-2]|X|Y|MT?)[_:]\d+[_:][ACGTN-]+[_:][ACGTN-]+$/i.test(String(value)))return value;
  if (!policy.version) return value;
  if (value === null || value === undefined || value === '') return undefined;
  let result=String(value);
  for (const alias of policy.public_id_aliases || []) result=result.replace(new RegExp(alias.pattern),alias.replacement);
  if ((policy.internal_value_patterns || []).some(pattern=>matches(pattern,result))) return undefined;
  if ((policy.public_field_names || []).includes(key)) return result;
  return (policy.public_id_patterns || []).some(pattern=>matches(pattern,result)) ? result : undefined;
}
export const identifierField = (key,spec={}) => spec.kind === 'identifier' || /(^|_)id($|_)/.test(key) || key === 'alt_id';
export function visibleField(key,value,policy={},spec={}) {
  const panelPolicy=policy.panel_presentation || defaultPolicy;
  if(panelPolicy.hidden_internal_fields.includes(key))return false;
  if(key==='id' && /^[a-f0-9]{24,}$/i.test(String(value)))return false;
  if(panelPolicy.preserved_source_ids.includes(key))return true;
  if (!policy.version) return true;
  if ((policy.hidden_fields || []).includes(key)) return false;
  if (identifierField(key,spec)) return (Array.isArray(value) ? value : [value]).some(v=>publicId(v,policy,key)!==undefined);
  return typeof value !== 'string' || !(policy.internal_value_patterns || []).some(pattern=>matches(pattern,value));
}
export function displayVersion(value,policy={},profileKey=null) {
  if (value === null || value === undefined || value === '') return value;
  const text=String(value);
  for (const rule of policy.version_rules || []) {
    if (rule.profiles && !rule.profiles.includes(profileKey)) continue;
    if (matches(rule.pattern,text)) return rule.display || text.replace(new RegExp(rule.pattern),rule.template);
  }
  if (policy.version && (/^(?:PanKgraph|PanKbase_|Ensembl_)/.test(text) || /[a-f0-9]{12,}/i.test(text))) return policy.unknown_internal_version;
  return displayText(text,policy);
}
export function displayValue(key,value,policy={},profileKey=null,spec={}) {
  return presentationText(rawDisplayValue(key,value,policy,profileKey,spec),policy,key);
}
function rawDisplayValue(key,value,policy={},profileKey=null,spec={}) {
  if (Array.isArray(value)) return value.map(v=>displayValue(key,v,policy,profileKey,spec)).filter(v=>v!==undefined);
  if (zeroPValue(value,key)) return ZERO_P_DISPLAY;
  const panelPolicy=policy.panel_presentation || defaultPolicy;
  if(Object.prototype.hasOwnProperty.call(panelPolicy.value_labels?.[key] || {},value)) return panelPolicy.value_labels[key][value];
  if ((panelPolicy.literal_value_fields || []).includes(key)) return value;
  if (/(^|_)version$/.test(key)) return displayVersion(value,policy,profileKey);
  for (const alias of policy.value_aliases || []) {
    if (alias.field === key && (!alias.profiles || alias.profiles.includes(profileKey)) && Object.prototype.hasOwnProperty.call(alias.values,value)) return alias.values[value];
  }
  if (typeof value !== 'string' && typeof value !== 'number') return value;
  const numeric = policy.numeric_transforms?.[key];
  if (numeric && typeof value === 'number' && Number.isFinite(value)) return (numeric.decimals == null ? value * (numeric.scale ?? 1) : Number((value * (numeric.scale ?? 1)).toFixed(numeric.decimals)));
  if (identifierField(key,spec)) return publicId(value,policy,key);
  if (typeof value === 'string' && /^https?:\/\//.test(value)) return value;
  if ((policy.public_id_patterns || []).some(pattern=>matches(pattern,value))) return value;
  return displayText(value,policy);
}

// Apply the same visibility rule to each value, even when other values in
// a section or table column are displayable. Leave the API payload intact.
export function displayFieldValue(key, value, policy = {}, profileKey = null, spec = {}) {
  if (typeof value === 'string' && value.trim() === '.' && /^hgvs(?:_name)?$/i.test(key)) return undefined;
  if (!visibleField(key, value, policy, spec)) return undefined;
  if (Array.isArray(value)) {
    const items = value.map(item => displayFieldValue(key, item, policy, profileKey, spec)).filter(item => item !== undefined);
    return items.length || !value.length ? items : undefined;
  }
  return displayValue(key, value, policy, profileKey, spec);
}

export function displayProvenance(provenance, policy, profileKey) {
  // This release stores its normalized five-field provenance in the data layer.
  if(policy?.provenance_mode==='stored')return {...provenance};
  return {...(provenance?.data_version != null ? {data_version_raw:provenance.data_version} : {}), ...Object.fromEntries(Object.entries(provenance || {}).map(([key, value]) => [key,
    /(^|_)version$/.test(key) ? displayVersion(value, policy, profileKey) : displayFieldValue(key, value, policy, profileKey),
  ]).filter(([, value]) => value !== undefined))};
}

export function evidenceDisplay(schema, panelPolicy, ref) {
  const policy = {...schema.display_policy, panel_presentation: panelPolicy};
  for (const key of ['field_labels', 'unit_labels', 'field_descriptions']) {
    policy[key] = {...schema.display_policy?.[key], ...panelPolicy[key]};
  }
  const profileKey = `${ref.kind}:${ref.type_id}`;
  return {
    schema, policy,
    value: (key, raw, spec) => displayFieldValue(key, raw, policy, profileKey, spec),
    provenance: raw => displayProvenance(raw, policy, profileKey),
  };
}

export function presentCard(card,policy={}) {
  const panelPolicy=policy.panel_presentation || defaultPolicy;
  if (!card) return card;
  const profileKey=`${card.ref.kind}:${card.ref.type_id}`;
  const spec = (f,key) => {
    const override=policy.profile_field_specs?.[profileKey]?.[key] || {};
    const label=override.label || policy.field_labels?.[key];
    return {...f,...override,label:label || displayText(f.label,policy),short_label:label,
      unit:policy.unit_labels?.[f.unit] || f.unit,
      show_unit:f.show_unit !== false && !['source units (unspecified)','source log Bayes factor scale','unitless'].includes(f.unit) && !(policy.omit_unit_annotations || []).includes(f.unit),
      description:override.description || policy.field_descriptions?.[key] || f.description ||
        (/unspecified/.test(f.unit || '') ? 'Source units were not provided; this does not establish a dimensionless measurement.' : undefined)};
  };
  const fields = list => (list || []).map(f => {
    const config = spec({...card.field_specs?.[f.key], ...f}, f.key);
    return {...config, rawValue: f.value, displayReady: true, value: displayFieldValue(f.key,f.value,policy,profileKey,config)};
  }).filter(f => f.value !== undefined);
  const relationshipType=card.ref.kind==='edge' ? card.ref.type_id.split('__')[0] : null;
  const recordTitle = card.title && card.title !== card.ref.id ? String(card.title) : publicId(card.ref.id,policy) || card.subtitle || card.ref.type_id;
  const ownTitle = (panelPolicy.relationship_labels || defaultPolicy.relationship_labels)?.[relationshipType] || recordTitle;
  return {...card,title:displayText(ownTitle,policy),note:displayText(card.note,policy),
    field_specs:Object.fromEntries(Object.entries(card.field_specs || {}).map(([key,f])=>[key,spec(f,key)])),
    public_relationship_id:card.ref.kind === 'edge' ? publicId(card.ref.id,policy) : undefined,
    sections:(card.sections || []).map(s=>({...s,title:displayText(s.title,policy),fields:fields(s.fields)})).filter(s=>s.fields.length),
    fields:fields(card.fields),
    // Keep exact lookup context even when an endpoint has no public display ID.
    endpoint_refs:card.endpoints?.map(e=>e.ref),
    endpoints:card.endpoints?.map(e=>({...e,display_id:publicId(e.ref.id,policy)})).filter(e=>e.display_id!==undefined),
    raw_provenance:card.provenance,
    provenance:displayProvenance(card.provenance,policy,profileKey),
    tables:(card.tables || []).map(t=>({...t,field_specs:Object.fromEntries(Object.entries(t.field_specs || {}).map(([key,f])=>[key,spec(f,key)])),columns:(t.columns || []).filter(k=>!(policy.hidden_fields || []).includes(k)),filters:(t.filters || []).filter(k=>!panelPolicy.hidden_internal_fields.includes(k) && !(policy.hidden_fields || []).includes(k))})),
  };
}
