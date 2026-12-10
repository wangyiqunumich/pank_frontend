import modules from '../schema/graph_viewer_result_modules.json';
const text=value=>typeof value==='string'?value.trim():'';
const properties=item=>item?.['~properties']||item?.properties||{};
const asset=(config,key)=>config.track_origin+key.split('/').map(encodeURIComponent).join('/');
// Release-specific source identities and exact coloc role bindings belong to schema.
export function genomeContext(graph,config=modules.genome_browser){
 if(!config)return null;
 const isGene=n=>(n?.['~labels']||[]).some(l=>(config.reference_node_types||[]).some(t=>t.toLowerCase()===String(l).toLowerCase()));
 const gene=(graph?.nodes||[]).find(n=>(n['~labels']||[]).some(l=>(config.reference_node_types||[]).some(t=>t.toLowerCase()===String(l).toLowerCase())));
 const gp=properties(gene),geneSymbol=text(gp.HGNC_symbol||gp.gene_symbol||gp.symbol||gp.name);
 const geneContext={geneSymbol,geneId:gene?.['~id']};
 const gwas=set=>{const row=config.gwas[set];return row?{role:'GWAS',setId:set,label:`T1D GWAS · ${set.replace(/^PanKbase:gwas:/,'')}`,url:asset(config,config.gwas_prefix+row.file),sourceUrl:row.source_url}:null;};
 for(const edge of graph?.edges||[]){
  const type=text(edge['~type']||edge.raw_type||edge.type).toUpperCase();
  if(!config.edge_types.includes(type))continue;
  const p=properties(edge),recordId=text(edge['~id']||edge.id||p.id);let tracks=[];
  if(type==='PART_OF_QTL_SIGNAL'){
   const source=config.qtl_sources.find(s=>s.source_url.replace(/\/$/,'')===text(p.data_source_url).replace(/\/$/,'')||(!p.data_source_url&&p.source_id===s.dataset_id));
   const set=text(p.credible_set_id||p.credible_set);
   if(!source||p.source_id&&p.source_id!==source.dataset_id||!set.startsWith(source.namespace))continue;
   const raw=set.slice(source.namespace.length);if(!/^[A-Za-z0-9_.:-]{1,600}$/.test(raw))continue;
   tracks=[{role:'QTL',setId:set,label:`${source.label} · ${raw}`,sourceUrl:source.source_url,url:asset(config,`genome-browser/${source.folder}/${raw}.igv_qtl.tsv`)}];
  }else if(type==='PART_OF_GWAS_SIGNAL'){
   const track=gwas(text(p.credible_set_id));if(!track||text(p.data_source_url)!==track.sourceUrl)continue;tracks=[track];
  }else{
   const binding=config.coloc[recordId];if(!binding||text(p.data_source_url)!==binding.source_url)continue;
   tracks=binding.tracks.map(t=>t.role==='GWAS'?gwas(t.set_id):{role:'QTL',setId:t.set_id,label:`Coloc QTL · ${t.set_id.replace(/^PanKbase:[^:]+:/,'')}`,url:asset(config,t.key),sourceUrl:t.source_url});
   if(tracks.length!==2||tracks.some(t=>!t))continue;
  }
  const endpoint=(graph?.nodes||[]).find(n=>[edge['~start'],edge['~end']].includes(n['~id'])&&isGene(n));
  const ep=properties(endpoint),context=endpoint?{geneId:endpoint['~id'],geneSymbol:text(ep.HGNC_symbol||ep.gene_symbol||ep.symbol||ep.name)}:geneContext;
  return {...context,moduleId:'genome_browser',recordId,available:true,match:'exact',relationship:type,tracks,assembly:config.assembly,sourceUrl:p.data_source_url,reason:config.source_note,manifestUrl:config.manifest_url};
 }
 return geneSymbol ? {...geneContext,moduleId:'genome_browser',recordId:gene['~id'],available:true,match:'related',relationship:'GENE_REFERENCE',tracks:[],assembly:config.assembly} : null;
}
