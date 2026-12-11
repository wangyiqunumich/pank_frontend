// These previews have no manual zoom or pan. Refit when the column changes
// size, including on device rotation.
export default function fitPreviewGraph(cy) {
  const host = cy.container();
  const fit = () => {
    if (cy.destroyed() || !host.clientWidth || !host.clientHeight) return;
    cy.resize();
    cy.fit(undefined, Math.min(32, host.clientWidth * 0.04));
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(host);
  return () => observer.disconnect();
}
