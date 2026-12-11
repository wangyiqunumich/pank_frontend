import {evidencePanelModel} from './panelModel';
import {provenanceTerms} from './ProvenanceBadges';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';

test('all registered edge types use endpoint direction and exact stored description',()=>{
 for(const [key,profile] of Object.entries(schema.profiles)){
  if(!key.startsWith('edge:'))continue;
  const id=key.slice(5),source={state:'available',ref:{kind:'edge',type_id:id,id:'test-edge'},profile_id:id,
    title:profile.title,fields:[{key:'description',value:'Exact_Neo4j_description',kind:'annotation'}],
    provenance:{},sections:[],tables:[],endpoints:[{ref:{kind:'node',type_id:'Gene',id:'ENSG1'},role:'Ligand'},{ref:{kind:'node',type_id:'Gene',id:id.includes('Molecular_complex') ? 'LIANA:recorded_complex' : 'CL_0002079'},role:'Receptor'}]};
  const stale=JSON.parse(JSON.stringify(schema));
  stale.panel_presentation.expression_display.compact_context[id]={data:'Invented description',method:'Invented method'};
  const before=JSON.stringify(source),model=evidencePanelModel(source,stale);
  expect(model.context.endpoints.map(e=>e.label)).toEqual(['From','To']);
  expect(model.context.endpoints[1].id).toBe(source.endpoints[1].ref.id);
  expect(model.context.endpoints[1].name).toBe(source.endpoints[1].ref.id.replace(/_+/g,' '));
  expect(model.context.description).toBe('Exact Neo4j description');expect(model.context.method).toBeUndefined();
  expect(JSON.stringify(source)).toBe(before);
 }
});
test('complex or mismatched license expressions do not guess pairings',()=>{
 expect(provenanceTerms('MIT OR Apache-2.0','https://example.org/a;https://example.org/b')).toHaveLength(1);
 expect(provenanceTerms('MIT AND Apache-2.0','https://example.org/a')).toHaveLength(1);
 expect(provenanceTerms('MIT AND Apache-2.0','https://example.org/a;javascript:alert(1)')).toHaveLength(1);
});
