import {fieldLabel} from './presentation';
import {presentCard} from './displayPolicy';
import {pankbaseContexts} from '../pankbaseContext';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';
test('expression percentage retains its biological meaning in compact and full labels',()=>{
 const p=schema.panel_presentation;
 const field=p.compact_summaries.expression.columns.find(f=>f.key==='cells_expressing_pct');
 expect(field.label).toBe('Cells expressing (%)');
 expect(p.field_labels.cells_expressing_pct).toBe(field.label);
 expect(p.expression_display.presets.treatments.columns).toContain('cells_expressing_pct');
 expect(p.expression_display.presets.treatments.columns).not.toContain('pct_expr');
});
test('explicit units appear once and are not stripped from measured column names',()=>{
 for(const [key,label,unit] of [['start_bp','Start (bp)','bp'],['age_years','Age (years)','years'],['hba1c_pct','HbA1c (%)','%'],['bmi_kg_m2','BMI (kg/m²)','kg/m²']]){
  expect(fieldLabel({key,label,unit})).toBe(label);
 }
 const card={ref:{kind:'node',type_id:'donor',id:'HPAP-001'},sections:[],fields:[{key:'age_years',value:47,label:'Age (years)',unit:'years',show_unit:false}]};
 const shown=presentCard(card,schema.display_policy);
 expect(fieldLabel(shown.fields[0])).toBe('Age (years)');expect(card.fields[0].value).toBe(47);
});
test('new bp coordinates preserve explicit convention and exact navigation interval',()=>{
 const graph={nodes:[{'~id':'g','~labels':['Gene'],'~properties':{name:'CFTR',chr:'7',start_bp:100,end_bp:200,genome_build:'GRCh38',coordinate_system:'0-based-half-open'}}]};
 expect(pankbaseContexts(graph).genome_browser.locus).toEqual({chromosome:'7',start:100,end:200,genomeBuild:'GRCh38'});
});
jest.mock('../hosting', () => ({...jest.requireActual('../hosting'), TECH_DEMO: true}));

// Exercise the full registry independently of which modules are currently published.
jest.mock('../schema/activeResultPage', () => require('../schema/resultPageProfile')('registry'));
