// Partition whole sections by measured pixel height; retain source order inside each column.
export function balanceSections(heights, gap=24, columns=2) {
  const sizes=heights.map(height=>Math.max(0,Math.ceil(height)));
  const count=sizes.length>1 && columns>1 ? 2 : 1;
  const left=new Set();
  if(count===1)sizes.forEach((_,index)=>left.add(index));
  else {
    const weights=sizes.map(height=>height+gap), total=weights.reduce((a,b)=>a+b,0);
    if(total===0)left.add(0);
    else if(total<=100000 && sizes.length<=32){
      // Anchor the first section on the left for a stable reading start.
      const states=new Map([[weights[0],{index:0,previous:null}]]);
      for(let index=1;index<weights.length;index++)for(const [sum,previous] of [...states]){
        const next=sum+weights[index];
        if(!states.has(next))states.set(next,{index,previous});
      }
      let best=null, error=Infinity;
      for(const [sum,path] of states){
        if(sum===total)continue; // Never leave a column empty when multiple sections exist.
        const difference=Math.abs(total-2*sum);
        if(difference<error){error=difference;best=path;}
      }
      for(let path=best;path;path=path.previous)left.add(path.index);
    } else {
      // Bounded fallback for unusually large records.
      const loads=[weights[0],0];left.add(0);
      weights.map((weight,index)=>({weight,index})).slice(1).sort((a,b)=>b.weight-a.weight).forEach(({weight,index})=>{
        const column=loads[0]<=loads[1]?0:1;loads[column]+=weight;if(column===0)left.add(index);
      });
    }
  }
  const bottoms=[0,0], occupied=[false,false];
  const placements=sizes.map((height,index)=>{
    const column=left.has(index)?0:1, top=bottoms[column];
    bottoms[column]=top+height+gap;occupied[column]=true;
    return {column,top,height};
  });
  const columnHeights=bottoms.map((height,index)=>occupied[index]?height-gap:0);
  return {columns:count,placements,columnHeights,height:Math.max(...columnHeights)};
}
