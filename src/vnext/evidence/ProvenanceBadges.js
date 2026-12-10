import React from 'react';
import {presentationText} from './presentationText';
import {GraphPanelSymbol} from '../GraphInfoPanel';
import {panelSchema} from './panelSchema';
import {safeSourceUrl,sourcePageUrl} from './tableDownloads';
import './provenanceBadges.css';

// Split only explicit URL-list separators, never arbitrary punctuation in a URL.
export function provenanceUrls(value) {
 const values=Array.isArray(value) ? value : [value];
 return [...new Set(values.flatMap(item=>typeof item==='string' ? item.split(/;(?=https?:\/\/)|[\r\n]+/) : [])
   .map(item=>item.trim()).filter(item=>!/[\s;]/.test(item)).map(safeSourceUrl).filter(Boolean))];
}

// The stored simple AND expression and ordered URL list are paired only when
// cardinality agrees. Complex SPDX expressions and ambiguous lists stay intact.
export function provenanceTerms(license, value) {
 const terms=typeof license==='string' ? license.split(' AND ') : [];
 const raw=Array.isArray(value) ? value : typeof value==='string' ? value.split(/;(?=https?:\/\/)|[\r\n]+/) : [];
 const urls=raw.map(url=>safeSourceUrl(String(url).trim()));
 if(terms.length>1 && terms.length===urls.length && urls.every(Boolean) && terms.every(term=>/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(term)))
   return terms.map((term,index)=>({license:term,urls:[urls[index]]}));
 return [{license,urls:provenanceUrls(value)}];
}

function Badge({kind,children,urls=[],title}) {
 const className=`xe-footer-${kind}`;
 if(urls.length===1)return <a className={className} href={urls[0]} title={title} target="_blank" rel="noopener noreferrer">
   {children}<GraphPanelSymbol name="open_in_new"/>
 </a>;
 return <span className={className} title={title}>{children}{urls.map((href,index)=><a key={href} href={href}
   title={href} aria-label={`${kind === 'license' ? 'License terms' : 'Source'} ${index+1}: ${new URL(href).hostname}`}
   target="_blank" rel="noopener noreferrer"><GraphPanelSymbol name="open_in_new"/>{urls.length>1 && <span>{index+1}</span>}</a>)}</span>;
}

export default function ProvenanceBadges({provenance={},schema={},className='',sourceLinks}) {
 const policy=panelSchema(schema).footer;
 const fields=new Set(policy.fields.map(field=>field.key));
 const showSourceLink=policy.fields.some(field=>field.kind==='source_link');
 const records=(Array.isArray(provenance)?provenance:[provenance]).filter(Boolean);
 const groups=new Map();
 // Keep distinct source URLs and license terms together; never zip unrelated lists.
 for(const record of records){
   const key=JSON.stringify([record.data_source,record.data_source_url,record.license,record.license_url]);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(record);
 }
 const seenSources=new Set();
 const sections=[...groups].map(([key,group])=>{
   const record=group[0];
   const source=fields.has('data_source') && record.data_source;
   const versions=fields.has('data_version') ? [...new Set(group.map(r=>r.data_version).filter(v=>v!=null && v!==''))] : [];
   const rawVersions=fields.has('data_version') ? [...new Set(group.map(r=>r.data_version_raw ?? r.data_version).filter(v=>v!=null && v!==''))] : [];
   const sourceUrls=showSourceLink ? [...new Set(provenanceUrls(record.data_source_url).map(href=>schema.display_policy?.provenance_mode==='stored' ? href : sourcePageUrl({href},schema)).filter(Boolean))] : [];
   sourceUrls.forEach(href=>seenSources.add(href));
   const license=fields.has('license') && record.license;
   const terms=license ? provenanceTerms(license,record.license_url) : [];
   if(!source && !versions.length && !license)return null;
   return <div className="xe-footer-group" key={key}>
     {(source || versions.length>0) && <Badge kind="source" urls={sourceUrls}
       title={presentationText([source,rawVersions.join(', '),record.data_source_url].filter(Boolean).join(' · '),panelSchema(schema))}>
       <GraphPanelSymbol name="database"/>{source && <strong>{presentationText(source,panelSchema(schema),'data_source')}</strong>}
       {versions.length>0 && <span className="xe-footer-version">{presentationText(versions.join(', '),panelSchema(schema))}</span>}
     </Badge>}
     {terms.map((term,index)=><Badge key={`${term.license}:${index}`} kind="license" urls={term.urls} title={presentationText(term.license,panelSchema(schema))}><span title={presentationText(term.license,panelSchema(schema))}>{presentationText(policy.license_labels?.[term.license] || term.license,panelSchema(schema))}</span></Badge>)}
   </div>;
 }).filter(Boolean);
 const extraLinks=[];
 if(showSourceLink)for(const [url,label] of sourceLinks || []){
   const href=sourcePageUrl({href:url},schema);
   if(!href || seenSources.has(href))continue;
   seenSources.add(href);
   extraLinks.push(<Badge key={href} kind="source" urls={[href]} title={url}>
     <GraphPanelSymbol name="database"/><strong>{label || new URL(href).hostname}</strong>
   </Badge>);
 }
 if(!sections.length && !extraLinks.length)return null;
 return <footer className={`xe-provenance xe-production-footer xe-record-footer xe-linked-badges ${className}`.trim()}>
   {sections}{extraLinks}
 </footer>;
}
