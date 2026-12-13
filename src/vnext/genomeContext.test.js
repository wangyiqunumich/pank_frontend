import {genomeContext} from './genomeContext';
import modules from '../schema/graph_viewer_result_modules.json';
import {firstModuleContexts,captureModules} from './ResultModules';
const config=modules.genome_browser;
const edge=(type,p,id='first')=>({'~id':id,'~type':type,'~properties':p});
const qtl=edge('PART_OF_QTL_SIGNAL',{credible_set_id:'PanKbase:eqtl_islet:ENSG00000140545__MFGE8__credibleSet1',data_source_url:'https://data.pankbase.org/curated-sets/PKBDS8062GYOQ/'});
test('unmapped edges and unnamed genes do not fabricate a genomic context',()=>{
 for(const type of ['GENE_ACTIVITY_SCORE_IN','OCR_PEAK_IN','CELL_CELL_COMMUNICATION'])expect(genomeContext({edges:[edge(type,{})]})).toBeNull();
 expect(genomeContext({nodes:[{'~labels':['Gene']}],edges:[]})).toBeNull();
 expect(genomeContext({edges:[qtl]}).tracks[0].role).toBe('QTL');
});
test('QTL preserves colons in full sQTL identifiers and requires matching source',()=>{
 const p={credible_set_id:'PanKbase:sqtl_pancreas:ENSG00000001626__CFTR__chr7:117542108:117559464:clu_25847:ENSG00000001626.14__credibleSet1',data_source_url:'https://data.pankbase.org/curated-sets/PKBDS2105PCON/'};
 expect(decodeURIComponent(genomeContext({edges:[edge('PART_OF_QTL_SIGNAL',p)]}).tracks[0].url)).toContain('chr7:117542108:117559464:clu_25847:');
 expect(genomeContext({edges:[edge('PART_OF_QTL_SIGNAL',{...p,source_id:'wrong'})]})).toBeNull();
});
test('GWAS uses registered complete tracks and coloc keeps exact QTL/GWAS roles',()=>{
 const set=Object.keys(config.gwas)[0];expect(genomeContext({edges:[edge('PART_OF_GWAS_SIGNAL',{credible_set_id:set,data_source_url:config.gwas[set].source_url})]}).tracks).toHaveLength(1);
 const id=Object.keys(config.coloc)[0],binding=config.coloc[id];
 const c=genomeContext({edges:[edge('SIGNAL_COLOC_WITH',{data_source_url:binding.source_url},id)]});
 expect(c.tracks.map(t=>t.role).sort()).toEqual(['GWAS','QTL']);expect(new Set(c.tracks.map(t=>t.setId)).size).toBe(2);
 expect(genomeContext({edges:[edge('SIGNAL_COLOC_WITH',{data_source_url:binding.source_url},'unmapped')]})).toBeNull();
});
test('normal result first eligible edge wins and subsequent streams do not replace it',()=>{
 const candidates=firstModuleContexts({combined_query_result:{nodes:[{'~id':'ENSG00000140545','~labels':['Gene'],'~properties':{name:'MFGE8'}}],edges:[qtl]}});expect(candidates.genome_browser.recordId).toBe('first');
 const first=captureModules(null,'answer',candidates);expect(captureModules(first,'answer',{genome_browser:{...candidates.genome_browser,recordId:'second'}})).toBe(first);
});

test('named gene without a QTL gets reference-only context, never invented signals',()=>{
 const nodes=[{'~id':'ENSG00000001626','~labels':['Gene'],'~properties':{name:'CFTR'}}];
 expect(genomeContext({nodes,edges:[]})).toMatchObject({geneSymbol:'CFTR',relationship:'GENE_REFERENCE',tracks:[]});
 expect(genomeContext({nodes,edges:[qtl]}).tracks).toHaveLength(1);
});

test('ADCY3 lists each complete set once and keeps the two recorded coloc pairs',()=>{
 const ids=['fdb91f86190aec88d7ff2c3c98d7838e','7b276c00c28d223cebd8cfa66d935c31'];
 const pairs=ids.map(id=>edge('SIGNAL_COLOC_WITH',{data_source_url:config.coloc[id].source_url},id));
 const set='PanKbase:gwas:ADCY3__credibleSet1';
 const member=edge('PART_OF_GWAS_SIGNAL',{credible_set_id:set,data_source_url:config.gwas[set].source_url});
 const first=captureModules(null,'one',{genome_browser:genomeContext({edges:[member]})});
 const full=genomeContext({edges:[member,...pairs,member,...pairs]});
 const next=captureModules(first,'one',{genome_browser:full});
 const choices=next.entries.genome_browser.choices;
 expect(choices).toHaveLength(5);
 expect(choices.filter(c=>c.tracks.length===1).map(c=>c.tracks[0].setId)).toEqual([
  set,'PanKbase:eqtl_islet:ENSG00000138031__ADCY3__credibleSet1',
  'PanKbase:exonqtl_islet:ENSG00000138031__ADCY3__ENSG00000138031.10_25062742_25062900__credibleSet1',
 ]);
 expect(choices.filter(c=>c.tracks.length===2).map(c=>c.sourceUrl)).toEqual(ids.map(id=>config.coloc[id].source_url));
 expect(captureModules(next,'one',{genome_browser:full})).toBe(next);
 expect(first.entries.genome_browser.choices).toHaveLength(1);
});
