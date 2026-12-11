import React from 'react';
import {render,screen} from '@testing-library/react';
import ProvenanceDetails from './ProvenanceDetails';
import {RecordFooter} from './ProductionRecord';
import {displayProvenance} from './displayPolicy';
import {hasExtraRecord} from './recordDesign';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';
const p={data_source:'BioGRID',data_version:'5.0.264',data_source_url:'https://example.org/source',license:'A AND B',license_url:'https://example.org/a;https://example.org/b'};
test('five stored fields bypass viewer name and version substitutions',()=>{
 const shown=displayProvenance(p,{...schema.display_policy,value_aliases:{data_source:{BioGRID:'Wrong'}},version_rules:[{pattern:'.*',display:'Wrong'}]});
 expect(shown).toEqual(p);
 const {container}=render(<RecordFooter chips provenance={shown} schema={schema}/>);
 expect(container.querySelector('.xe-footer-source').textContent).toContain('BioGRID5.0.264');
 expect(container.querySelector('.xe-footer-source').href).toBe(p.data_source_url);
});
test('complete provenance has exactly five standard rows, without duplicate audit fields',()=>{
 const {container}=render(<ProvenanceDetails provenance={p} policy={schema.panel_presentation.complete_record.provenance}/>);
 expect([...container.querySelectorAll('dt')].map(n=>n.textContent)).toEqual(['Source','Source version','Source version page','License / terms','License / terms URL']);
 expect(schema.panel_presentation.complete_record.provenance.fields.map(f=>f.key)).toEqual(['data_source','data_version','data_source_url','license','license_url']);
 expect(container.querySelectorAll('dt')).toHaveLength(5);
 expect(screen.getByText(p.data_source)).toBeTruthy();expect(screen.getByText(p.data_version)).toBeTruthy();
 expect([...container.querySelectorAll('a')].map(a=>a.href)).toEqual([p.data_source_url,'https://example.org/a','https://example.org/b']);
});
test('short nodes can expand for source information only with the release policy enabled',()=>{
 const card={ref:{kind:'node'},provenance:p,fields:[],sections:[]};const policy=schema.panel_presentation;
 expect(hasExtraRecord(card,{sections:[],omitted:0},[],policy)).toBe(true);
 expect(hasExtraRecord(card,{sections:[],omitted:0},[],{...policy,complete_record:{...policy.complete_record,expand_all_nodes:false}})).toBe(false);
});
test('unsafe source links stay visible as text and empty provenance renders nothing',()=>{
 const {container,rerender}=render(<ProvenanceDetails provenance={{data_source_url:'javascript:alert(1)'}} policy={schema.panel_presentation.complete_record.provenance}/>);
 expect(screen.getByText('javascript:alert(1)')).toBeTruthy();expect(container.querySelector('a')).toBeNull();
 rerender(<ProvenanceDetails provenance={{}} policy={schema.panel_presentation.complete_record.provenance}/>);expect(container.textContent).toBe('');
});

test('pipeline stays inside the standard provenance card and missing documents create no footer',()=>{
 const documentPolicy={pipeline_links:{groups:[{field:'downstream_pipeline_urls',label:'Downstream pipeline'}]}};
 const {container,rerender}=render(<ProvenanceDetails provenance={p} policy={schema.panel_presentation.complete_record.provenance} documentation={[{downstream_pipeline_urls:['https://github.com/PanKbase/pipeline']}]} documentPolicy={documentPolicy}/>);
 expect(container.querySelector('.xe-full-provenance > .xe-source-and-pipeline')).toBeTruthy();
 expect(container.querySelectorAll('.xe-full-provenance')).toHaveLength(1);
 expect(container.querySelectorAll('dt')).toHaveLength(5);
 rerender(<ProvenanceDetails provenance={p} policy={schema.panel_presentation.complete_record.provenance} documentPolicy={documentPolicy}/>);
 expect(container.querySelector('.xe-source-and-pipeline')).toBeNull();
});
