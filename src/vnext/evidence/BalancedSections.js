import React,{useLayoutEffect,useRef} from 'react';
import {balanceSections} from './balanceSections';

export default function BalancedSections({children,divider=false,minColumnWidth=260}) {
  const root=useRef(null);
  useLayoutEffect(()=>{
    const node=root.current;
    if(!node)return undefined;
    const sections=[...node.children].filter(child=>child.classList.contains('xe-card-section'));
    let frame=0,disposed=false;
    const setStyle=(element,key,value)=>{if(element.style[key]!==value)element.style[key]=value;};
    const measure=()=>{
      if(disposed)return;
      const style=getComputedStyle(node),width=node.clientWidth;
      if(!width)return;
      const gap=parseFloat(style.getPropertyValue('--panel-column-gap'))||0;
      const rowGap=parseFloat(style.getPropertyValue('--panel-section-gap'))||0;
      const allowed=Number(style.getPropertyValue('--section-columns'))||1;
      const columns=allowed>1 && sections.length>1 && width>=minColumnWidth*2+gap ? 2 : 1;
      if(node.dataset.columns!==String(columns))node.dataset.columns=String(columns);
      // The column count sets widths first, so heights include the actual text wrapping.
      const layout=balanceSections(sections.map(section=>section.offsetHeight),rowGap,columns);
      layout.placements.forEach(({column,top},index)=>{
        const section=sections[index];
        section.dataset.balancedColumn=String(column);
        setStyle(section,'left',column===0?'0px':`calc(50% + ${gap/2}px)`);
        setStyle(section,'top',`${top}px`);
      });
      setStyle(node,'height',`${layout.height}px`);
    };
    const schedule=()=>{if(!disposed && !frame)frame=requestAnimationFrame(()=>{frame=0;measure();});};
    const observer=new ResizeObserver(schedule);
    observer.observe(node);sections.forEach(section=>observer.observe(section));
    window.addEventListener('resize',schedule);
    document.fonts?.ready.then(schedule);
    measure();
    return ()=>{disposed=true;observer.disconnect();window.removeEventListener('resize',schedule);cancelAnimationFrame(frame);};
  },[children,minColumnWidth]);
  return <div ref={root} className="xe-field-groups" data-layout="balanced_columns" data-column-divider={divider || undefined}>{children}</div>;
}
