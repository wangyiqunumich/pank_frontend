// Display only: source numbers, calculations and exports retain full precision.
export function scientificNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return String(value);
  const n=Number(value);
  return Number.isFinite(n) ? n.toExponential(3) : String(value);
}
