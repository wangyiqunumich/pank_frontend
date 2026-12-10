import { placeCurveLabels, curveGeometricCenter } from './curveLabels';

test('CCC label remains on the curve even when every candidate collides', () => {
  const edge = {id:()=> 'e', data:()=> 'CELL_CELL_COMMUNICATION', style:jest.fn(k => typeof k === 'string' ? (k === 'label' ? 'CCC' : 'unbundled-bezier') : undefined),
    controlPoints:()=>[{x:50,y:0}], midpoint:()=>({x:50,y:0}), sourceEndpoint:()=>({x:0,y:0}), targetEndpoint:()=>({x:100,y:0}),
    boundingBox:()=>({w:20,h:8,x1:40,y1:-4,x2:60,y2:4})};
  const cy={headless:()=>false,container:()=>({}), nodes:()=>[{boundingBox:()=>({x1:-100,y1:-100,x2:200,y2:100})}], edges:()=>[edge], batch:f=>f()};
  placeCurveLabels(cy);
  expect(edge.style).toHaveBeenCalledWith({'text-margin-x':0,'text-margin-y':0});
});

const start={x:0,y:0}, end={x:100,y:20}, controls=[{x:10,y:0},{x:10,y:20}];
test('horizontal labels use the horizontal center even with asymmetric control spacing',()=>{
 const p=curveGeometricCenter(start,controls,end);
 expect(p.x).toBeCloseTo(50,8);
 expect(p.y).toBeGreaterThan(0);expect(p.y).toBeLessThanOrEqual(20);
});
test('vertical and reversed edges retain the same geometric point',()=>{
 const swap=p=>({x:p.y,y:p.x});
 const p=curveGeometricCenter(start,controls,end);
 const reverse=curveGeometricCenter(end,[...controls].reverse(),start);
 expect(reverse.x).toBeCloseTo(p.x,8);expect(reverse.y).toBeCloseTo(p.y,8);
 const vertical=curveGeometricCenter(swap(start),controls.map(swap),swap(end));
 expect(vertical.y).toBeCloseTo(50,8);expect(vertical.x).toBeCloseTo(p.y,8);
});
test('a symmetric outer arc stays on its apex and straight edges stay centered',()=>{
 expect(curveGeometricCenter({x:0,y:0},[{x:25,y:-40},{x:75,y:-40}],{x:100,y:0})).toEqual({x:50,y:-40});
 expect(curveGeometricCenter(start,[],end)).toEqual({x:50,y:10});
});
