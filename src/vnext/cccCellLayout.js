const EXPRESSION_EDGES = new Set(['GENE_DETECTED_IN', 'GENE_ENRICHED_IN', 'MARKER_GENE_OF']);
const CELL_ID = /^CL[_:]\d+(?:[_:]\w+)?$/;
const BORDER_COLORS = ['#219197', '#5b83ab'];

// Use one region per ontology ID. An existing Cell remains a clickable KG node.
export function cccCellLayout(graph, positions = {}) {
  const edges = graph?.edges || [];
  const cccEdges = edges.filter(edge => edge['~type'] === 'LIGAND_RECEPTOR');
  if (!cccEdges.length) return null;

  const nodes = new Map(graph.nodes.map(node => [node['~id'], node]));
  const cells = new Map();
  const assignments = new Map();
  const partners = new Map();
  for (const edge of cccEdges) {
    const context = edge.ccc_context;
    if (!context) continue;
    const endpoints = [
      [edge['~start'], context.sender_cell_id, context.sender_cell_name || context.source],
      [edge['~end'], context.receiver_cell_id, context.receiver_cell_name || context.target],
    ];
    for (const [index, [nodeId, id, label]] of endpoints.entries()) {
      if (!id || !label || !nodes.has(nodeId)) continue;
      if (!cells.has(id)) cells.set(id, {label, genes: []});
      if (!assignments.has(nodeId)) assignments.set(nodeId, new Set());
      assignments.get(nodeId).add(id);
      if (!partners.has(nodeId)) partners.set(nodeId, []);
      partners.get(nodeId).push({cell: endpoints[1 - index][1], sender: index === 0});
    }
  }

  for (const [nodeId, matches] of assignments) {
    if (matches.size === 1) cells.get([...matches][0]).genes.push(nodeId);
  }
  for (const edge of edges) {
    if (!EXPRESSION_EDGES.has(edge['~type'])) continue;
    const id = edge['~end'];
    const node = nodes.get(id);
    if (!node || !CELL_ID.test(id)) continue;
    const label = node['~properties']?.name || node.display_label || id;
    if (!cells.has(id)) cells.set(id, {label, genes: []});
    cells.get(id).cellNode = id;
  }

  const xy = {};
  const regions = [];
  const order = new Map([...cells.keys()].map((id, i) => [id, i]));
  const labelWidth = id => {
    const node = nodes.get(id);
    const label = node?.list_label || node?.['~properties']?.name || node?.display_label || id;
    return Math.min(55, String(label).length) * 6 + 12;
  };
  let right = 0;
  let bottom = 0;
  let previousOverhang = 0;
  for (const [id, {label, genes, cellNode}] of cells) {
    if (!genes.length && !cellNode) continue;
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
    const width = Math.max(90, cellNode ? labelWidth(cellNode) * 1.35 : label.length * 3.8 + 18,
      (cellNode ? labelWidth(cellNode) : 0) + maxWidth + 32);
    const rows = Math.max(sides.left.length, sides.right.length);
    const height = Math.max(62, rows * 30 + 20);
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
    if (cellNode) place(cellNode, x, y, 'inside');
    regions.push({id, label: cellNode ? '' : label, x, y, width, height,
      border: BORDER_COLORS[regions.length % BORDER_COLORS.length]});
    previousOverhang = maxWidth / 2;
    right = x + width / 2 + 34;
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
