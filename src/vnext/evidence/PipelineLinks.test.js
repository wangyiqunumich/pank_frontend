import React from 'react';
import {render} from '@testing-library/react';
import PipelineLinks,{pipelineGroups,SourceAndPipeline,documentationFieldKeys,documentationGroups} from './PipelineLinks';
const policy={pipeline_links:{groups:[{field:'upstream_pipeline_urls',label:'Upstream pipeline'},{field:'downstream_pipeline_urls',label:'Downstream pipeline'}]}};
test('native arrays retain exact links, stage, deduplication and accessible full URLs',()=>{
 const pdf='https://example.org/a_b.pdf', git='https://github.com/PanKbase/PanKbase-scRNA-seq';
 const records=[{upstream_pipeline_urls:[pdf,git],downstream_pipeline_urls:[git]},{upstream_pipeline_urls:[pdf]}];
 const before=JSON.stringify(records);
 const {container}=render(<PipelineLinks records={records} policy={policy}/>);
 expect([...container.querySelectorAll('a')].map(a=>a.getAttribute('href'))).toEqual([pdf,git,git]);
 expect(container.querySelectorAll('section')).toHaveLength(2);
 for(const a of container.querySelectorAll('a')){expect(a.title).toBe(a.href);expect(a.getAttribute('aria-label')).toContain(a.href);expect(a.getAttribute('rel')).toBe('noopener noreferrer');}
 expect(JSON.stringify(records)).toBe(before);
});
test('missing values, strings and unsafe URLs never create method links',()=>{
 expect(pipelineGroups([{upstream_pipeline_urls:'https://example.org/wrong',downstream_pipeline_urls:['javascript:alert(1)','file:///tmp/private','https://user:pass@example.org/','https://']}],policy)).toEqual([]);
 const {container}=render(<PipelineLinks records={[{upstream_pipeline_urls:null}]} policy={policy}/>);
 expect(container.textContent).toBe('');
});

test('citation is separate, native and last; source precedes methods and no duplicate papers',()=>{
 const policy={pipeline_links:{groups:[{field:'upstream_pipeline_urls',label:'Upstream pipeline'}],section_order:['source','pipeline','citation']},citation_links:{groups:[{field:'citation_urls',label:'Citation'}]}};
 const url='https://doi.org/10.64898/2026.06.02.729719';
 const records=[{upstream_pipeline_urls:['https://example.org/methods.pdf'],citation_urls:[url,url]},{citation_urls:[url]}];
 const {container}=render(<SourceAndPipeline records={records} policy={policy}><div>Source</div></SourceAndPipeline>);
 expect(container.querySelector('.xe-source-content').textContent).toBe('Source');
 expect([...container.querySelectorAll('h3')].map(n=>n.textContent)).toEqual(['Upstream pipeline','Citation']);
 expect(container.querySelectorAll('[data-citation-field] a')).toHaveLength(1);
 expect(container.querySelector('[data-citation-field] a').getAttribute('href')).toBe(url);
 expect(documentationFieldKeys(policy)).toEqual(['upstream_pipeline_urls','citation_urls']);
 expect(documentationGroups([{citation_urls:[url]}],policy)).toHaveLength(1);
 expect(documentationGroups([{citation_urls:url}],policy)).toEqual([]);
});
