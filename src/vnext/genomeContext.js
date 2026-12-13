import modules from '../schema/graph_viewer_result_modules.json';
const text=value=>typeof value==='string'?value.trim():'';
const properties=item=>item?.['~properties']||item?.properties||{};
const asset=(config,key)=>config.track_origin+key.split('/').map(encodeURIComponent).join('/');
// Release-specific source identities and exact coloc role bindings belong to schema.
export function genomeContext(graph,config=modules.genome_browser){
 if(!config)return null;
 const isGene=n=>(n?.['~labels']||[]).some(l=>(config.reference_node_types||[]).some(t=>t.toLowerCase()===String(l).toLowerCase()));
 const genes=new Map((graph?.nodes||[]).filter(isGene).map(n=>[n['~id'],n]));
 const gene=genes.values().next().value;
 const choices=new Map();
 const addChoice=(tracks,sourceUrl)=>{
  const key=JSON.stringify([tracks.map(t=>t.setId),sourceUrl]);
  if(choices.has(key))return;
  const label=(tracks.length===2?'Coloc · ':'')+tracks.map(t=>t.label).join(' + ');
  choices.set(key,{key,label,tracks,sourceUrl});
 };
 let first;
 const gp=properties(gene),geneSymbol=text(gp.HGNC_symbol||gp.gene_symbol||gp.symbol||gp.name);
 const geneContext={geneSymbol,geneId:gene?.['~id']};
 const gwas=set=>{const row=config.gwas[set];return row?.file?{role:'GWAS',setId:set,label:`T1D GWAS · ${set.replace(/^PanKbase:gwas:/,'')}`,url:asset(config,config.gwas_prefix+row.file),sourceUrl:row.source_url}:null;};
 for(const edge of graph?.edges||[]){
  const type=text(edge['~type']||edge.raw_type||edge.type).toUpperCase();
  if(!config.edge_types.includes(type))continue;
  const p=properties(edge),recordId=text(edge['~id']||edge.id||p.id);let tracks=[];
  if(type==='PART_OF_QTL_SIGNAL'){
   const source=config.qtl_sources.find(s=>s.source_url.replace(/\/$/,'')===text(p.data_source_url).replace(/\/$/,'')||(!p.data_source_url&&p.source_id===s.dataset_id));
   const set=text(p.credible_set_id||p.credible_set);
   if(p.credible_set_id && p.credible_set && p.credible_set_id!==p.credible_set)continue;
   if(!source||p.source_id&&p.source_id!==source.dataset_id||!set.startsWith(source.namespace))continue;
   const raw=set.slice(source.namespace.length);if(!/^[A-Za-z0-9_.:-]{1,600}$/.test(raw))continue;
   tracks=[{role:'QTL',setId:set,label:`${source.label} · ${raw}`,sourceUrl:source.source_url,url:asset(config,`genome-browser/${source.folder}/${raw}.igv_qtl.tsv`)}];
  }else if(type==='PART_OF_GWAS_SIGNAL'){
   const track=gwas(text(p.credible_set_id));if(!track||text(p.data_source_url)!==track.sourceUrl)continue;tracks=[track];
  }else{
   const binding=config.coloc[recordId];if(!binding?.tracks||text(p.data_source_url)!==binding.source_url)continue;
   tracks=binding.tracks.map(t=>{
    if(t.role==='GWAS')return gwas(t.set_id);
    const source=config.qtl_sources.find(s=>t.set_id.startsWith(s.namespace));
    if(t.role!=='QTL'||!source||t.source_url!==source.source_url)return null;
    return {role:'QTL',setId:t.set_id,label:source.label+' · '+t.set_id.slice(source.namespace.length),url:asset(config,t.key),sourceUrl:t.source_url};
   });
   if(tracks.length!==2||tracks.some(t=>!t))continue;
  }
  if(!first){
   const endpoint=genes.get(edge['~start'])||genes.get(edge['~end']);
   const ep=properties(endpoint),context=endpoint?{geneId:endpoint['~id'],geneSymbol:text(ep.HGNC_symbol||ep.gene_symbol||ep.symbol||ep.name)}:geneContext;
   first={...context,moduleId:'genome_browser',recordId,available:true,match:'exact',relationship:type,tracks,assembly:config.assembly,sourceUrl:p.data_source_url,reason:config.source_note,manifestUrl:config.manifest_url};
  }
  // Only recorded coloc bindings can offer a paired view. Repeated SNP
  // membership edges and coloc endpoints share the same single-set entry.
  if(tracks.length===2)addChoice(tracks,p.data_source_url);
  for(const track of tracks)addChoice([track],null);
 }
 if(first)return {...first,choices:Array.from(choices.values())};
 return geneSymbol ? {...geneContext,moduleId:'genome_browser',recordId:gene['~id'],available:true,match:'related',relationship:'GENE_REFERENCE',tracks:[],assembly:config.assembly} : null;
}
