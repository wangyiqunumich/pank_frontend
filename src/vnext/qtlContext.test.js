import schema from './schema/result_page_schema.json';
import { qtlContexts, qtlEdges, QTL_CONFIG } from './qtlContext';
import { resolveResultPage } from './resultPageSchema';
const set = 'ENSG00000001626__CFTR__chr7:117542108:117559464:clu_25847:ENSG00000001626.14__credibleSet1';
const edge = { '~id': 'qtl1', '~type': 'PART_OF_QTL_SIGNAL', '~start': 'rs2402203', '~end': 'ENSG00000001626', '~properties': { data_source: 'PanKbase', data_source_url:'https://data.pankbase.org/curated-sets/PKBDS2105PCON/', credible_set: set, tissue_name: 'Pancreas' } };
const result = { combined_query_result: { nodes: [{ '~id': 'rs2402203' }, { '~id': 'ENSG00000001626' }], edges: [edge] } };
export { result as qtlFixture };
test('1104 dataset URLs and full IDs activate the main visual with exact production key', () => {
  const contexts = qtlContexts(result);
  expect(contexts[0]).toMatchObject({ available: true, key: `1_sQTL-gtex-susie/${set}`, context: { tissue_name: 'Pancreas' } });
  expect(contexts[0].downloadUrl).toContain(encodeURIComponent(set));
  expect(resolveResultPage({ result }).mainVisuals.map(view => view.id)).toEqual(['graph_viewer', 'qtl_browser']);
  expect(qtlEdges({ edges: [{ ...edge, '~type': 'part_of_qtl_signal' }] })).toHaveLength(1);
});
test('unknown source, missing set, gene mismatch and unsafe keys cannot request a plot', () => {
  for (const props of [{ data_source_url: 'https://example.org/unknown' }, { credible_set: '' }, { credible_set: '../other' }, { credible_set: 'ENSG00000123456__other' }]) {
    const changed = { ...result, combined_query_result: { ...result.combined_query_result, edges: [{ ...edge, '~properties': { ...edge['~properties'], ...props } }] } };
    expect(qtlContexts(changed)[0].available).toBe(false);
    expect(qtlContexts(changed)[0].downloadUrl).toBe('');
    expect(resolveResultPage({ result: changed }).mainVisuals.map(view => view.id)).not.toContain('qtl_browser');
  }
});
test('deduplicate source/set pairs without collapsing distinct sources or inventing QTL from keywords', () => {
  const changed = { ...result, combined_query_result: { ...result.combined_query_result, edges: [edge, { ...edge, '~id': 'qtl2' }, { ...edge, '~id': 'qtl3', '~properties': { ...edge['~properties'], data_source_url: 'https://data.pankbase.org/curated-sets/PKBDS6689QROA/' } }] } };
  expect(qtlContexts(changed)).toHaveLength(2);
  expect(resolveResultPage({ result: { combined_query_result: { nodes: [], edges: [] } }, agentKeywords: ['qtl_browser'], state: { main_visual: 'qtl' } }).mainVisuals.map(view => view.id)).not.toContain('qtl_browser');
});
test('promotes only the matching QTL plot and preserves independent empirical content and raw assets', () => {
  const empirical = { title: 'Old generated plot', data_source: 'PanKbase', data_source_url:'https://data.pankbase.org/curated-sets/PKBDS2105PCON/', credible_set: set, folder: '1_sQTL-gtex-susie', image_url: '/api/resources/oldplot' };
  const independent = { title: 'Independent source', image_url: '/api/resources/otherplot' };
  const changed = { ...result, resources_tabs: { empirical_evidence: empirical, empirical_evidence_groups: [empirical, independent] }, resources: { assets: [{ asset_id: 'raw', kind: 'association_tsv', media_type: 'text/tab-separated-values', url: '/api/resources/raw' }] } };
  const page = resolveResultPage({ result: changed });
  expect(page.resourceTabs.empirical_evidence_groups).toEqual([independent]);
  expect(page.insertions[0].links[0].url).toBe('/api/resources/raw');
  schema.main_visuals.items.qtl_browser.enabled = false;
  expect(resolveResultPage({ result: changed }).resourceTabs.empirical_evidence_groups).toEqual([empirical, independent]);
  schema.main_visuals.items.qtl_browser.enabled = true;
});

test('generic PanKbase labels and old keywords cannot choose a namespace',()=>{
 for(const source of ['PanKbase','splicing; GTEx','GTEx; SusieR']) {
  const changed={...result,combined_query_result:{...result.combined_query_result,edges:[{...edge,'~properties':{credible_set_id:set,data_source:source}}]}};
  expect(qtlContexts(changed)[0].available).toBe(false);
 }
});
test('full ID aliases preserve exact identity and reject conflicting source/set fields',()=>{
 const check=props=>qtlContexts({...result,combined_query_result:{...result.combined_query_result,edges:[{...edge,'~properties':props}]}})[0];
 expect(check({credible_set_id:set,source_id:'PKBDS2105PCON'})).toMatchObject({available:true,sourceId:'PKBDS2105PCON'});
 expect(check({...edge['~properties'],credible_set_id:'different'}).available).toBe(false);
 expect(check({...edge['~properties'],source_id:'PKBDS6689QROA'}).available).toBe(false);
});


test('candidate namespaced set resolves only with its exact dataset while preserving the source set ID', () => {
 const make=(id,url)=>({...result,combined_query_result:{...result.combined_query_result,edges:[{...edge,'~properties':{credible_set_id:id,data_source_url:url}}]}});
 const valid=make(`PanKbase:sqtl_pancreas:${set}`,edge['~properties'].data_source_url);
 expect(qtlContexts(valid)[0]).toMatchObject({available:true,credibleSet:set,key:`1_sQTL-gtex-susie/${set}`});
 expect(qtlContexts(make(`PanKbase:eqtl_islet:${set}`,edge['~properties'].data_source_url))[0].available).toBe(false);
 expect(valid.combined_query_result.edges[0]['~properties'].credible_set_id).toBe(`PanKbase:sqtl_pancreas:${set}`);
});

test('passes selected-edge source and documentation fields without changing or synthesizing provenance',()=>{
 const props={...edge['~properties'],data_version:'1.0',license:'Recorded terms',license_url:'https://example.org/terms',downstream_pipeline_urls:['https://github.com/PanKbase/pipeline']};
 const c=qtlContexts({...result,combined_query_result:{...result.combined_query_result,edges:[{...edge,'~properties':props}]}})[0];
 expect(c.provenance).toEqual({data_source:props.data_source,data_source_url:props.data_source_url,data_version:'1.0',license:'Recorded terms',license_url:props.license_url});
 expect(c.documentation).toEqual({downstream_pipeline_urls:props.downstream_pipeline_urls});
 expect(qtlContexts(result)[0].provenance.license).toBeUndefined();
});
