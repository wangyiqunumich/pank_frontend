import {listEdgeRoutes} from './graphBindings';
import { cccCellLayout } from './cccCellLayout';

import cytoscape from 'cytoscape';
import { applyGraphRoutes, calculateGraphViewport, graphElements, observeGraphViewport, routeStyle, spreadCompactLayout, updateGraphElements } from './graphBindings';

const graph = {
  nodes: ['gene', 'cell'].map((id) => ({ '~id': id, '~labels': [id], '~properties': { name: id } })),
  edges: ['enrichment', 'detection', 'unrouted'].map((id) => ({ '~id': id, '~start': 'gene', '~end': 'cell', '~type': id, '~properties': {} })),
};
const positions = { gene: { x: 0, y: 0 }, cell: { x: 100, y: 0 } };
const routes = {
  enrichment: { route_type: 'bezier', source_port: [5, 0], target_port: [95, 0], control_points: [[30, 20], [70, 20]], label_visible: false },
  detection: { route_type: 'polyline', source_port: [5, 0], target_port: [95, 0], waypoints: [[30, -20], [70, -20]], label_visible: true },
};

test('real Cytoscape attaches parallel edges before applying routed curve styles', () => {
  const { nodes, edges, edgeStyles } = graphElements(graph, positions, routes);
  // An element-creation curve-style bypass reproduces Cytoscape's _private
  // parallelEdges crash. The constructor must receive only graph elements.
  expect(edges.every((edge) => !Object.prototype.hasOwnProperty.call(edge, 'style'))).toBe(true);
  const cy = cytoscape({ headless: true, styleEnabled: true, elements: { nodes, edges }, layout: { name: 'preset' }, style: [{ selector: 'edge', style: { label: 'data(label)', 'curve-style': 'bezier' } }] });
  try {
    expect(() => applyGraphRoutes(cy, edgeStyles)).not.toThrow();
    const enrichment = cy.getElementById('enrichment');
    const detection = cy.getElementById('detection');
    expect(enrichment.source().id()).toBe('gene');
    expect(enrichment.target().id()).toBe('cell');
    expect(enrichment.parallelEdges()).toHaveLength(3);
    expect(enrichment.style('curve-style')).toBe('unbundled-bezier');
    expect(enrichment.style('control-point-weights')).toBe('0.3 0.7');
    expect(enrichment.style('control-point-distances')).toBe('20px 20px');
    expect(enrichment.style('source-endpoint')).toBe('5px 0px');
    expect(enrichment.style('target-endpoint')).toBe('-5px 0px');
    expect(enrichment.style('text-opacity')).toBe('1');
    expect(enrichment.style('text-events')).toBe('yes');
    expect(enrichment.style('label')).toBe('enrichment');
    expect(detection.style('curve-style')).toBe('segments');
    expect(detection.style('segment-distances')).toBe('-20px -20px');
    expect(detection.style('label')).toBe('detection');
    expect(cy.getElementById('unrouted').style('curve-style')).toBe('bezier');
    expect(cy.getElementById('unrouted').style('text-opacity')).toBe('1');
    expect(cy.getElementById('unrouted').style('text-events')).toBe('yes');
    expect(new Set(cy.edges().map((edge) => edge.style('text-margin-y'))).size).toBe(1);
  } finally { cy.destroy(); }
});

test('route bindings retain inverted endpoints and can be reapplied safely', () => {
  const { nodes, edges, edgeStyles } = graphElements(graph, positions, routes, { edgeIsInverted: { enrichment: true } });
  const cy = cytoscape({ headless: true, styleEnabled: true, elements: { nodes, edges }, layout: { name: 'preset' } });
  try {
    applyGraphRoutes(cy, edgeStyles);
    applyGraphRoutes(cy, edgeStyles);
    const edge = cy.getElementById('enrichment');
    expect(edge.source().id()).toBe('cell');
    expect(edge.target().id()).toBe('gene');
    expect(edge.style('source-endpoint')).toBe('-5px 0px');
    expect(edge.style('target-endpoint')).toBe('5px 0px');
    expect(edge.style('control-point-distances')).toBe('-20px -20px');
  } finally { cy.destroy(); }
});

test('visible parallel labels are stable across input ordering and preserve full evidence separately from renderer keys', () => {
  const raw = { source: 'scientific source', id: 'source record id', padj: 0, confidence: false,
    provenance: { file: 'evidence.tsv', version: 'test' }, data_source: 'Measured evidence' };
  const input = { ...graph, edges: graph.edges.map((edge) => ({ ...edge, '~properties': raw })) };
  const before = JSON.stringify(input);
  const first = graphElements(input, positions, routes);
  const reversed = graphElements({ ...input, edges: input.edges.slice().reverse() }, positions, routes);
  first.edges.forEach((edge) => {
    expect(edge.data.evidence_properties).toEqual(raw);
    expect(edge.data.source).toBe('gene');
    expect(edge.data.id).not.toBe(raw.id);
    expect(first.edgeStyles.get(edge.data.id)).toEqual(reversed.edgeStyles.get(edge.data.id));
  });
  expect(JSON.stringify(input)).toBe(before);
});

test('blank display labels fall back to the relationship type', () => {
  const input = { ...graph, edges: [{ ...graph.edges[0], display_label: '   ', '~type': 'GENE_ENRICHED_IN' }] };
  expect(graphElements(input, positions).edges[0].data.label).toBe('GENE ENRICHED IN');
});

// Geometry from the reported three-node CFTR result, without biological rows.
const compactGraph = {
  nodes: ['CFTR', 'ductal', 'MUC5B'].map((id) => ({ '~id': id, '~labels': ['Gene'], '~properties': { name: id } })),
  edges: [{ '~id': 'detected', '~start': 'CFTR', '~end': 'ductal', '~type': 'GENE_DETECTED_IN' },
    { '~id': 'enriched', '~start': 'CFTR', '~end': 'ductal', '~type': 'GENE_ENRICHED_IN' }],
};
const compactPositions = { CFTR: { x: 51.8, y: -26, width: 24.4, height: 16 },
  ductal: { x: 51.8, y: -47.333, width: 49.6, height: 16 }, MUC5B: { x: 51.8, y: -4.667, width: 67.6, height: 16 } };
const compactRoutes = { detected: { source_port: [51.8, -34], target_port: [51.8, -39.333],
  control_points: [[52.467, -35.707], [52.467, -37.626]], route_type: 'bezier', label_visible: false },
enriched: { source_port: [53.467, -34], target_port: [53.467, -39.333],
  control_points: [[59.133, -35.707], [59.133, -37.626]], route_type: 'bezier', label_visible: false } };

function geometryBounds(positions, routes = {}) {
  const points = Object.values(positions).flatMap((p) => [{ x: p.x - (p.width || 40) / 2, y: p.y - (p.height || 16) / 2 },
    { x: p.x + (p.width || 40) / 2, y: p.y + (p.height || 16) / 2 }]);
  Object.values(routes).forEach((route) => (route.control_points || route.waypoints || []).forEach((p) => points.push(Array.isArray(p) ? { x: p[0], y: p[1] } : p)));
  return { x1: Math.min(...points.map((p) => p.x)), x2: Math.max(...points.map((p) => p.x)),
    y1: Math.min(...points.map((p) => p.y)), y2: Math.max(...points.map((p) => p.y)) };
}

test('reported compact CFTR layout gains legible spacing and a fitted 100% baseline without detaching routes', () => {
  const original = JSON.stringify([compactGraph, compactPositions, compactRoutes]);
  const spread = spreadCompactLayout(compactGraph, compactPositions, compactRoutes);
  expect(Math.abs(spread.positions.CFTR.y - spread.positions.ductal.y)).toBeCloseTo(40);
  expect(spread.positions.CFTR.width).toBe(24.4);
  expect(spread.positions.CFTR.x).toBeCloseTo(51.8);
  expect(spread.routes.detected.source_port.y - spread.positions.CFTR.y).toBeCloseTo(-8);
  expect(spread.routes.detected.target_port.y - spread.positions.ductal.y).toBeCloseTo(8);
  const { nodes, edges, edgeStyles } = graphElements(compactGraph, compactPositions, compactRoutes, { spreadCompact: true });
  expect(nodes.map((node) => node.data.id)).toEqual(['CFTR', 'ductal', 'MUC5B']);
  expect(edges.map((edge) => [edge.data.source, edge.data.target])).toEqual([['CFTR', 'ductal'], ['CFTR', 'ductal']]);
  expect(edgeStyles.get('detected')['source-endpoint']).toBe('0px -8px');
  expect(edgeStyles.get('enriched')['control-point-distances'][0]).not.toBe(edgeStyles.get('detected')['control-point-distances'][0]);
  expect(edgeStyles.get('detected')['text-opacity']).toBe(1);
  const viewport = calculateGraphViewport(geometryBounds(spread.positions, spread.routes), { width: 600, height: 630 });
  expect(viewport.zoom).toBe(4);
  expect(6 * viewport.zoom).toBe(24); // Existing 6px node font, unchanged.
  expect(Math.abs(nodes[0].position.y - nodes[1].position.y) * viewport.zoom).toBeCloseTo(160);
  expect(JSON.stringify([compactGraph, compactPositions, compactRoutes])).toBe(original);
  expect(spreadCompactLayout(compactGraph, compactPositions, compactRoutes)).toEqual(spread);
});

test.each([25, 50, 100])('%i-node layouts retain positions/routes and fit panel and fullscreen, including curved route bounds', (count) => {
  const nodes = Array.from({ length: count }, (_, i) => ({ '~id': String(i) }));
  const coords = Object.fromEntries(nodes.map((node, i) => [node['~id'], { x: (i % 10) * 130, y: Math.floor(i / 10) * 90, width: 110, height: 16 }]));
  const curves = { wide: { control_points: [[-200, -150], [1400, 1100]] } };
  expect(spreadCompactLayout({ nodes, edges: [] }, coords, curves)).toEqual({ positions: coords, routes: curves });
  const bounds = geometryBounds(coords, curves);
  for (const size of [{ width: 600, height: 630 }, { width: 1440, height: 800 }]) {
    const viewport = calculateGraphViewport(bounds, size);
    expect(bounds.x1 * viewport.zoom + viewport.pan.x).toBeGreaterThanOrEqual(23.999);
    expect(bounds.x2 * viewport.zoom + viewport.pan.x).toBeLessThanOrEqual(size.width - 83.999);
    expect(bounds.y1 * viewport.zoom + viewport.pan.y).toBeGreaterThanOrEqual(23.999);
    expect(bounds.y2 * viewport.zoom + viewport.pan.y).toBeLessThanOrEqual(size.height - 75.999);
    expect(viewport.minZoom).toBeLessThan(viewport.zoom);
    expect(viewport.zoom).toBeLessThanOrEqual(4);
  }
  expect(calculateGraphViewport(bounds, { width: 600, height: 630 }).zoom).toBeLessThan(0.6);
});

test('already spread layouts and review coordinates remain unchanged', () => {
  expect(spreadCompactLayout(graph, positions, routes)).toEqual({ positions, routes });
  const { nodes } = graphElements(compactGraph, compactPositions, compactRoutes, { spreadCompact: true, review: true });
  expect(nodes[0].position).toEqual(compactPositions.CFTR);
});

test('viewport ignores hidden/invalid panels and caps a single-node fit at the existing maximum zoom', () => {
  expect(calculateGraphViewport({ x1: 0, y1: 0, x2: 20, y2: 16 }, { width: 0, height: 630 })).toBeNull();
  expect(calculateGraphViewport({ x1: NaN, y1: 0, x2: 20, y2: 16 }, { width: 600, height: 630 })).toBeNull();
  expect(calculateGraphViewport({ x1: 0, y1: 0, x2: 20, y2: 16 }, { width: 600, height: 630 }).zoom).toBe(4);
});

test('resize observer waits for visibility, preserves user zoom on size changes, allows explicit fit, and cleans up', () => {
  let size = { width: 0, height: 0 }, callback, frame, destroyed = false, zoom = 1, pan = { x: 0, y: 0 };
  const bounds = { x1: 0, y1: 0, x2: 1000, y2: 400 };
  const cy = { destroyed: () => destroyed, resize: jest.fn(), nodes: () => ({ length: 100 }),
    elements: () => ({ boundingBox: jest.fn(() => bounds) }), width: () => size.width, height: () => size.height,
    zoom: () => zoom, pan: () => pan, minZoom: jest.fn(), maxZoom: jest.fn(), viewport: jest.fn((view) => { zoom = view.zoom; pan = view.pan; }),
    panBy: jest.fn(delta => { pan = { x: pan.x + delta.x, y: pan.y + delta.y }; }) };
  const disconnect = jest.fn();
  const host = { ResizeObserver: jest.fn(function Observer(fn) { callback = fn; this.observe = jest.fn(); this.disconnect = disconnect; }),
    requestAnimationFrame: jest.fn((fn) => { frame = fn; return 1; }), cancelAnimationFrame: jest.fn(),
    addEventListener: jest.fn(), removeEventListener: jest.fn() };
  const onFit = jest.fn();
  const controller = observeGraphViewport(cy, { getBoundingClientRect: () => size }, onFit, host);
  expect(cy.viewport).not.toHaveBeenCalled();
  frame();
  size = { width: 600, height: 630 }; callback(); callback(); frame();
  expect(onFit).toHaveBeenCalledTimes(1);
  expect(zoom).toBeCloseTo(0.492);
  size = { width: 600, height: 260 }; callback(); frame();
  expect(zoom).toBeLessThan(0.492); // Unchanged fit adapts to a shorter fullscreen viewport.
  expect(pan.y + bounds.y1 * zoom).toBeGreaterThanOrEqual(64);
  size = { width: 600, height: 630 }; callback(); frame();
  expect(zoom).toBeCloseTo(0.492);
  zoom = 2; callback(); frame();
  expect(zoom).toBe(2);
  pan = { x: 17, y: 29 }; // User-selected camera, not the fitted center.
  const center = { x: (size.width / 2 - pan.x) / zoom, y: (size.height / 2 - pan.y) / zoom };
  size = { width: 1440, height: 800 }; callback(); frame();
  expect(zoom).toBe(2);
  expect((size.width / 2 - pan.x) / zoom).toBe(center.x);
  expect((size.height / 2 - pan.y) / zoom).toBe(center.y);
  size = { width: 0, height: 0 }; callback(); frame();
  expect(cy.panBy).toHaveBeenCalledTimes(1);
  size = { width: 1440, height: 800 }; callback(); frame();
  expect(cy.panBy).toHaveBeenCalledTimes(1);
  size = { width: 600, height: 630 }; callback(); frame();
  expect(pan).toEqual({ x: 17, y: 29 });
  expect(zoom).toBe(2);
  size = { width: 600, height: 630 }; controller.fit();
  expect(zoom).toBeCloseTo(0.492);
  callback(); const lastFrame = frame; controller.dispose(); destroyed = true; lastFrame();
  expect(onFit).toHaveBeenCalledTimes(4);
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(host.cancelAnimationFrame).toHaveBeenCalledWith(1);
  expect(controller.fit()).toBeNull();
});

test('fullscreen scales a custom camera around the same graph point and restores its zoom on exit', () => {
  const inline = { width: 608, height: 630 }, full = { width: 1108, height: 760 };
  let size = inline, frame;
  const cy = cytoscape({ headless: true, layout: { name: 'preset' }, elements: [
    { data: { id: 'left' }, position: { x: 0, y: 0 } }, { data: { id: 'right' }, position: { x: 1000, y: 0 } },
  ] });
  jest.spyOn(cy, 'width').mockImplementation(() => size.width);
  jest.spyOn(cy, 'height').mockImplementation(() => size.height);
  const onFit = jest.fn();
  const host = { requestAnimationFrame: fn => { frame = fn; return 1; }, cancelAnimationFrame: jest.fn(),
    addEventListener: jest.fn(), removeEventListener: jest.fn() };
  const controller = observeGraphViewport(cy, { getBoundingClientRect: () => size }, onFit, host);
  const center = () => ({ x: (size.width / 2 - cy.pan().x) / cy.zoom(), y: (size.height / 2 - cy.pan().y) / cy.zoom() });
  const move = (fullscreen) => { size = fullscreen ? full : inline; controller.setFullscreen(fullscreen); frame(); };
  try {
    for (const [initial, enlarged] of [[1.2, 2.4], [2.5, 4]]) {
      cy.viewport({ zoom: initial, pan: { x: 17, y: 29 } });
      const originalCenter = center();
      move(true);
      expect(cy.zoom()).toBeCloseTo(enlarged);
      expect(center().x).toBeCloseTo(originalCenter.x);
      expect(center().y).toBeCloseTo(originalCenter.y);
      expect(onFit).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: enlarged }));
      move(false);
      expect(cy.zoom()).toBeCloseTo(initial);
      expect(cy.pan().x).toBeCloseTo(17);
      expect(cy.pan().y).toBeCloseTo(29);
    }
    move(true);
    cy.zoom(3); // A new user zoom supersedes the value limited on entry.
    move(false);
    expect(cy.zoom()).toBeCloseTo(1.5);
  } finally {
    controller.dispose();
    cy.destroy();
  }
});

test('ordered relationship rows preserve full evidence and visible leaf-edge labels', () => {
  const input = { ...graph, nodes: graph.nodes.map(n => ({...n,list_label:'Compact row'})) };
  const listRoutes = { enrichment: {...routes.enrichment,route_type:'polyline',list_leaf_endpoint:'target'} };
  const bound = graphElements(input,positions,listRoutes);
  expect(bound.nodes[0].data.label).toBe('Compact row');
  expect(bound.nodes[0].data.evidence_properties.name).toBe('gene');
  expect(bound.edgeStyles.get('enrichment')['target-label']).toBe('');
  expect(bound.edgeStyles.get('enrichment')['text-events']).toBe('yes');
  const inverted = graphElements(input,positions,listRoutes,{edgeIsInverted:{enrichment:true}});
  expect(inverted.edgeStyles.get('enrichment')['source-label']).toBe('');
});

test('lists retain centered native fit and native wheel zoom', () => {
  let scroll;
  const cy = {destroyed:()=>false,resize:jest.fn(),nodes:()=>({length:100}),
    elements:()=>({boundingBox:()=>({x1:0,y1:0,x2:250,y2:3000})}),width:()=>600,height:()=>630,
    minZoom:jest.fn(),maxZoom:jest.fn(),viewport:jest.fn(),panBy:jest.fn(),userZoomingEnabled:jest.fn()};
  const host={requestAnimationFrame:jest.fn(()=>1),cancelAnimationFrame:jest.fn(),addEventListener:jest.fn(),removeEventListener:jest.fn()};
  const container={getBoundingClientRect:()=>({width:600,height:630}),
    addEventListener:jest.fn((name,fn)=>{scroll=fn;}),removeEventListener:jest.fn()};
  const controller=observeGraphViewport(cy,container,()=>{},host,true);
  expect(cy.viewport).toHaveBeenCalled();
  expect(cy.userZoomingEnabled).not.toHaveBeenCalled();
  expect(container.addEventListener).not.toHaveBeenCalled();
  expect(cy.panBy).not.toHaveBeenCalled();
  controller.dispose();
  expect(container.removeEventListener).not.toHaveBeenCalled();
});

test('incremental graph updates preserve dragged positions, selection, pan and zoom', () => {
  const first = graphElements(graph, positions, routes);
  const cy = cytoscape({ headless: true, styleEnabled: true, elements: { nodes: first.nodes, edges: first.edges }, layout: { name: 'preset' } });
  try {
    const node = cy.getElementById('gene');
    node.position({ x: 400, y: 300 }); node.select();
    cy.zoom(2); cy.pan({ x: 17, y: 29 });
    const revised = graphElements({ ...graph, nodes: [...graph.nodes, { '~id': 'new', '~properties': { name: 'New' } }], edges: graph.edges.slice(0, 1) }, positions);
    updateGraphElements(cy, revised, first);
    expect(cy.getElementById('gene')[0]).toBe(node[0]);
    expect(node.position()).toEqual({ x: 400, y: 300 });
    expect(node.selected()).toBe(true);
    expect(cy.zoom()).toBe(2); expect(cy.pan()).toEqual({ x: 17, y: 29 });
    expect(cy.getElementById('new').nonempty()).toBe(true);
    expect(cy.getElementById('detection').empty()).toBe(true);
  } finally { cy.destroy(); }
});

test('geometry and routes are committed together and later data-only updates preserve them', () => {
  const first = graphElements(graph, positions, routes);
  const cy = cytoscape({ headless: true, styleEnabled: true, elements: { nodes: first.nodes, edges: first.edges }, layout: { name: 'preset', fit: false } });
  try {
    applyGraphRoutes(cy, first.edgeStyles);
    const edge = cy.getElementById('detection');
    const updatedPositions = { ...positions, cell: { x: 200, y: 0, Level: 'Neighbor' } };
    const updatedRoutes = { detection: { route_type: 'polyline', waypoints: [[100, -40]] } };
    const next = graphElements(graph, updatedPositions, updatedRoutes);
    expect(updateGraphElements(cy, next, first)).toBe(true);
    expect(cy.getElementById('cell').position()).toEqual({ x: 200, y: 0 });
    expect(cy.getElementById('cell').data('Level')).toBe('Neighbor');
    expect(edge.style('curve-style')).toBe('segments');
    expect(edge.style('segment-distances')).toBe('-40px');
    expect(edge.style('target-endpoint')).toBe('outside-to-node');
    cy.getElementById('cell').position({ x: 230, y: 10 });
    const metadataOnly = graphElements({ ...graph, nodes: graph.nodes.map(node => ({ ...node, '~properties': { name: node['~id'], count: 5 } })) }, updatedPositions, updatedRoutes);
    expect(updateGraphElements(cy, metadataOnly, next)).toBe(false);
    expect(cy.getElementById('cell').position()).toEqual({ x: 230, y: 10 });
    expect(edge.style('segment-distances')).toBe('-40px');
  } finally { cy.destroy(); }
});

 test('backend profile names cannot bypass registered node presentation styles', () => {
  const ref = {kind:'node',type_id:'Cell',id:'cell'};
  const result = graphElements({nodes:[{'~id':'cell','~labels':['anatomical_structure'],'~properties':{name:'beta cell'},display_type:'Cell',ref}],edges:[]},{},{},{graphInfocard:{nodes:{anatomical_structure:{info_panel:{}},coding_elements:{info_panel:{}}}}});
  expect(result.nodes[0].data.type).toBe('anatomical_structure');
  expect(result.nodes[0].data.viewer_ref).toEqual(ref);
  expect(result.nodes[0].data.label).toBe('beta cell');
 });

test('native quadratic joins ignore legacy label offsets in either direction', () => {
  const native = { ...routes.detection, route_type: 'unbundled-bezier', control_points: [[25, 10], [65, 20]], label_anchor: [50, 25] };
  const a = { x: 0, y: 0 }, b = { x: 100, y: 0 };
  expect(routeStyle(native, a, b)).toMatchObject({
    'curve-style': 'unbundled-bezier', 'control-point-weights': [0.25, 0.65],
    'control-point-distances': [10, 20], 'text-margin-x': 0, 'text-margin-y': 0,
  });
  expect(routeStyle(native, a, b, true)['control-point-distances']).toEqual([-20, -10]);
});

test('CCC layouts reserve the label width along the edge before viewport fitting', () => {
  const result = {
    nodes: ['TIMP3', 'KDR'].map(id => ({'~id': id})),
    edges: [{'~id': 'ccc', '~type': 'CELL_CELL_COMMUNICATION', '~start': 'TIMP3', '~end': 'KDR'}],
  };
  const positions = {TIMP3: {x: 0, y: 20, width: 28, height: 16}, KDR: {x: 40, y: 20, width: 22, height: 16}};
  const {nodes, edges, edgeStyles} = graphElements(result, positions, {}, {spreadCompact:true});
  const freeSpan = nodes[1].position.x - nodes[0].position.x - (28 + 22) / 2;
  expect(freeSpan).toBeGreaterThanOrEqual(21);
  expect(edges[0].data.label).toBe('Cell–cell communication');
  expect(edgeStyles.get('ccc')).toMatchObject({'text-events': 'yes'});
  expect(edgeStyles.get('ccc')).not.toHaveProperty('text-margin-y');
});

test('mixed expression and CCC reuse the exact Cell and reserve one region per ontology ID', () => {
  const ids = ['TIMP3', 'KDR', 'CL_0000115', 'CL_0000169', 'other'];
  const nodes = ids.map(id => ({'~id': id}));
  const expression = ['GENE_DETECTED_IN', 'GENE_ENRICHED_IN', 'MARKER_GENE_OF'].map((type, index) => ({
    '~id': type, '~type': type, '~start': 'KDR', '~end': 'CL_0000115',
  }));
  const ccc = {'~id': 'ccc', '~type': 'LIGAND_RECEPTOR', '~start': 'TIMP3', '~end': 'KDR', ccc_context: {
    sender_cell_id: 'CL_0002410_active', sender_cell_name: 'Active stellate cell',
    receiver_cell_id: 'CL_0000115', receiver_cell_name: 'Endothelial cell',
  }};
  expect(cccCellLayout({ccc_cell_type_scope:true,nodes, edges: expression})).toBeNull();
  const graph = {ccc_cell_type_scope:true,nodes, edges: [ccc, ...expression]};
  const {xy, layout} = cccCellLayout(graph, {other: {x: 14, y: -70}});
  expect(layout.cell_regions.map(region => region.id)).toEqual(['CL_0002410_active', 'CL_0000115']);
  const receiver = layout.cell_regions[1];
  expect(receiver.label).toBe('');
  expect(xy.KDR.x).toBe(receiver.x - receiver.width / 2);
  const sender = layout.cell_regions[0];
  expect(xy.TIMP3.x).toBe(sender.x + sender.width / 2);
  expect(xy.KDR.cellPlacement).toEqual({cellId: receiver.id, placement: 'surface'});
  expect(xy.CL_0000115.cellPlacement).toEqual({cellId: receiver.id, placement: 'inside'});
  expect(xy.CL_0000115.x).toBe(receiver.x);
  expect(xy.CL_0000115.y).toBeGreaterThan(receiver.y);
  expect(xy.CL_0000115.y).toBeLessThan(receiver.y + receiver.height / 2);
  expect(xy.other.y).toBeGreaterThan(receiver.y + receiver.height / 2);
  const bound = graphElements(graph, xy, {}, {cellRegions: layout.cell_regions});
  expect(bound.nodes.filter(node => !node.data.cellRegion).map(node => node.data.id)).toEqual(ids);
  expect(bound.edges.map(edge => edge.data.id)).toEqual(graph.edges.map(edge => edge['~id']));
  expect(bound.edges[0].data.ccc_context).toEqual(ccc.ccc_context);
  const ambiguous = cccCellLayout({ccc_cell_type_scope:true,nodes, edges: [ccc, {...ccc, '~id': 'conflict', ccc_context: {
    ...ccc.ccc_context, receiver_cell_id: 'CL_0000169', receiver_cell_name: 'Another cell',
  }}, ...expression]});
  expect(ambiguous).toBeNull();
});

test('cell dimensions respond to internal content and surface occupancy', () => {
  const ids = ['L1','L2','R','CL_101','CL_102'];
  const nodes = ids.map(id => ({'~id': id}));
  const edge = {'~type':'LIGAND_RECEPTOR','~start':'L1','~end':'R',ccc_context:{
    sender_cell_id:'CL_101',source:'A long name for a sender cell',receiver_cell_id:'CL_102',target:'Receiver'}};
  const region = edges => cccCellLayout({ccc_cell_type_scope:true,nodes,edges}).layout.cell_regions[0];
  const empty = region([edge]);
  expect(region([edge,{'~type':'GENE_DETECTED_IN','~start':'L1','~end':'CL_101'}]).width).toBeGreaterThan(empty.width);
  expect(region([edge,{...edge,'~start':'L2'}]).height).toBeGreaterThan(empty.height);
  expect(region([{...edge,ccc_context:{...edge.ccc_context,source:'A'}}]).width).toBe(empty.width);
});


test('current CCC type enables cell mode only with recorded contexts', () => {
  const nodes = ['L', 'R'].map(id => ({'~id': id}));
  const edge = {'~id':'e','~type':'CELL_CELL_COMMUNICATION','~start':'L','~end':'R'};
  expect(cccCellLayout({ccc_cell_type_scope:true,nodes,edges:[edge]})).toBeNull();
  const contextual = {...edge, ccc_contexts:[{sender_cell_id:'CL_1',source:'Beta',receiver_cell_id:'CL_2',target:'Immune'}]};
  expect(cccCellLayout({ccc_cell_type_scope:true,nodes,edges:[contextual]}).layout.mode).toBe('cell_type_mode');
  expect(cccCellLayout({ccc_cell_type_scope:true,nodes,edges:[{...contextual,'~type':'PHYSICAL_INTERACTION'}]})).toBeNull();
});


test('unrestricted CCC queries keep normal graph mode despite cell context records', () => {
 const graph={ccc_cell_type_scope:false,nodes:[{'~id':'L'},{'~id':'R'}],edges:[{'~id':'e','~type':'CELL_CELL_COMMUNICATION','~start':'L','~end':'R',ccc_context:{sender_cell_id:'CL_1',source:'A',receiver_cell_id:'CL_2',target:'B'}}]};
 expect(cccCellLayout(graph)).toBeNull();
 expect(cccCellLayout({...graph,ccc_cell_type_scope:true}).layout.mode).toBe('cell_type_mode');
});


test('missing or conflicting CCC contexts disable all cell regions', () => {
 const nodes=['L','R','R2'].map(id=>({'~id':id}));
 const edge={'~id':'e','~type':'CELL_CELL_COMMUNICATION','~start':'L','~end':'R',ccc_context:{sender_cell_id:'CL_1',source:'Beta',receiver_cell_id:'CL_2',target:'Immune'}};
 expect(cccCellLayout({ccc_cell_type_scope:true,nodes,edges:[edge,{...edge,'~id':'other','~end':'R2',ccc_context:null}]})).toBeNull();
 expect(cccCellLayout({ccc_cell_type_scope:true,nodes,edges:[edge,{...edge,'~id':'other','~end':'R2',ccc_context:{...edge.ccc_context,receiver_cell_id:'CL_3',target:'Alpha'}}]})).toBeNull();
});


test('release pathway and ontology labels use the existing yellow schema styles without changing evidence identities', () => {
  const graphInfocard = require('./schema/graph_viewer_schema.json');
  const cases = [
    [['Pathway', 'Reactome_pathway'], 'Pathway', 'reactome'],
    [['Ontology', 'KEGG_pathway', 'Pathway'], 'KEGG_pathway', 'kegg'],
    [['Ontology', 'GO_term'], 'GO_term', 'gene_ontology'],
    [['Ontology'], 'Ontology', 'ontology'],
    [['Pathway'], 'Pathway', 'ontology'],
    [['reactome'], 'reactome', 'reactome'],
    [['Coding_element', 'Gene', 'protein_coding'], 'Gene', 'gene'],
    [['anatomical_structure', 'Cell'], 'Cell', 'anatomical_structure'],
  ];
  for (const [labels, display_type, expected] of cases) {
    const ref = {kind:'node', type_id:display_type, id:'record'};
    const input = {nodes:[{'~id':'record','~labels':labels,display_type,ref,'~properties':{name:'record'}}],edges:[]};
    const before = JSON.stringify(input);
    const {data} = graphElements(input, {}, {}, {graphInfocard}).nodes[0];
    expect(data.type).toBe(expected);
    expect(data.raw_labels).toEqual(labels);
    expect(data.viewer_ref).toEqual(ref);
    expect(JSON.stringify(input)).toBe(before);
    if (['reactome','kegg','ontology','gene_ontology'].includes(expected)) expect(graphInfocard.nodes[data.type].node_color).toBe('#FFDE7D');
  }
});

 test('CCC graph JSON requires explicit scope, with unrelated context outside cell regions', () => {
 const nodes=[{'~id':'L'},{'~id':'R'},{'~id':'CL_3'}];
 const edge={'~id':'e','~type':'CELL_CELL_COMMUNICATION','~start':'L','~end':'R',ccc_contexts:[{sender_cell_id:'CL_1',sender_cell_name:'Active stellate',receiver_cell_id:'CL_2',receiver_cell_name:'Endothelial'}]};
 const graph={nodes,edges:[edge,{'~id':'bg','~type':'GENE_DETECTED_IN','~start':'L','~end':'CL_3'}]};
 expect(cccCellLayout(graph)).toBeNull();
 const result=cccCellLayout({...graph,ccc_cell_type_scope:true});
 expect(result.layout.cell_regions.map(c=>c.id)).toEqual(['CL_1','CL_2']);
 expect(result.xy.CL_3.cellPlacement).toBeUndefined();
 expect(result.xy.CL_3.y).toBeGreaterThan(result.xy.L.y);
 });

test('aligned fan-out gets row-local elbows and separate parallel labels',()=>{
 const positions={hub:{x:0,y:0,width:40}};
 const edges=Array.from({length:8},(_,i)=>{positions['n'+i]={x:200,y:i*30-90,width:60};return {'~id':'e'+i,'~start':'hub','~end':'n'+i};});
 edges.push({'~id':'parallel','~start':'hub','~end':'n0'});
 const routes=listEdgeRoutes({edges},positions);
 expect(Object.keys(routes)).toHaveLength(9);
 expect(routes.e1.route_type).toBe('polyline');
 expect(routes.e1.waypoints[1].y).toBe(positions.n1.y);
 expect(routes.e0.list_label_anchor.y).not.toBe(routes.parallel.list_label_anchor.y);
 expect(routes.e1.list_label_anchor.x).toBeGreaterThan(routes.e1.waypoints[1].x);
 expect(routes.e1.list_label_anchor.x).toBeLessThan(routes.e1.target_port.x);
 positions.n1.x=250;
 expect(listEdgeRoutes({edges},positions)).toEqual({});
});

test('ADCY3 fan preserves row order through both bends and splits coloc edges', () => {
  const pos = { ADCY3: {x: 0, y: 0, width: 28}, rs: {x: 350, y: 10} };
  const edges = ['alpha','leukocyte','active','quiescent','T1D','T1D'].map((id,i) => {
    pos[id] = {x: 194, y: (Math.min(i,4)-2)*40, width: [118,42,143,154,96,96][i]};
    return {'~id': i, '~start': i === 1 ? id : 'ADCY3', '~end': i === 1 ? 'ADCY3' : id};
  });
  edges.push({'~id': 6, '~start': 'rs', '~end': 'T1D'});
  const fan = listEdgeRoutes({edges},pos);
  expect(fan[6]).toBeUndefined();
  const curves = edges.slice(0,6).map((e,i) => i === 1 ?
    fan[i].control_points.slice().reverse() : fan[i].control_points);
  for (const bend of [0,1]) {
    expect(new Set(curves.map(c => c[bend].x)).size).toBe(1);
    const ys = curves.map(c => c[bend].y);
    ys.slice(1).forEach((y,i) => expect(y).toBeGreaterThan(ys[i]));
    expect(ys[5]-ys[4]).toBe(12);
  }
});
