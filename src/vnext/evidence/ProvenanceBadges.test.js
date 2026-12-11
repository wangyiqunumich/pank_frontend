import React from 'react';
import {render,screen} from '@testing-library/react';
import {RecordFooter} from './ProductionRecord';
import {provenanceUrls} from './ProvenanceBadges';
import {presentCard} from './displayPolicy';
import schema from '../../../config/graph-viewer/PanKgraph_202612_symposium.graph-viewer.schema.json';
const source='https://example.org/source', terms='https://example.org/terms';
const info={data_source:'Example',data_source_url:source,data_version:'2026-12-01',license:'CC-BY-4.0',license_url:terms};
test('the two badges link independently to source and license, including equal URLs',()=>{
 const {container,rerender}=render(<RecordFooter chips schema={schema} provenance={info}/>);
 expect(container.querySelector('a.xe-footer-source').href).toBe(source);
 expect(container.querySelector('a.xe-footer-license').href).toBe(terms);
 expect(screen.queryByText('Open')).toBeNull();
 rerender(<RecordFooter chips schema={schema} provenance={{...info,license:'Refer to source',license_url:source}}/>);
 expect(container.querySelectorAll(`a[href="${source}"]`)).toHaveLength(2);
});
test('ordered simple AND terms have separate named links',()=>{
 const {container}=render(<RecordFooter chips schema={schema} provenance={{...info,license:'LicenseRef-Ensembl-Data-Use AND CC-BY-4.0',license_url:`${terms};https://example.org/go-terms`}}/>);
 const badges=[...container.querySelectorAll('.xe-footer-license')];
 expect(badges.map(a=>a.title)).toEqual(['LicenseRef-Ensembl-Data-Use','CC-BY-4.0']);
 expect(badges.map(a=>a.href)).toEqual([terms,'https://example.org/go-terms']);
 expect(badges[0].textContent).toContain('Ensembl terms');expect(badges[1].textContent).toContain('CC BY 4.0');
 expect(provenanceUrls('javascript:alert(1)')).toEqual([]);
 expect(provenanceUrls('https://user:password@example.org')).toEqual([]);
});
test('distinct source URL/version records are never merged into the wrong source',()=>{
 const {container}=render(<RecordFooter chips schema={schema} provenance={[info,{...info,data_source_url:'https://example.org/other',data_version:'2026-12-02'}]}/>);
 const links=[...container.querySelectorAll('a.xe-footer-source')];
 expect(links).toHaveLength(2);expect(links[1].href).toBe('https://example.org/other');expect(links[1].textContent).toContain('2026-12-02');
});
test('missing or unsafe links stay text without default license or version',()=>{
 const {container}=render(<RecordFooter chips schema={schema} provenance={{data_source:'Unversioned',data_source_url:'javascript:alert(1)'}}/>);
 expect(container.querySelectorAll('a')).toHaveLength(0);expect(container.querySelector('strong').textContent).toBe('Unversioned');expect(container.querySelector('.xe-footer-version')).toBeNull();expect(container.querySelector('.xe-footer-license')).toBeNull();
});
test('formatting a release date retains the exact original provenance in the tooltip',()=>{
 const card=presentCard({ref:{kind:'node',type_id:'Disease',id:'MONDO:0005147'},fields:[],provenance:{...info,data_version:'releases/2026-12-01'}},schema.display_policy);
 const {container}=render(<RecordFooter chips schema={schema} provenance={card.provenance}/>);
 const badge=container.querySelector('.xe-footer-source');expect(badge.textContent).toContain('2026-12-01');expect(badge.title).toContain('releases/2026-12-01');
});
test('supplementary sources remain separate and do not borrow another record license',()=>{
 const {container}=render(<RecordFooter chips schema={schema} provenance={info} sourceLinks={[[source,'duplicate'],['https://example.org/pipeline','Analysis pipeline']]}/>);
 expect(container.querySelectorAll('.xe-footer-source')).toHaveLength(2);expect(container.querySelectorAll('.xe-footer-license')).toHaveLength(1);
});
