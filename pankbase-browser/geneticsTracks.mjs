// Source TSV coordinates are one-based. qBED coordinates are zero-based half-open.
const accessions=['NC_000001.11','NC_000002.12','NC_000003.12','NC_000004.12','NC_000005.10','NC_000006.12','NC_000007.14','NC_000008.11','NC_000009.12','NC_000010.11','NC_000011.10','NC_000012.12','NC_000013.11','NC_000014.9','NC_000015.10','NC_000016.10','NC_000017.11','NC_000018.10','NC_000019.10','NC_000020.11','NC_000021.9','NC_000022.11','NC_000023.11','NC_000024.10'];
export function parseGeneticsTrack(tsv){
 const lines=tsv.trim().split(/\r?\n/),header=lines.shift().split('\t');
 const index=name=>{const i=header.indexOf(name);if(i<0)throw Error('Missing track column: '+name);return i;};
 const c=index('CHR'),b=index('BP'),s=index('SNP'),p=index('P'),pip=index('pip');
 return lines.filter(Boolean).map(line=>{
  const cells=line.split('\t');let chr=cells[c];
  if(chr.startsWith('NC_')){const n=accessions.indexOf(chr);if(n<0)throw Error('Unverified genome assembly');chr='chr'+(n===22?'X':n===23?'Y':n+1);}
  else chr='chr'+chr.replace(/^chr/,'');
  const bp=Number(cells[b]),prob=Number(cells[p]),posterior=Number(cells[pip]);
  if(!/^chr([1-9]|1[0-9]|2[0-2]|X|Y)$/.test(chr)||!Number.isSafeInteger(bp)||bp<1||!cells[p]||!cells[pip]||!Number.isFinite(prob)||prob<0||prob>1||!Number.isFinite(posterior)||posterior<0||posterior>1)throw Error('Invalid genetics track record');
  return {chr,start:bp-1,end:bp,snp:cells[s],p:prob,pip:posterior,annotation:header.map((key,i)=>`${key}=${cells[i]}`).join(' · ')};
 });
}
export function geneticsRegion(groups){
 const rows=groups.flat();if(!rows.length||new Set(rows.map(r=>r.chr)).size!==1)throw Error('A single verified genomic locus is required');
 const start=Math.min(...rows.map(r=>r.start)),end=Math.max(...rows.map(r=>r.end));const pad=Math.max(1000,Math.round((end-start)*0.08));
 return `${rows[0].chr}:${Math.max(0,start-pad)}-${end+pad}`;
}
export function geneticsQbed(rows,metric){
 if(!['pip','p'].includes(metric))throw Error('Unsupported metric');
 return rows.map(r=>[r.chr,r.start,r.end,metric==='pip'?r.pip:(r.p===0?300:Math.min(300,-Math.log10(r.p))),'.',r.annotation].join('\t')).join('\n')+'\n';
}
