<template><section class="module-view browser-chrome">
 <div class="browser-navigation">
   <nav class="browser-tabs" aria-label="Genome views">
     <button v-for="item in ['Tracks', 'Source']" :key="item" type="button"
       :aria-pressed="String(view === item)" @click="view = item">
       <img :src="tabIcon(item)" alt="" aria-hidden="true"/>{{ item }}
     </button>
   </nav>
 </div>
 <div class="genome-views">
 <!-- Keep the live genome viewport measurable when reading sources. -->
 <div class="genome-tracks" :class="{ concealed: view !== 'Tracks' }" :inert="view !== 'Tracks' ? '' : null">
 <form class="browser-filters genome-filters" @submit.prevent="openRegion">
   <label v-if="choices.length" class="browser-select credible-set">Credible set
     <BrowserSelect aria-label="Genome credible set" v-model="selection" :options="options"/>
   </label>
   <label class="browser-input genome-region"><span>GRCh38</span><input v-model="regionInput" aria-label="GRCh38 region"/><button :disabled="loading" type="submit">View</button></label><label v-if="loadedTracks.length" class="browser-select">Statistic <BrowserSelect aria-label="Genome statistic" v-model="metric" :options="[{value:'pip',label:'PIP'},{value:'p',label:'−log₁₀ P'}]" @change="renderTracks"/></label></form>
 <p v-if="missingTracks" class="genetics-note">Some signal tracks are unavailable. Available tracks and reference annotations are shown.</p>
 <p v-if="metric==='p'" class="genetics-note">−log₁₀ P is capped at 300 for display, including source P = 0. Hover retains the original values.</p>
 <div class="module-stage genome-content"><p v-if="loading" role="status">Loading genetics tracks…</p><p v-if="error" role="alert">{{error}}</p><div ref="viewport" class="genome-viewport"><div class="genome-stage"><div ref="browser" class="genetics-browser"></div></div></div><BrowserToolbar :disabled="loading || !store" zoom-axis="x" :actions="['zoomIn','zoomOut','download','reset']" @zoomIn="zoom(0.5)" @zoomOut="zoom(2)" @reset="reset" @download="download"/></div>
 <footer class="browser-footer"><span>GRCh38 · {{loadedTracks.length ? variantSummary : (context.geneSymbol || '') + ' · Reference tracks'}}</span><span>{{loadedTracks.length}} signal {{ loadedTracks.length === 1 ? 'track' : 'tracks' }} · 2 reference tracks</span></footer>
 </div>
 <section v-if="view === 'Source'" class="genome-sources" aria-label="Genome sources">
 <p v-if="loading" role="status" class="genetics-note">Loading track sources…</p>
 <div v-if="loadedTracks.length || active.sourceUrl && active.tracks?.length === 2" class="genetics-sources">
   <span>PanKbase fine-mapping &amp; colocalization</span>
   <GenomeSource v-for="track in loadedTracks" :key="track.setId" :href="track.sourceUrl">{{ track.role }} source</GenomeSource>
   <GenomeSource v-if="active.sourceUrl && active.tracks?.length === 2" :href="active.sourceUrl">Coloc source</GenomeSource>
 </div>
 <div class="genetics-sources">
   <span>Public GRCh38 references</span>
   <GenomeSource reference href="https://www.ncbi.nlm.nih.gov/refseq/">RefSeq</GenomeSource>
   <GenomeSource reference href="https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&amp;g=cCREregistry">ENCODE cCREs</GenomeSource>
 </div>
 <footer v-if="context.pipeline" class="browser-source-footer" aria-label="Module source">
   <span>{{ context.pipeline.title }}</span>
   <a :href="context.pipeline.href" target="_blank" rel="noopener noreferrer">{{ context.pipeline.label }} ↗</a>
 </footer>
 </section>
 </div>
</section></template>
<script>
import {dataBase} from './source.mjs';
import {readBioIndex} from './data.mjs';
import GenomeSource from './GenomeSource.vue';
import BrowserToolbar from './BrowserToolbar.vue';
import browserControls from './browserControls.mjs';
import {loadWashUAssets} from './vendor/genome/washU.js';
import {mountGenome,zoomGenome} from './vendor/genome/browserBridge.mjs';
import {exportGenome} from './vendor/genome/exportGenome.mjs';
import {parseGeneticsTrack,geneticsRegion,geneticsQbed} from './geneticsTracks.mjs';
export default {components:{BrowserToolbar,GenomeSource},mixins:[browserControls],props:['context'],data:()=>({view:'Tracks',selection:'',loading:true,error:'',metric:'pip',regionInput:'',store:null,rows:[],loadedTracks:[],missingTracks:0}),
 computed:{
  choices(){return this.context.choices || [];},
  options(){return this.choices.map(({key,label})=>({value:key,label}));},
  active(){return this.choices.find(item=>item.key===this.selection)||this.choices[0]||this.context;},
  variantSummary(){
   return this.loadedTracks.map((track,i)=>track.role+' '+this.rows[i].length).join(' · ')+' variants';
  },
 },
 watch:{
  choices(){if(!this.choices.some(item=>item.key===this.selection))this.selection=this.choices[0]?.key||'';},
  selection(){this.loadTracks();},
 },
 mounted(){
  if(this.choices.length)this.selection=this.choices[0].key;
  else this.loadTracks();
 },
 beforeDestroy(){this.request?.abort();this.clearTracks();},
 methods:{
 clearTracks(){
  this.unsubscribe?.();this.unsubscribe=null;
  if(this.store)window.ReactDOM?.unmountComponentAtNode(this.$refs.browser);
  this.store=null;this.rows=[];this.loadedTracks=[];this.regionInput='';this.missingTracks=0;
 },
 async loadTracks(){
  this.request?.abort();
  this.request=new AbortController();
  const {signal}=this.request;
  this.clearTracks();this.loading=true;this.error='';
  try{
  const loaded=await Promise.all((this.active.tracks||[]).map(async track=>{try{const response=await fetch(track.url,{signal});if(!response.ok)throw Error('Track unavailable');const rows=parseGeneticsTrack(await response.text());return rows.length?{track,rows}:null;}catch(e){return null;}}));
  if(signal.aborted)return;
  const valid=loaded.filter(Boolean);this.missingTracks=loaded.length-valid.length;this.loadedTracks=valid.map(v=>v.track);this.rows=valid.map(v=>v.rows);
  if(this.rows.length)this.initialRegion=geneticsRegion(this.rows);
  else {
   const response=await readBioIndex(`${dataBase()}/locus?gene=${encodeURIComponent(this.context.geneSymbol||'')}`);
   if(signal.aborted)return;
   const locus=response.data?.length===1?response.data[0]:null;
   if(!locus||locus.genomeBuild!=='GRCh38'||!Number.isFinite(locus.start)||!Number.isFinite(locus.end)||locus.end<=locus.start)throw Error('No verified locus');
   const pad=Math.max(10000,Math.round((locus.end-locus.start)*0.1));
   this.initialRegion=`chr${String(locus.chromosome).replace(/^chr/,'')}:${Math.max(0,locus.start-pad)}-${locus.end+pad}`;
  }
  this.regionInput=this.initialRegion;await loadWashUAssets();if(signal.aborted)return;this.renderTracks();
  }catch(e){if(!signal.aborted)this.error='Genetics tracks could not load. Please retry.';}
  finally{if(!signal.aborted)this.loading=false;}
 },
 zoom(factor){if(this.store)zoomGenome(this.store,factor);},reset(){this.regionInput=this.initialRegion;this.renderTracks();},openRegion(){if(!/^chr([1-9]|1[0-9]|2[0-2]|X|Y):\d+-\d+$/.test(this.regionInput)){this.error='Enter a GRCh38 region as chr:start-end.';return;}const [a,b]=this.regionInput.split(':')[1].split('-').map(Number);if(b<=a){this.error='Region end must be greater than start.';return;}this.renderTracks();},download(){try{exportGenome(this.$refs.browser,this.regionInput);}catch(e){this.error='Please wait for the tracks to load before exporting.';}},
 renderTracks(){if(!this.regionInput)return;this.error='';this.unsubscribe?.();window.ReactDOM?.unmountComponentAtNode(this.$refs.browser);
 const tracks=this.loadedTracks.map((t,i)=>({type:'qbed',name:t.label,label:t.role+' · '+(this.metric==='pip'?'PIP':'−log₁₀ P'),isText:true,fileObj:new Blob([geneticsQbed(this.rows[i],this.metric)],{type:'text/plain'}),textConfig:{isFileHuge:false},options:{height:Math.max(160,Math.min(300,Math.floor((this.$refs.viewport.clientHeight-210)/this.loadedTracks.length))),color:t.role==='GWAS'?'#7565a6':'#168d91',yScale:this.metric==='pip'?'fixed':'auto',yMin:0,yMax:1,logScale:'none',show:'all',markerSize:4,geneticsMarkerPadding:true},metadata:{Source:t.sourceUrl,'Credible set':t.setId}}));
 this.store=mountGenome(window,{genomeName:'hg38',displayRegion:this.regionInput,trackLegendWidth:120,isShowingNavigator:true,tracks:[{type:'ruler',name:'GRCh38'},...tracks,{type:'geneannotation',name:'refGene',label:'RefSeq genes',genome:'hg38',options:{maxRows:2}},{type:'bigbed',name:'ENCODE cCREs',url:'https://hgdownload.soe.ucsc.edu/gbdb/hg38/encode4/ccre/encodeCcreRegistry.bb',options:{height:45,color:'#bc6754',maxRows:2}}]},this.$refs.browser);
 this.unsubscribe=this.store.subscribe(()=>{this.regionInput=this.store.getState().browser.present.viewRegion.currentRegionAsString();});
 }} };
</script>
<style scoped>.genetics-browser{width:100%;}.genetics-note{margin:0;padding:5px 12px;font-size:12px;color:#536779;}
.genome-filters .credible-set { flex:1 0 100%; }
.genome-views { position:relative; flex:1; min-height:0; }
.genome-tracks, .genome-sources { position:absolute; inset:0; display:flex; flex-direction:column; }
.genome-tracks.concealed { visibility:hidden; pointer-events:none; }
.genome-sources { overflow:auto; }
.genetics-sources {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 16px;
  border-bottom: 1px solid #e2e8f0;
  flex: none;
  color: #536779;
  font-size: 12px;
}
.genetics-sources > span { flex-basis:100%; font-weight:600; color:#334155; overflow-wrap:anywhere; }
</style>
