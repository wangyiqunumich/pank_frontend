// Display only: source numbers, calculations and exports retain full precision.
const superscript = value => String(value).replace(/./g, c => ({'-':'⁻','+':'⁺','0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'}[c] || c));
export function scientificNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return String(value);
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  if (n === 0) return '0';
  // Keep short ordinary numbers, including five-digit integers, without e notation.
  const original = String(n);
  if (!/e/i.test(original) && original.replace(/[^0-9]/g, '').length <= 5) return original;
  const rounded = Number(n.toPrecision(4));
  const decimal = String(rounded);
  if (!/e/i.test(decimal) && decimal.replace(/[^0-9]/g, '').length <= 5) return decimal;
  const [mantissa, exponent] = n.toExponential(3).split('e');
  return `${Number(mantissa)} × 10${superscript(Number(exponent))}`;
}
