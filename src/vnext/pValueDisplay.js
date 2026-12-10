import {scientificNumber} from './scientificDisplay';
// Presentation only: never rewrite source records or exported raw values.
export const ZERO_P_DISPLAY = '<0.01';
export function isPValueField(field) {
  const key=String(field || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  return /^(?:(?:adjusted|adj|nominal|raw|unadjusted|bhadjusted)?p(?:value|val)?|padj|pvalueadj|pvalueadjusted|fdr|qvalue|cellphonepvals)$/.test(key);
}
export function zeroPValue(value, field) {
  return isPValueField(field) && (typeof value==='number' || typeof value==='string') && String(value).trim()!=='' && Number(value)===0;
}
const plain = n => n.type==='text' ? n.value : (n.children || []).map(plain).join('');
function replaceRanges(node, ranges) {
  let offset=0;
  function visit(parent) {
    parent.children=(parent.children || []).flatMap(child=>{
      if(child.type!=='text') {
        if(['code','pre','a'].includes(child.tagName) || child.properties?.['data-raw-p-value'] !== undefined) { offset+=plain(child).length; return [child]; }
        visit(child); return [child];
      }
      const start=offset; offset+=child.value.length;
      const matches=ranges.filter(r=>r.start>=start && r.end<=offset);
      if(!matches.length)return [child];
      const out=[]; let cursor=0;
      for(const match of matches) {
        out.push({type:'text',value:child.value.slice(cursor,match.start-start)});
        out.push({type:'element',tagName:'span',properties:{'data-raw-p-value':child.value.slice(match.start-start,match.end-start),title:'Recorded value: '+child.value.slice(match.start-start,match.end-start)},children:[{type:'text',value:match.value}]});
        cursor=match.end-start;
      }
      out.push({type:'text',value:child.value.slice(cursor)});return out;
    });
  }
  visit(node);
}
function prose(node) {
  const text=plain(node), ranges=[];
  const pattern=/\b((?:(?:adjusted|adj\.?|nominal|raw|unadjusted|BH-adjusted)\s+)?p(?:[ _-]?value)?|p[ _]?adj|FDR)\s*(=|:|is|of)\s*(0(?:\.0+)?(?:[eE][+-]?\d+)?)(?![\deE%]|\.\d)/gi;
  for(const m of text.matchAll(pattern)) {
    const start=m.index+m[0].lastIndexOf(m[3]);
    ranges.push({start,end:start+m[3].length,value:ZERO_P_DISPLAY});
    if(m[2]==='=') {
      const op=m.index+m[0].indexOf('=',m[1].length);
      ranges.push({start:op,end:op+1,value:''});
    }
  }
  replaceRanges(node,ranges.sort((a,b)=>a.start-b.start));
}
export default function rehypeZeroPValues() {
  return tree=>{
    function walk(node, inTable=false) {
      if(node.tagName==='code' || node.tagName==='pre')return;
      if(node.tagName==='table') {
        const rows=[];
        function collect(n){if(n.tagName==='tr')rows.push(n);else(n.children||[]).forEach(collect);}
        collect(node);
        const cells=row=>(row.children||[]).filter(n=>n.tagName==='th'||n.tagName==='td');
        const headers=rows.length?cells(rows[0]).map(plain):[];
        rows.slice(1).forEach(row=>cells(row).forEach((cell,index,all)=>{
          if((isPValueField(headers[index]) || (index>0 && isPValueField(plain(all[0])))) && /^\s*0(?:\.0+)?(?:e[+-]?\d+)?\s*$/i.test(plain(cell))) {
            const text=plain(cell),start=text.search(/\S/);
            replaceRanges(cell,[{start,end:text.trimEnd().length,value:ZERO_P_DISPLAY}]);
          } else prose(cell);
        }));
        return;
      }
      if(['p','li'].includes(node.tagName) && !(node.children||[]).some(n=>['p','ul','ol','table'].includes(n.tagName))) {prose(node);return;}
      (node.children||[]).forEach(child=>walk(child,inTable));
    }
    walk(tree);
    formatFloats(tree);
  };
}

export function formatZeroPProse(value) {
  if(typeof value !== 'string') return value;
  const node={children:[{type:'text',value}]};
  prose(node); return plain(node);
}

// Only numeric measurements are formatted. IDs, URLs, versions, code and raw
// provenance cells remain literal; the original token stays available to CSV.
function formatFloats(node) {
  if (['code','pre','a','th','h1','h2','h3'].includes(node.tagName) || node.properties?.['data-raw-p-value'] !== undefined) return;
  if (node.tagName === 'table') {
    const rows=[];
    const collect=n=>{if(n.tagName==='tr')rows.push(n);else(n.children||[]).forEach(collect);};collect(node);
    const cells=n=>(n.children||[]).filter(c=>['th','td'].includes(c.tagName));
    const headers=rows.length?cells(rows[0]).map(plain):[];
    const literal=/\b(id|identifier|version|release|source|date|coordinate|position|file|accession)\b/i;
    rows.slice(1).forEach(row=>cells(row).forEach((cell,i,all)=>{
      if(!literal.test(headers[i]||'') && !(i>0 && literal.test(plain(all[0])))) formatFloats(cell);
    }));return;
  }
  if ((['p','li','td','span'].includes(node.tagName) || (!node.type && !node.tagName)) && node.children?.some(c=>c.type==='text')) {
    const text=plain(node), ranges=[];
    const pattern=/(?<![\w.:/])[-+−]?(?:\d+(?:\.\d+)?\s*[×x]\s*10(?:\^[-+−]?\d+|[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+)|\d+\.\d+(?:[eE][-+]?\d+)?|\d+[eE][-+]?\d+)(?![\w]|\.\d)/g;
    for(const match of text.matchAll(pattern)) {
      const before=text.slice(0,match.index), token=match[0];
      if(/(?:version|release|build|v)\s*$/i.test(before) || /https?:\/\/\S*$/.test(before)) continue;
      if(/<\s*$/.test(before) && token==='0.01')continue;
      const digits={'⁻':'-','⁺':'+','⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
      const normalized=token.replace(/−/g,'-').replace(/\s*[×x]\s*10\^?/,'e').replace(/[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]/g,c=>digits[c]);
      const n=Number(normalized);
      // A textual number below the numeric range must not become a fake zero.
      if(!Number.isFinite(n) || (n===0 && /[1-9]/.test(token.split(/[eE]/)[0])))continue;
      const value=scientificNumber(n);
      if(value!==token)ranges.push({start:match.index,end:match.index+token.length,value});
    }
    replaceRanges(node,ranges);
  }
  (node.children||[]).filter(c=>c.type!=='text').forEach(formatFloats);
}
export function formatScientificProse(value) {
  if(typeof value!=='string')return value;
  const node={children:[{type:'text',value}]};prose(node);formatFloats(node);return plain(node);
}
