import {collectTable,tableCsv} from './tableDownloads';
test('cancellation during final page never returns a partial or completed export',async()=>{
 const controller=new AbortController();
 const request=jest.fn(async()=>{controller.abort();return {state:'available',records:[{value:0}],has_more:false};});
 await expect(collectTable(request,{},controller.signal)).rejects.toMatchObject({name:'AbortError'});
});
test('export reads all exact filtered pages and fails on a later error',async()=>{
 const query={ref:{kind:'edge',type_id:'QTL',id:'e'},table_id:'credible_members',filters:{condition:'ND'}};
 const request=jest.fn().mockResolvedValueOnce({state:'available',records:[{pip:0}],has_more:true,next_cursor:'next'}).mockResolvedValueOnce({state:'unavailable',records:[],has_more:false});
 await expect(collectTable(request,query)).rejects.toThrow('no partial');
 expect(request.mock.calls[1][1]).toEqual({...query,limit:100,cursor:'next'});
});

test('source navigation replaces raw artifacts with source pages and deduplicates Ensembl',()=>{
 const {tableSources,sourcePageUrl}=require('./tableDownloads');
 const card={ref:{kind:'node',type_id:'Gene',id:'INS'}};
 const sources=[{id:'xref',href:'https://ftp.ebi.ac.uk/pub/xref.tsv.gz',title:'xref'},
 {id:'core',href:'https://ftp.ensembl.org/pub/release-116/mysql/',title:'core'}];
 expect(tableSources(card,{id:'accessions',download:{source_ids:['xref','core']}},[],{}, {table_downloads:{sources}})).toHaveLength(1);
 expect(sourcePageUrl(sources[0])).toBe('https://www.ensembl.org/Homo_sapiens/Info/Index');
 expect(sourcePageUrl({href:'https://pankbase-data-v1.s3.us-west-2.amazonaws.com/raw.rds',library_url:'https://data.pankbase.org/matrix-files/PKB123/'})).toBe('https://data.pankbase.org/matrix-files/PKB123/');
 expect(sourcePageUrl({href:'https://pankbase-data-v1.s3.us-west-2.amazonaws.com/raw.rds',library_url:'https://doi.org/10.123/foo'})).toBe('https://data.pankbase.org/');
 expect(sourcePageUrl({href:'https://example.org/raw.tsv.gz'})).toBeNull();
 expect(sourcePageUrl({href:'https://example.org/raw.tsv.gz',source_page_url:'https://example.org/study/123'})).toBe('https://example.org/study/123');
 expect(sourcePageUrl({href:'https://hpap.pmacs.upenn.edu/api/get-all-metadata'})).toBe('https://hpap.pmacs.upenn.edu/explore/news?datarelease');
 expect(sourcePageUrl({href:'https://mail.google.com/mail/u/0/#all/example'})).toBeNull();
});

test('configured donor order spans all server pages and matches CSV without changing records',async()=>{
 const {orderedTablePage,tableCsv,sortedTableRecords}=require('./tableDownloads');
 const sort=[{field:'n_donors',direction:'desc',type:'number'},{field:'condition',direction:'asc'}];
 const original=[...Array.from({length:20},(_,i)=>({condition:`Treatment ${i}`,n_donors:2})),
   {condition:'ND',n_donors:71},{condition:'T2D',n_donors:33},{condition:'T1D',n_donors:12},
   {condition:'Missing',n_donors:null},{condition:'Zero',n_donors:0}];
 const before=JSON.stringify(original);
 const request=jest.fn(async(_,query)=>query.cursor
   ? {state:'available',records:original.slice(20),has_more:false}
   : {state:'available',records:original.slice(0,20),has_more:true,next_cursor:'server2'});
 const query={ref:{kind:'edge',id:'e'},table_id:'expression',filters:{record_kind:'absolute_summary'}};
 const first=await orderedTablePage(request,query,sort,0);
 const second=await orderedTablePage(request,query,sort,1);
 expect(first.records.slice(0,3).map(r=>r.condition)).toEqual(['ND','T2D','T1D']);
 expect(first.has_more).toBe(true);expect(second.has_more).toBe(false);
 expect([...first.records,...second.records]).toEqual(sortedTableRecords(original,sort));
 expect(second.records.slice(-2).map(r=>r.condition)).toEqual(['Zero','Missing']);
 expect(request.mock.calls.every(([,q])=>q.filters===query.filters && q.ref===query.ref)).toBe(true);
 const csv=tableCsv(original,{columns:['condition','n_donors'],sort,download:{provenance_fields:[]}},{provenance:{}});
 expect(csv.split('\r\n').slice(1,4)).toEqual(['"ND","71"','"T2D","33"','"T1D","12"']);
 expect(JSON.stringify(original)).toBe(before);
 expect(sortedTableRecords(original)).toBe(original);
});

test('complete CSV retains native publication URL arrays separately from pipeline links',()=>{
 const row={value:0,citation_urls:['https://doi.org/10.1/a','https://doi.org/10.1/b'],upstream_pipeline_urls:['https://example.org/method.pdf']};
 const table={columns:['value'],all_fields:['value','citation_urls','upstream_pipeline_urls']};
 const schema={panel_presentation:{pipeline_links:{groups:[{field:'upstream_pipeline_urls'}]},citation_links:{groups:[{field:'citation_urls'}]}}};
 const text=tableCsv([row],table,{provenance:{}},schema);
 expect(text).toContain('"citation_urls"');expect(text).toContain('10.1/a');expect(text).toContain('10.1/b');expect(text).toContain('method.pdf');
});
