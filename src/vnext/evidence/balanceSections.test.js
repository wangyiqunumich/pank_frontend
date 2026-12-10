import {balanceSections} from './balanceSections';
const brute=(sizes,gap)=>{
 let best=Infinity;
 for(let mask=1;mask<(1<<sizes.length)-1;mask++){
  const heights=[0,0],counts=[0,0];sizes.forEach((height,index)=>{const col=(mask>>index)&1;heights[col]+=Math.ceil(height)+gap;counts[col]++;});
  best=Math.min(best,Math.abs((heights[0]-gap)-(heights[1]-gap)));
 }
 return best;
};
test('whole-section allocation reaches the closest pixel balance and never leaves the right side empty',()=>{
 const cases=[[280,112,408],[700,20,20],[10,10],[400,400,10,10],[0,0,12],[100.2,50.1,140.8,70.5]];
 let seed=7;
 for(let n=2;n<=8;n++)for(let sample=0;sample<8;sample++)cases.push(Array.from({length:n},()=>{seed=(seed*48271)%2147483647;return 20+seed%800;}));
 for(const sizes of cases){const result=balanceSections(sizes,24,2);
  expect(new Set(result.placements.map(x=>x.column)).size).toBe(2);
  expect(result.placements[0].column).toBe(0);
  expect(Math.abs(result.columnHeights[0]-result.columnHeights[1])).toBe(brute(sizes,24));
  for(const col of [0,1]){let bottom=-24;result.placements.filter(x=>x.column===col).forEach(x=>{expect(x.top).toBe(bottom+24);bottom=x.top+x.height;});}
 }
});
test('empty, single, narrow, resized and unusually large sections stay complete',()=>{
 expect(balanceSections([]).height).toBe(0);
 expect(new Set(balanceSections([0,0],0,2).placements.map(x=>x.column)).size).toBe(2);
 expect(balanceSections([123]).columns).toBe(1);
 const narrow=balanceSections([80,140,60],16,1);expect(narrow.placements.map(x=>x.top)).toEqual([0,96,252]);expect(narrow.height).toBe(312);
 const wide=balanceSections([80,140,60],16,2);expect(wide.height).toBeLessThan(narrow.height);
 expect(balanceSections([180,140,160],16,2).height).toBeGreaterThan(wide.height);
 const many=balanceSections(Array(40).fill(10000),24,2);expect(new Set(many.placements.map(x=>x.column)).size).toBe(2);expect(many.placements).toHaveLength(40);
});
