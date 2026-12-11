import {normalizeExternalLinks} from './externalLinks';
import policy from '../schema/graph_viewer_panel_schema.json';
import {resolveResultPage} from './resultPageSchema';
const fields=policy.pipeline_links.groups;
const citation=policy.citation_links.groups[0].field;
const pdf='https://example.org/method.pdf', paper='https://doi.org/10.1234/paper';
const graph={nodes:[{id:'ENSG00000000003',properties:{name:'TSPAN6',[fields[0].field]:[pdf,pdf,'javascript:bad'],[citation]:[paper]}}],edges:[{id:'local-edge',source:'ENSG00000000003',target:'CL_0000171',type:'GENE_DETECTED_IN',properties:{[fields[1].field]:[pdf],alt_id_biogrid:'103',n_donors:56}}]};
test('schema docs and public IDs are harvested from nodes and edges without legacy links',()=>{
 const groups=normalizeExternalLinks({},graph), entries=groups.flatMap(g=>g.entries);
 expect(entries.filter(e=>e.url===pdf)).toHaveLength(1);
 expect(entries.find(e=>e.url===pdf).provenance.map(p=>p.field)).toEqual(expect.arrayContaining(fields.map(f=>f.field)));
 expect(entries.map(e=>e.url)).toEqual(expect.arrayContaining([paper,'https://www.ensembl.org/id/ENSG00000000003','https://purl.obolibrary.org/obo/CL_0000171','https://thebiogrid.org/interaction/103']));
 expect(entries.some(e=>e.url.includes('56')||e.url.includes('javascript'))).toBe(false);
 expect(normalizeExternalLinks({external_link_groups:groups})).toEqual(groups);
});
test('result-page extraction uses graph records and preserves references without fabricated bibliography',()=>{
 const page=resolveResultPage({result:{evidence:graph,resources_tabs:{references:{one:{title:'Existing article'}}}}});
 expect(page.resourceTabs.references.one.title).toBe('Existing article');
 expect(page.resourceTabs.external_link_groups.flatMap(g=>g.entries).some(e=>e.url===paper)).toBe(true);
 expect(page.supportingTabs.some(t=>t.id==='external_links')).toBe(true);
});

test('PanKbase pipelines use internal links with modality and direction, regardless of host',()=>{
 const item={id:'ccc1',type:'CELL_CELL_COMMUNICATION',source:'ENSG00000000003',target:'CL_0000171',properties:{data_source:'PanKbase',[fields[0].field]:['https://github.com/example/ccc'],[fields[1].field]:[pdf],[citation]:[paper]}};
 const result={evidence:{edges:[item,item]},resources_tabs:{external_links:[['S3','old',pdf]]}};
 const page=resolveResultPage({result});
 expect(page.resourceTabs.pankbase_links).toEqual(expect.arrayContaining([
  ['CCC · Upstream pipeline','https://github.com/example/ccc'],['CCC · Downstream pipeline',pdf]
 ]));
 expect(page.resourceTabs.pankbase_links).toHaveLength(2);
 expect(page.resourceTabs.external_link_groups.flatMap(g=>g.entries).some(e=>e.url===pdf)).toBe(false);
 expect(page.resourceTabs.external_link_groups.flatMap(g=>g.entries).some(e=>e.url===paper)).toBe(true);
 expect(page.supportingTabs.some(t=>t.id==='pankbase_links')).toBe(true);
 const external=resolveResultPage({result:{evidence:{edges:[{...item,properties:{...item.properties,data_source:'Other source'}}]}}});
 expect(external.resourceTabs.pankbase_links).toHaveLength(0);
 expect(external.resourceTabs.external_link_groups.flatMap(g=>g.entries).some(e=>e.url===pdf)).toBe(true);
});
