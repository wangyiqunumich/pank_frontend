import React from 'react';
import {usePanelSchema} from './panelSchema';
import {GraphPanelSymbol} from '../GraphInfoPanel';
import './publicId.css';
import {presentationText} from './presentationText';
// Resolve raw accessions before presentation changes (e.g. underscore spacing).
export function publicIdHref(value,field,policy) {
 if (typeof value !== 'string' && typeof value !== 'number') return null;
 for (const rule of policy?.public_id_links?.rules || []) {
  if(rule.fields && !rule.fields.includes(field))continue;
  const pattern=new RegExp(rule.pattern); const raw=String(value);
  if(!pattern.test(raw))continue;
  let token=rule.replacement ? raw.replace(pattern,rule.replacement) : raw;
  if(rule.tokens){if(!Object.hasOwn(rule.tokens,token))continue;token=rule.tokens[token];}
  const href=rule.url.replace('{record}',encodeURIComponent(token));
  try {if(new URL(href).protocol==='https:')return href;}catch(_){}
 }
 return null;
}
export function PublicId({value,field='id',children}) {
 const policy=usePanelSchema();
 if(Array.isArray(value)) return <span className="kg-value kg-value-tokens">{value.map((v,i)=><span key={i} className="kg-value-token"><PublicId value={v} field={field}>{Array.isArray(children)?children[i]:presentationText(v,policy,field)}</PublicId></span>)}</span>;
 const href=publicIdHref(value,field,policy);
 const label=children ?? presentationText(value,policy,field);
 return href ? <a className="xe-public-id" href={href} title={href} target="_blank" rel="noopener noreferrer" style={{textDecoration:'underline',textUnderlineOffset:'3px',overflowWrap:'anywhere'}}>{label}<GraphPanelSymbol name="open_in_new"/></a> : <>{label}</>;
}
