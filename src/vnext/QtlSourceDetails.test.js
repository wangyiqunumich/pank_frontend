import React from 'react';
import {render,screen} from '@testing-library/react';
import QtlSourceDetails from './QtlSourceDetails';
const current={key:'folder/full__set',symbol:'GENE',credible_set:'full__set'};
const context={available:true,key:current.key,provenance:{data_source:'PanKbase',data_version:'1.0',data_source_url:'https://data.pankbase.org/curated-sets/PKBDS9837ORWK/',license:'Source terms',license_url:'https://example.org/terms'},documentation:{downstream_pipeline_urls:['https://github.com/PanKbase/pipeline']}};
test('standard source fields and joined pipelines retain exact selected-set provenance',()=>{
 const {container}=render(<QtlSourceDetails current={current} context={context} facts={{lead_snp:'rs1',records:[{}]}} sourceLabel="INSPIRE"/>);
 expect(screen.getByRole('region',{name:'Source & license'})).toBeTruthy();
 expect(screen.getByText('Source version')).toBeTruthy();
 expect(screen.getByText('Source terms')).toBeTruthy();
 expect(container.querySelector('.xe-full-provenance > .xe-source-and-pipeline')).toBeTruthy();
 expect(screen.getByText('full__set')).toBeTruthy();
 expect(screen.getByRole('link',{name:'Download source table ↗'}).getAttribute('href')).toContain('folder%2Ffull__set');
});
test('another selected set cannot borrow the previous graph record license or pipeline',()=>{
 render(<QtlSourceDetails current={{...current,key:'folder/different'}} context={context} facts={{set:{source_url:'https://example.org/new-source'}}} sourceLabel="New dataset"/>);
 expect(screen.queryByText('Source terms')).toBeNull();
 expect(screen.queryByText('Source version')).toBeNull();
 expect(screen.queryByText('Downstream pipeline')).toBeNull();
 expect(screen.getByRole('link',{name:'https://example.org/new-source'})).toBeTruthy();
});
