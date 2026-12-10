const EXPRESSION_EDGES = new Set(['GENE_DETECTED_IN', 'GENE_ENRICHED_IN', 'MARKER_GENE_OF']);
const CELL_ID = /^CL[_:]\d+(?:[_:]\w+)?$/;
const BORDER_COLORS = ['#219197', '#5b83ab'];

// Use one region per ontology ID. An existing Cell remains a clickable KG node.
export function cccCellLayout(graph, positions = {}) {
  if (graph?.ccc_cell_type_scope !== true) return null;
  const edges = graph?.edges || [];
  const cccEdges = edges.filter(edge => ['LIGAND_RECEPTOR', 'CELL_CELL_COMMUNICATION'].includes(edge['~type']));
  if (!cccEdges.length) return null;

  // A biological compartment cannot be inferred from partial or ambiguous rows.
  const pairs = new Set();
  for (const edge of cccEdges) {
    const contexts = edge.ccc_contexts || [edge.ccc_context];
    if (!contexts.length || contexts.some(c => !c?.sender_cell_id || !c?.receiver_cell_id)) return null;
    for (const c of contexts) pairs.add(JSON.stringify([c.sender_cell_id, c.receiver_cell_id]));
  }
  if (pairs.size !== 1) return null;
  const nodes = new Map(graph.nodes.map(node => [node['~id'], node]));
  const cells = new Map();
  const assignments = new Map();
  const partners = new Map();
  for (const edge of cccEdges) {
   for (const context of (edge.ccc_contexts || [edge.ccc_context])) {
    if (!context) return null;
    const endpoints = [
      [edge['~start'], context.sender_cell_id, context.sender_cell_name || context.source],
      [edge['~end'], context.receiver_cell_id, context.receiver_cell_name || context.target],
    ];
    for (const [index, [nodeId, id, label]] of endpoints.entries()) {
      if (!id || !label || !nodes.has(nodeId)) return null;
      if (!cells.has(id)) cells.set(id, {label, genes: []});
      if (!assignments.has(nodeId)) assignments.set(nodeId, new Set());
      assignments.get(nodeId).add(id);
      if (!partners.has(nodeId)) partners.set(nodeId, []);
      partners.get(nodeId).push({cell: endpoints[1 - index][1], sender: index === 0});
    }
  }

  }

  for (const [nodeId, matches] of assignments) {
    if (matches.size !== 1) return null;
    cells.get([...matches][0]).genes.push(nodeId);
  }
  for (const edge of edges) {
    if (!EXPRESSION_EDGES.has(edge['~type'])) continue;
    const id = edge['~end'];
    const node = nodes.get(id);
    if (!node || !CELL_ID.test(id)) continue;
    // Other expression contexts stay outside the CCC regions. They do not
    // assign a second cell identity to the communicating molecules.
    if (cells.has(id)) cells.get(id).cellNode = id;
  }

  const xy = {};
  const regions = [];
  const order = new Map([...cells.keys()].map((id, i) => [id, i]));
  const labelWidth = id => {
    const node = nodes.get(id);
    const label = node?.list_label || node?.['~properties']?.name || node?.display_label || id;
    return Math.max(positions[id]?.width || 0, Math.min(55, String(label).length) * 3.6 + 9);
  };
  let right = 0;
  let bottom = 0;
  let previousOverhang = 0;
  for (const [id, {label, genes, cellNode}] of cells) {
    // Retain known cell contexts even when a molecule belongs to several cells.
    // "surface" describes the displayed interaction interface, not an assertion
    // of membrane localization. TODO: import protein localization with provenance.
    const sides = {left: [], right: []};
    for (const gene of genes) {
      const contacts = partners.get(gene);
      const direction = contacts.reduce((sum, contact) => {
        const delta = (order.get(contact.cell) ?? order.get(id)) - order.get(id);
        return sum + (Math.sign(delta) || (contact.sender ? 1 : -1));
      }, 0);
      sides[direction >= 0 ? 'right' : 'left'].push(gene);
    }
    const maxWidth = genes.reduce((max, gene) => Math.max(max, labelWidth(gene)), 0);
    const rows = Math.max(sides.left.length, sides.right.length);
    const insideWidth = cellNode ? labelWidth(cellNode) : 0;
    // Captions wrap independently of the membrane. Reserve body space for
    // actual nodes, with clearance for expression edges and each surface row.
    const width = cellNode
      ? insideWidth + (genes.length ? maxWidth + 42 : 20)
      : 48 + Math.min(maxWidth, 64) * 0.3 + Math.max(0, Math.min(genes.length - 1, 6)) * 4;
    const height = Math.max(cellNode ? 48 : 38, width * 0.59, (rows - 1) * 32 + 34);
    const x = right + previousOverhang + maxWidth / 2 + width / 2;
    const y = 0;
    const place = (node, x, y, placement) => {
      xy[node] = {...positions[node], x, y, cellPlacement: {cellId: id, placement}};
    };
    for (const [side, group] of Object.entries(sides)) {
      group.forEach((gene, i) => {
        const dy = (i - (group.length - 1) / 2) * 24;
        const dx = width / 2 * Math.sqrt(1 - (2 * dy / height) ** 2);
        place(gene, x + (side === 'right' ? dx : -dx), y + dy, 'surface');
      });
    }
    // Keep expression context edges off the central CCC interaction axis.
    if (cellNode) place(cellNode, x, y + height * 0.2, 'inside');
    regions.push({id, label: cellNode ? '' : label, x, y, width, height, captionWidth: width * 0.67,
      border: BORDER_COLORS[regions.length % BORDER_COLORS.length]});
    previousOverhang = maxWidth / 2;
    // Reserve the full horizontal relationship label between surface nodes.
    right = x + width / 2 + 112;
    bottom = Math.max(bottom, y + height / 2);
  }
  if (!regions.length) return null;

  const otherNodes = [...nodes.keys()].filter(id => !(id in xy));
  if (otherNodes.length) {
    const points = otherNodes.map((id, index) => {
      const value = positions[id];
      const x = Array.isArray(value) ? value[0] : value?.x;
      const y = Array.isArray(value) ? value[1] : value?.y;
      return {id, x: Number.isFinite(x) ? x : index * 42, y: Number.isFinite(y) ? y : 0};
    });
    const top = Math.min(...points.map(point => point.y));
    const left = Math.min(...points.map(point => point.x));
    for (const point of points) {
      xy[point.id] = {...positions[point.id], x: point.x - left + 30, y: point.y - top + bottom + 38};
    }
  }
  return {xy, layout: {mode: 'cell_type_mode', cell_regions: regions}};
}

// Project a dragged center back onto its declared surface or inside the region.
// "inside" includes clearance for every corner of the rendered node.
export function constrainCellPosition(placement, point, center, rx, ry, halfWidth, halfHeight) {
  const dx = point.x - center.x, dy = point.y - center.y;
  const radius = Math.hypot(dx / rx, dy / ry);
  if (placement === 'surface') {
    return radius ? {x: center.x + dx / radius, y: center.y + dy / radius}
      : {x: center.x + rx, y: center.y};
  }
  const margin = Math.hypot((halfWidth + 1) / rx, (halfHeight + 1) / ry);
  if (!radius || radius + margin < 1) return point;
  const scale = Math.max(0, 1 - margin) / radius;
  return {x: center.x + dx * scale, y: center.y + dy * scale};
}
