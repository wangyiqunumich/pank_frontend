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
      if(child.type!=='text') { visit(child); return [child]; }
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
  };
}

export function formatZeroPProse(value) {
  if(typeof value !== 'string') return value;
  const node={children:[{type:'text',value}]};
  prose(node); return plain(node);
}
