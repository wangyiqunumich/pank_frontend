import { createResultOnce, getResult, searchEntities } from './api';
import { getDevConfig } from './runtimeConfig';
jest.mock('./runtimeConfig', () => ({getDevConfig:jest.fn()}));
beforeEach(() => {getDevConfig.mockReturnValue({vnextEnabled:true,apiBase:'/pankgraph-vnext/api'});sessionStorage.clear();global.fetch=jest.fn();});
test('typed search goes directly to EC2 without browser credentials',async()=>{
 fetch.mockResolvedValue({ok:true,json:async()=>({items:[]})});
 await searchEntities({kind:'gene',term:'CFTR'});
 expect(fetch).toHaveBeenCalledWith('https://api-dev.pankgraph.org/api/conventional/search?kind=gene&term=CFTR',expect.objectContaining({credentials:'omit'}));
});
test('AI unavailable falls back to the exact EC2 edge and retains coordinate identity',async()=>{
 fetch.mockResolvedValueOnce({ok:false,status:503,json:async()=>({detail:'AI unavailable'})});
 const x=await createResultOnce({template_id:'gwas_by_variant',parameters:{edge_id:'a'.repeat(32),variant_id:'7:51018492_GT_G'}});
 expect(x.result_id).toBe(`ec2-202612-${'a'.repeat(32)}~7:51018492_GT_G`);
 fetch.mockResolvedValue({ok:true,json:async()=>({...x,status:'ready'})});
 await getResult(x.result_id);
 expect(fetch.mock.calls[0][0]).toBe('/pankgraph-vnext/api/results');
 expect(fetch.mock.calls[1][0]).toContain('https://api-dev.pankgraph.org/api/conventional/result?result_id=');
 expect(fetch.mock.calls[1][0]).toContain('7%3A51018492_GT_G');
});
test('server error remains an error instead of empty associations',async()=>{
 fetch.mockResolvedValue({ok:false,status:503,json:async()=>({detail:'Signal search temporarily unavailable.'})});
 await expect(searchEntities({kind:'gene',term:'CFTR'})).rejects.toMatchObject({status:503});
});


test.each(['1104','202612'])('conventional result %s stays on the conventional API', async release => {
 const result_id=`ec2-${release}-${'b'.repeat(32)}`;
 fetch.mockResolvedValue({ok:true,json:async()=>({result_id,status:'ready'})});
 await getResult(result_id);
 expect(fetch.mock.calls[0][0]).toBe(`https://api-dev.pankgraph.org/api/conventional/result?result_id=${result_id}`);
});

test('healthy AI sends a selected edge through the normal formatter result API',async()=>{
 const payload={template_id:'gwas_by_variant',parameters:{edge_id:'c'.repeat(32),variant_id:'rs1016432'}};
 fetch.mockResolvedValue({ok:true,json:async()=>({result_id:'simple-template-healthy'})});
 const result=await createResultOnce(payload);
 expect(result.result_id).toBe('simple-template-healthy');
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(fetch.mock.calls[0][0]).toBe('/pankgraph-vnext/api/results');
 expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(payload);
});
