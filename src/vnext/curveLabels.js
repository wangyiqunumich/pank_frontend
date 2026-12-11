// Center text by the edge's dominant visual axis, not path length or control count.
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const at = (a, c, b, t) => ({
  x: (1-t)**2*a.x + 2*t*(1-t)*c.x + t*t*b.x,
  y: (1-t)**2*a.y + 2*t*(1-t)*c.y + t*t*b.y,
});

export function curveGeometricCenter(start, controls, end) {
  if (!controls?.length) return middle(start, end);
  const axis = Math.abs(end.x-start.x) >= Math.abs(end.y-start.y) ? 'x' : 'y';
  const target = (start[axis]+end[axis])/2;
  const candidates = [];
  controls.forEach((c,i) => {
    const a = i ? middle(controls[i-1],c) : start;
    const b = i+1 < controls.length ? middle(c,controls[i+1]) : end;
    const A = a[axis]-2*c[axis]+b[axis], B = 2*(c[axis]-a[axis]), C = a[axis]-target;
    let roots;
    if (Math.abs(A)<1e-9) roots = Math.abs(B)<1e-9 ? (Math.abs(C)<1e-9 ? [.5] : []) : [-C/B];
    else {
      const d = B*B-4*A*C;
      roots = d < -1e-9 ? [] : [(-B+Math.sqrt(Math.max(0,d)))/(2*A),(-B-Math.sqrt(Math.max(0,d)))/(2*A)];
    }
    roots.filter(t=>t>=-1e-9 && t<=1+1e-9).forEach(t=>{
      t=Math.max(0,Math.min(1,t));
      candidates.push({point:at(a,c,b,t),distance:Math.abs((i+t)/controls.length-.5)});
    });
  });
  candidates.sort((a,b)=>a.distance-b.distance);
  return candidates[0]?.point || middle(start,end);
}

export function placeCurveLabels(cy) {
  if (cy.headless() || !cy.container()) return;
  const placements = [];
  for (const edge of cy.edges().filter(e=>e.style('label'))) {
    const mid = edge.midpoint(), start = edge.sourceEndpoint(), end = edge.targetEndpoint();
    if (![mid,start,end].every(p=>p && Number.isFinite(p.x) && Number.isFinite(p.y))) continue;
    const controls = edge.controlPoints();
    const anchor = edge.data('layout_label_anchor');
    const center = edge.style('curve-style') === 'segments' && anchor ? anchor : controls?.length ? curveGeometricCenter(start,controls,end) : mid;
    placements.push([edge,center.x-mid.x,center.y-mid.y]);
  }
  // Never shift labels away from the edge to resolve collisions: the edge itself
  // owns the label position, including reversed and vertical relationships.
  cy.batch(()=>placements.forEach(([edge,x,y])=>edge.style({'text-margin-x':x,'text-margin-y':y})));
}
