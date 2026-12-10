import {zeroPValue, ZERO_P_DISPLAY} from './pValueDisplay';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import BrowserToolbar from './BrowserToolbar';
import './QtlInteractivePlot.css';

const EMPTY_RECORDS = [];
const COLORS = ['#1E9197', '#67CEB0', '#FFED2B', '#E8542B'];
const TRACKS = [
  { key: 'nominal_p', label: '−log₁₀(P)', value: row => -Math.log10(row.nominal_p) },
  { key: 'pip', label: 'PIP', value: row => row.pip },
  { key: 'lbf', label: 'LBF', value: row => row.lbf },
];
export function formatQtlValue(value) {
  if (!Number.isFinite(value)) return 'Unavailable';
  return value !== 0 && (Math.abs(value) < .001 || Math.abs(value) >= 10000)
    ? value.toExponential(3) : Number(value.toPrecision(5)).toString();
}
export function ldColor(value, low, high) {
  if (!Number.isFinite(value)) return '#94a3b8';
  const t = high > low ? Math.max(0, Math.min(1, (value-low)/(high-low))) : 0;
  const scaled = t*3, index = Math.min(2, Math.floor(scaled)), fraction = scaled-index;
  const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  const a = rgb(COLORS[index]), b = rgb(COLORS[index+1]);
  return `rgb(${a.map((v,i) => Math.round(v+(b[i]-v)*fraction)).join(',')})`;
}
export function qtlGeometry(records, width, height) {
  const left=68, right=width-76, top=58, bottom=height-64, gap=30;
  const panel=(bottom-top-2*gap)/3;
  const x=index => records.length===1 ? (left+right)/2 : left+7+index*(right-left-14)/(records.length-1);
  const tracks=TRACKS.map((track,index) => {
    const values=records.map(track.value), minimum=Math.min(...values), maximum=Math.max(...values);
    const padding=(maximum-minimum)*.08 || Math.max(Math.abs(maximum)*.08,.05);
    const low=track.key==='lbf'?minimum-padding:Math.max(0,minimum-padding), high=maximum+padding;
    const yTop=top+index*(panel+gap), yBottom=yTop+panel;
    return {...track,low,high,yTop,yBottom,y:value=>yBottom-6-(value-low)/(high-low)*(panel-12)};
  });
  const tickCount=Math.max(2,Math.min(records.length,Math.floor((right-left)/85)+1));
  const ticks=[...new Set(Array.from({length:tickCount},(_,i)=>Math.round(i*(records.length-1)/(tickCount-1))))];
  return {left,right,top,bottom,x,tracks,ticks};
}

export default function QtlInteractivePlot({ facts, title, fullscreen, onFullscreen }) {
  const host=useRef(null), svg=useRef(null);
  const [size,setSize]=useState({width:600,height:460}), [active,setActive]=useState(null);
  const records=facts.records || EMPTY_RECORDS;
  useLayoutEffect(()=>{
    const measure=()=>{
      const el=host.current;
      if(el?.clientWidth && el?.clientHeight) setSize({width:Math.max(300,el.clientWidth),height:Math.max(420,el.clientHeight)});
    };
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    observer?.observe(host.current);window.addEventListener('resize',measure);measure();
    return ()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
  },[]);
  const geometry=useMemo(()=>qtlGeometry(records,size.width,size.height),[records,size]);
  const ld=records.map(row=>row.ld_r2).filter(Number.isFinite);
  const low=ld.length?Math.min(...ld):0, high=ld.length?Math.max(...ld):1;
  const lead=records.findIndex(row=>row.snp===facts.lead_snp);
  const color=row=>ldColor(row.ld_r2,low,high);
  const selected=active===null?null:records[active];
  const download=()=>{
    const clone=svg.current.cloneNode(true);
    clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml'}));
    const a=document.createElement('a');a.href=url;a.download='PanKgraph-QTL.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if(!records.length)return <p role="status" className="browser-source">No SNP values are available for this set.</p>;
  const {left,right,bottom,x,tracks,ticks}=geometry;
  return <div ref={host} className="qtl-interactive-plot">
    <svg ref={svg} width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-label={title} tabIndex={0}
      onMouseLeave={()=>setActive(null)} onBlur={()=>setActive(null)} onFocus={()=>setActive(lead>=0?lead:0)}
      onKeyDown={event=>{
        if(event.key==='Escape'){setActive(null);return;}
        if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
          event.preventDefault();setActive(index=>event.key==='Home'?0:event.key==='End'?records.length-1:Math.max(0,Math.min(records.length-1,(index??0)+(event.key==='ArrowLeft'?-1:1))));
        }
      }} style={{fontFamily:'Inter, system-ui, sans-serif',fontSize:11,background:'#fff'}}>
      <title>{title}</title><desc>Three aligned tracks in original SNP order. Hover a point, or focus the plot and use left and right arrows, to inspect its SNP and source values.</desc>
      <text x={left} y={18} fill="#475569">LD R² to lead SNP</text>
      {Array.from({length:60},(_,i)=><rect key={i} x={left+i*2} y={25} width={2.1} height={7} fill={ldColor(low+(high-low)*i/59,low,high)}/>)}
      <text x={left+126} y={32} fill="#64748b">{ld.length?`${formatQtlValue(low)} – ${formatQtlValue(high)}`:'Unavailable'}</text>
      {tracks.map(track=><g key={track.key}>
        <text x={12} y={track.yTop-8} fill="#334155" fontWeight="600">{track.label}</text>
        {[0,.5,1].map(fraction=>{
          const value=track.low+(track.high-track.low)*fraction, y=track.y(value);
          return <g key={fraction}><line x1={left} x2={right} y1={y} y2={y} stroke="#e8edf2"/><text x={left-9} y={y+4} textAnchor="end" fill="#64748b">{formatQtlValue(value)}</text></g>;
        })}
        <line x1={left} x2={left} y1={track.yTop} y2={track.yBottom} stroke="#94a3b8"/>
        <line x1={left} x2={right} y1={track.yBottom} y2={track.yBottom} stroke="#94a3b8"/>
        {lead>=0&&<line x1={x(lead)} x2={x(lead)} y1={track.yTop} y2={track.yBottom} stroke="#dc2626" strokeDasharray="5 4"/>}
        {active!==null&&<line x1={x(active)} x2={x(active)} y1={track.yTop} y2={track.yBottom} stroke="#64748b" strokeDasharray="2 3"/>}
        {records.map((row,index)=><circle key={index} data-snp={row.snp} cx={x(index)} cy={track.y(track.value(row))} r={active===index?5:3.5} fill={color(row)} stroke={active===index?'#334155':'transparent'} strokeWidth={active===index?1:5}
          onMouseEnter={()=>setActive(index)} onClick={()=>setActive(index)}><title>{row.snp}: {track.label} {formatQtlValue(track.value(row))}</title></circle>)}
      </g>)}
      {records.map((row,index)=><rect key={index} x={records.length===1?left:left+index*(right-left)/records.length} y={bottom+8} width={(right-left)/records.length+.1} height={6} fill={color(row)}/>)}
      {ticks.map(index=><text key={index} x={x(index)} y={bottom+30} textAnchor="middle" fill="#64748b">{index+1}</text>)}
      <text x={(left+right)/2} y={size.height-10} textAnchor="middle" fill="#64748b">SNP order (not genomic distance)</text>
    </svg>
    {selected&&<div className="qtl-snp-tooltip" role="tooltip" style={{left:Math.max(8,Math.min(x(active)-100,size.width-240)),top:34}}>
      <strong>{selected.snp}{selected.snp===facts.lead_snp?' · Lead SNP':''}</strong>
      <dl><dt>Nominal P</dt><dd>{zeroPValue(selected.nominal_p, 'nominal_p') ? ZERO_P_DISPLAY : formatQtlValue(selected.nominal_p)}</dd><dt>−log₁₀(P)</dt><dd>{formatQtlValue(-Math.log10(selected.nominal_p))}</dd><dt>PIP</dt><dd>{formatQtlValue(selected.pip)}</dd><dt>LBF</dt><dd>{formatQtlValue(selected.lbf)}</dd><dt>LD R²</dt><dd>{formatQtlValue(selected.ld_r2)}</dd></dl>
    </div>}
    <BrowserToolbar visibleActions={['fullscreen','download']} fullscreen={fullscreen} onFullscreen={onFullscreen} onDownload={download}/>
  </div>;
}
