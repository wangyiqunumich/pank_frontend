import React,{useLayoutEffect,useRef,useState} from 'react';
import GitHubIcon from '@mui/icons-material/GitHub';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import LinkIcon from '@mui/icons-material/Link';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import {ReactComponent as ExternalLinkIcon} from '../../image/panel-icons/external-link.svg';
import {usePanelSchema} from './panelSchema';
import './pipelineLinks.css';

export const pipelineFieldKeys = policy => (policy?.pipeline_links?.groups || []).map(group => group.field);
export function pipelineGroups(records, policy) {
  return (policy?.pipeline_links?.groups || []).map(group => {
    const urls = new Set();
    for (const row of records || []) {
      // Native arrays only: never parse an internal pointer or invent a link.
      if (!Array.isArray(row?.[group.field])) continue;
      for (const href of row[group.field]) {
        if (typeof href !== 'string' || !/^https?:\/\//i.test(href)) continue;
        try {
          const parsed = new URL(href);
          if (!parsed.hostname || parsed.username || parsed.password) continue;
          urls.add(href);
        } catch (_) { /* Invalid URL has no clickable rendering. */ }
      }
    }
    return {...group, urls:[...urls]};
  }).filter(group => group.urls.length);
}

export const citationGroups = (records, policy) => pipelineGroups(records, {pipeline_links:{groups:policy?.citation_links?.groups || []}});
export const documentationFieldKeys = policy => [...pipelineFieldKeys(policy), ...(policy?.citation_links?.groups || []).map(group=>group.field)];
export const documentationGroups = (records, policy) => [...pipelineGroups(records,policy), ...citationGroups(records,policy)];

export function CitationLinks({records=[],policy}) {
 const groups=citationGroups(records,policy);
 if (!groups.length) return null;
 return <div className="xe-citation-links">{groups.map(group=><section key={group.field} data-citation-field={group.field} aria-label={group.label}>
  <h3>{group.label}</h3><div className="xe-pipeline-icons">{group.urls.map(href=><a key={href} href={href} target="_blank" rel="noopener noreferrer" className="xe-pipeline-link" title={href} aria-label={`${group.label}: ${href}`}><ArticleOutlinedIcon aria-hidden="true"/><ExternalLinkIcon className="xe-pipeline-open" aria-hidden="true"/></a>)}</div>
 </section>)}</div>;
}

export function SourceAndPipeline({children,records,policy}) {
 const root=useRef(null),[layout,setLayout]=useState('inline');
 useLayoutEffect(()=>{
  const node=root.current;
  if(!node)return undefined;
  const measure=()=>{
   if(!node.clientWidth)return;
   const previous=node.dataset.layout;
   node.dataset.layout='inline';
   const available=node.clientWidth;
   const needed=node.scrollWidth;
   node.dataset.layout=previous;
   setLayout(needed>available+1 ? 'grouped' : 'inline');
  };
  measure();
  const observer=typeof ResizeObserver==='undefined' ? null : new ResizeObserver(measure);
  observer?.observe(node);
  window.addEventListener('resize',measure);
  let active=true;
  document.fonts?.ready.then(()=>{if(active)measure();});
  return ()=>{active=false;observer?.disconnect();window.removeEventListener('resize',measure);};
 },[children,records,policy]);
 const blocks={pipeline:<PipelineLinks records={records} policy={policy}/>,citation:<CitationLinks records={records} policy={policy}/>};
 return <div ref={root} className="xe-source-and-pipeline" data-layout={layout}>
  {children && <div className="xe-source-group"><div className="xe-source-group-label">Source &amp; license</div><div className="xe-source-content">{children}</div></div>}
  <div className="xe-document-groups">{(policy?.pipeline_links?.section_order || ['source','pipeline','citation']).filter(key=>key!=='source').map(key=><React.Fragment key={key}>{blocks[key]}</React.Fragment>)}</div>
 </div>;
}

export default function PipelineLinks({records=[], policy:provided}) {
  const context=usePanelSchema(), policy=provided || context;
  const groups=pipelineGroups(records,policy);
  if (!groups.length) return null;
  return <div className="xe-pipeline-links">{groups.map(group =>
    <section key={group.field} data-pipeline-field={group.field} aria-label={group.label}>
      <h3>{group.label}</h3><div className="xe-pipeline-icons">{group.urls.map(href => {
        const url=new URL(href);
        const kind=/\.pdf$/i.test(url.pathname) ? 'PDF' : url.hostname==='github.com' ? 'GitHub' : 'Link';
        const Icon=kind==='PDF' ? PictureAsPdfOutlinedIcon : kind==='GitHub' ? GitHubIcon : LinkIcon;
        return <a key={href} href={href} target="_blank" rel="noopener noreferrer"
          className="xe-pipeline-link" title={href} aria-label={`${group.label}: ${kind} — ${href}`}>
          <Icon aria-hidden="true"/><ExternalLinkIcon className="xe-pipeline-open" aria-hidden="true"/>
        </a>;
      })}</div>
    </section>
  )}</div>;
}
