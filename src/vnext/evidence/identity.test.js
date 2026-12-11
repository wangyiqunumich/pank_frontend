import {identityFields,identityFieldKeys} from './identity';
import {evidencePanelModel} from './panelModel';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';
const card={state:'available',ref:{kind:'edge',type_id:'PHYSICAL_INTERACTION__Gene__Gene',id:'BioGRID:103'},title:'BioGRID physical interaction',provenance:{},sections:[],tables:[],fields:[{key:'id',value:'BioGRID:103'},{key:'alt_id_biogrid',value:['103']},{key:'experimental_system',value:'Two-hybrid'}],endpoints:[{ref:{kind:'node',type_id:'Gene',id:'ENSG1'}},{ref:{kind:'node',type_id:'Gene',id:'ENSG2'}}]};
test('source accession equal to native primary is rendered only once in identity',()=>{
 const before=JSON.stringify(card),p=schema.panel_presentation;
 expect(identityFieldKeys(card,p)).toEqual(['id','alt_id_biogrid']);
 expect(identityFields(card,p)).toEqual([{key:'id',rawValue:['BioGRID:103'],label:'Stable ID',value:'BioGRID:103'}]);
 const m=evidencePanelModel(card,schema);expect(m.context.identity).toHaveLength(1);
 expect(m.views.find(v=>v.id==='record').blocks.filter(b=>b.kind==='fields').flatMap(b=>b.sections).flatMap(s=>s.fields).map(f=>f.key)).not.toEqual(expect.arrayContaining(['alt_id_biogrid']));
 expect(JSON.stringify(card)).toBe(before);
});
test('additional source aliases remain visible and are not numerically rounded',()=>{
 const other={...card,fields:[...card.fields,{key:'alt_id_other',label:'Other ID',value:['0000123','X_Y']}]};
 expect(identityFields(other,schema.panel_presentation).at(-1).value).toBe('0000123; X Y');
});
