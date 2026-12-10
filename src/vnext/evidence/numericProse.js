import {formatZeroPProse} from '../pValueDisplay';
import {formatCardNumber} from './CardValue';

// Display only; the original annotation remains the tooltip/export value.
export function formatNumericProse(value, field, policy) {
  value=formatZeroPProse(value);
  const rule=policy.numeric_prose;
  if(typeof value !== 'string' || !rule?.fields?.includes(field))return value;
  if(/^[\[{]/.test(value.trim()))return value; // Parse structured annotations first.
  return value.split(/(https?:\/\/[^\s<>]+)/g).map(part=>{
    if(/^https?:\/\//.test(part))return part;
    return part.replace(/(^|[\s=(<>;,])([-+]?(?:\d+\.\d+|\d+(?:\.\d+)?[eE][-+]?\d+))(?=$|[\s%),;<>])/g,
      (match,prefix,token,offset)=>{
        if(/(?:version|release|build|v)\s*$/i.test(part.slice(0,offset)))return match;
        return prefix+formatCardNumber(Number(token),policy.layout);
      });
  }).join('');
}
