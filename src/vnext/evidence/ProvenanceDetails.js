import React from 'react';
import {presentationText} from './presentationText';
import {provenanceUrls} from './ProvenanceBadges';
import {SourceAndPipeline,documentationGroups} from './PipelineLinks';
import './provenanceDetails.css';

// Display exact selected-object data. No source aliases, version parsing,
// inferred associations between licenses, or neighbor lookup is performed here.
export default function ProvenanceDetails({provenance={},policy,documentation=[],documentPolicy}) {
 const records=(Array.isArray(provenance)?provenance:[provenance]).filter(record=>record && policy.fields.some(field=>record[field.key]!=null && record[field.key]!==''));
 if(!records.length)return null;
 const hasDocuments=documentationGroups(documentation,documentPolicy).length>0;
 return <section className={`xe-full-provenance${hasDocuments ? ' xe-full-provenance--joined' : ''}`} aria-label={policy.title}>
   <div className="xe-provenance-content">
   <h3>{policy.title}</h3>
   {records.filter(Boolean).map((record,index)=><dl key={index}>
     {policy.fields.map(field=>{
       const value=record[field.key];
       if(value==null || value==='')return null;
       const values=Array.isArray(value)?value:[value];
       const urls=field.kind==='url'?provenanceUrls(value):[];
       return <div key={field.key}><dt>{field.label}</dt><dd>{urls.length
         ? urls.map(url=><a key={url} href={url} target="_blank" rel="noopener noreferrer">{url}</a>)
         : values.map((v,i)=><span key={i}>{presentationText(String(v),undefined,field.key)}</span>)}</dd></div>;
     })}
   </dl>)}
   </div>
   {hasDocuments && <SourceAndPipeline records={documentation} policy={documentPolicy}/>}
 </section>;
}
