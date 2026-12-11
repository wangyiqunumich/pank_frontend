import React from 'react';
import ProvenanceDetails from './evidence/ProvenanceDetails';
import {usePanelSchema} from './evidence/panelSchema';
import {moduleApiPath} from './hosting';
import './QtlSourceDetails.css';

export default function QtlSourceDetails({current, facts, context, sourceLabel}) {
  const policy=usePanelSchema();
  // Only the exact selected source/set may contribute graph provenance.
  const exact=context?.available && context.key===current?.key;
  const provenance=exact && Object.keys(context.provenance || {}).length ? context.provenance
    : {data_source:sourceLabel,data_source_url:facts?.set?.source_url};
  const rows=[['Dataset',sourceLabel],['Gene',current?.symbol],['Credible set',current?.credible_set],
    ['Lead SNP',facts?.lead_snp],['SNPs',facts?.records?.length]];
  return <div className="qtl-source-details">
    <ProvenanceDetails provenance={provenance} policy={policy.complete_record.provenance}
      documentation={exact?[context.documentation || {}]:[]} documentPolicy={policy}/>
    <section className="xe-full-provenance" aria-label="Selected credible set"><h3>Selected credible set</h3>
      <dl>{rows.filter(([,value])=>value!=null && value!=='').map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {current?.key && <div className="qtl-source-actions"><a href={moduleApiPath(`/qtl/table.tsv?key=${encodeURIComponent(current.key)}`)} download>Download source table ↗</a></div>}
    </section>
    <section className="xe-full-provenance" aria-label="Plot guide"><h3>Plot guide</h3><dl>
      <div><dt>Tracks</dt><dd>−log₁₀(P), posterior inclusion probability (PIP), and log Bayes factor (LBF).</dd></div>
      <div><dt>Color &amp; lead</dt><dd>Color shows LD R² to the lead SNP. The red dashed line marks the first maximum-PIP SNP in source order.</dd></div>
      <div><dt>Horizontal axis</dt><dd>Equal SNP spacing represents source order, not genomic distance. Tick labels are row numbers.</dd></div>
      <div><dt>Inspect a SNP</dt><dd>Hover a point to view its values, or focus the plot and use the arrow keys.</dd></div>
    </dl></section>
  </div>;
}
