import {formatCardNumber} from './CardValue';
import {createContext} from 'react';
export const EvidenceRequestContext=createContext(async()=>{throw new Error('Evidence service unavailable');});
export function valueText(value, format = 'value') {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  if (value === false) return 'False';
  if (value === true) return 'True';
  if (Array.isArray(value)) return value.length ? value.join(' · ') : 'Not recorded';
  if (typeof value === 'number') {
    if (value === 0) return '0';
    return Number.isInteger(value) ? value.toLocaleString('en-US') : formatCardNumber(value);
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
