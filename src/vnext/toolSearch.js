import { getGeneSymbol } from '../utils/textProcessing';
import { templateRequest } from './contracts';
import visualizationSchema from '../schema/visualization_schema.json';

// Resolve tool state from its URL so autocomplete responses and a previously
// opened result cannot become the next tool's intermediate selection.
export function toolSearchState(search) {
  const params = new URLSearchParams(search);
  return {
    sourceTerm: params.get('sourceTerm') || '',
    targetTerm: params.get('targetTerm') || '',
    relationship: params.get('relationship') || '',
    sourceTermSymbol: params.get('sourceSymbol') || '',
    targetTermSymbol: params.get('targetSymbol') || params.get('targetTerm')?.split('@')[1] || '',
  };
}

export function toolViewSchema({ sourceTerm, targetTerm, relationship }) {
  const source = sourceTerm.split('@')[0];
  const target = targetTerm.split('@')[0];
  const specificity = `${sourceTerm.includes('@') ? 'specific' : 'general'} - relationship - ${targetTerm.includes('@') ? 'specific' : 'general'}`;
  const schema = visualizationSchema[`${source} - ${relationship} - ${target}`]?.[specificity] || {};
  if (relationship !== 'GWAS') return schema;
  return { ...schema, intermediate_page_table: [
    { 'Credible set': 'credible_set' }, { 'Lead SNP': 'snp' }, { PIP: 'pip' },
    { 'P value': 'p_value' }, { '#': 'n_snp' },
  ] };
}

export const tabsQTL = [
  {
    "label": "Pancreatic eQTL",
    "data_source": "GTEx; SusieR", "dataset_id": "PKBDS6689QROA",
    "folder": "1_eQTL-gtex-susie"
  },
  {
    "label": "Islet eQTL",
    "data_source": "INSPIRE; SusieR", "dataset_id": "PKBDS8062GYOQ",
    "folder": "1_eQTL-inspire-susie"
  },
  {
    "label": "Pancreatic splicing QTL",
    "data_source": "splicing; GTEx", "dataset_id": "PKBDS2105PCON",
    "folder": "1_sQTL-gtex-susie"
  },
  {
    "label": "Islet exon QTL",
    "data_source": "exon; INSPIRE", "dataset_id": "PKBDS9837ORWK",
    "folder": "1_exonQTL-inspire-susie"
  }
];

export const qtlGroupKey = (item) => {
  const url = String(item.data_source_url || '').replace(/\/$/, '');
  const source = tabsQTL.find(tab => url === `https://data.pankbase.org/curated-sets/${tab.dataset_id}` || (!url && item.source_id === tab.dataset_id));
  if (source && (!item.source_id || item.source_id === source.dataset_id)) return source.data_source;
  // Legacy fixtures may have only their old source label. New unknown sources
  // must stay visible rather than disappear from every registered tab.
  return url || item.source_id || item.data_source || 'Unclassified source';
};

export function toolLookupParams(state) {
  const { template_id, parameters } = templateRequest(state);
  return { kind: 'credible_set', term: parameters.gene_id || parameters.variant_id || '', template_id, ...parameters };
}

const setPrefixes = {
  'GTEx; SusieR': 'A',
  'INSPIRE; SusieR': 'B',
  'splicing; GTEx': 'C',
  'exon; INSPIRE': 'D',
};

// Decide whether a selection is needed using exactly the rows the table will show.
export function groupToolResults(results, relationship, vnext = true) {
  const groups = new Map();
  for (const row of results || []) {
    for (const item of row.credible_sets || []) {
      const source = vnext ? qtlGroupKey(item) : item.data_source;
      if (!groups.has(source)) groups.set(source, new Map());
      const records = groups.get(source);
      const key = item.edge_id || `${item.data_source_url || item.data_source}:${item.credible_set_id}`;
      if (records.has(key)) continue;
      const prefix = setPrefixes[source];
      records.set(key, {
        ...item,
        gene_symbol: item.gene_name || getGeneSymbol(item.credible_set_id),
        credible_set: prefix ? `CredibleSet_${prefix}${records.size + 1}` : item.credible_set_id,
      });
    }
  }
  const tabs = vnext && relationship === 'GWAS' ? [] : tabsQTL.map(({ label, data_source }) => {
    const records = groups.get(data_source);
    groups.delete(data_source);
    return { label, result: records ? [...records.values()] : [] };
  });
  if (vnext) {
    for (const [label, records] of groups) tabs.push({ label, result: [...records.values()] });
  }
  return tabs;
}
