import {presentationText} from './presentationText';
import {displayValue} from './displayPolicy';
import {resourceLink} from './resourceLinks';
test('machine separators are display-only across values, arrays, IDs and methods',()=>{
 const row={sample_id:'HPAP_01__no_treatment',method:'fine mapping',condition:'ND',value:0};const before=JSON.stringify(row);
 expect(displayValue('sample_id',row.sample_id)).toBe('HPAP 01 no treatment');
 expect(displayValue('method',row.method)).toBe('fine mapping');
 expect(displayValue('treatment',['drug a','no treatment'])).toEqual(['drug a','Untreated']);
 expect(displayValue('variant_id','10:6458311_CT_C')).toBe('10:6458311 CT C');
 expect(presentationText(false)).toBe(false);expect(presentationText(0)).toBe(0);expect(presentationText(null)).toBeNull();
 expect(JSON.stringify(row)).toBe(before);
});
test('URLs, HGVS syntax, structured keys and external lookup tokens retain their meaning',()=>{
 const url='https://example.org/release_116/a_b';expect(presentationText(url)).toBe(url);
 expect(presentationText('See_source '+url)).toBe('See source '+url);
 expect(presentationText('NM_001:c.1_2del',undefined,'hgvs')).toBe('NM_001:c.1_2del');
 expect(presentationText('{"source_id":"a_b"}')).toBe('{"source_id":"a_b"}');
 const row={source_name:'Example',alt_id:'NM_001'};
 const link=resourceLink(row,{fields:[],sections:[]},{Example:{pattern:'^NM_',url:'https://example.org/{record}',host:'example.org'}});
 expect(link.href).toBe('https://example.org/NM_001');expect(presentationText(link.record)).toBe('NM 001');
});

test('cleanable data fields are never silently repaired by the viewer',()=>{
 const p={text_presentation:{replace_underscores:true,normalized_data_fields:['method','treatment','description']}};
 expect(presentationText('fine_mapping',p,'method')).toBe('fine_mapping');
 expect(presentationText('no_treatment',p,'treatment')).toBe('no_treatment');
 expect(presentationText('legacy_placeholder',p,'description')).toBe('legacy_placeholder');
 expect(presentationText('Base type CL_0002079.',p,'description')).toBe('Base type CL 0002079.');
 expect(presentationText('NOTCH1:M1580_K2555')).toBe('NOTCH1:M1580_K2555');
});

test('complex UniProt accessions are IDs, not protein residue ranges',()=>{expect(presentationText('LIANA:COMPLEX:O60462_O75051')).toBe('LIANA:COMPLEX:O60462 O75051');expect(presentationText('LIANA:COMPLEX:P16144_P23229')).toBe('LIANA:COMPLEX:P16144 P23229');});
