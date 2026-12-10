import {formatZeroPProse, formatScientificProse} from '../pValueDisplay';

// Display only. Identifiers and unregistered annotation fields remain literal.
export function formatNumericProse(value, field, policy) {
  if(typeof value !== 'string')return value;
  if(/^[\[{]/.test(value.trim()))return value;
  return policy.numeric_prose?.fields?.includes(field) ? formatScientificProse(value) : formatZeroPProse(value);
}
