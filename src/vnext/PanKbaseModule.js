import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import PersistentGraphViewport from '../components/PersistentGraphViewport';
import schema from './schema/result_page_schema.json';
import { pankbaseUrl } from './pankbaseContext';
import { sitePath } from './api';
import { browserLinks } from './browserChrome';
import './browserChrome.css';
import { registerGuideModule } from './moduleGuide/bridge';
import { BROWSER_FILL_SX, BROWSER_IFRAME_STYLE } from './browserLayout';

const PROTOCOL = 'pankgraph.pankbase.v1';
let entryPromise;
function entry() {
  if (!entryPromise) entryPromise = fetch(sitePath('/pankbase-browser/embed.json'), { credentials: 'same-origin', cache: 'no-store' })
    .then(async response => {
      if (!response.ok) throw new Error('The module could not start.');
      const page = await response.json();
      if (page.version !== 1 || typeof page.html !== 'string' || page.html.length > 8000 || !/^<!doctype html/i.test(page.html)) throw new Error('Invalid module entry.');
      return page.html.replace('<head>', `<head><base href="${window.location.origin}${sitePath('/pankbase-browser/')}">`);
    }).catch(error => { entryPromise = undefined; throw error; });
  return entryPromise;
}

export default function PanKbaseModule({ moduleId, context, preview = false, isVisible = false }) {
  const definition = schema.main_visuals.items[moduleId];
  const genome = moduleId === 'genome_browser';
  const frame = useRef(null), current = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [html, setHtml] = useState(''), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const pipeline = genome && context?.relationship !== 'GENE_REFERENCE'
    ? { href: pankbaseUrl(moduleId, context), label: browserLinks[moduleId], title: definition.source_title || definition.title }
    : null;
  current.current = { context: genome ? { ...context, pipeline } : context, moduleId, definition };
  const send = useCallback(() => frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'context', ...current.current }, window.location.origin), []);
  useEffect(() => {
    if (preview || !isVisible || html) return undefined;
    let cancelled = false;
    entry().then(value => { if (!cancelled) setHtml(value); }).catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [preview, isVisible, html, attempt]);
  useEffect(() => {
    const receive = event => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.protocol !== PROTOCOL) return;
      if (moduleId !== 'genome_browser' && event.data.type === 'fullscreen-toggle') setExpanded(value => !value);
      if (event.data.type === 'ready') { setReady(true); setError(''); send(); }
      if (event.data.type === 'error') setError(String(event.data.message || 'Unable to load this view.').slice(0, 300));
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [moduleId, send]);
  useEffect(() => { if (ready) send(); }, [context, ready, moduleId, send]);
  useEffect(() => {
    if (!html || ready) return undefined;
    const timer = setTimeout(() => setError('The module did not start. Retry or open PanKbase.'), 15000);
    return () => clearTimeout(timer);
  }, [html, ready]);
  useEffect(() => { if (ready) frame.current?.contentWindow?.postMessage({ protocol: PROTOCOL, type: 'fullscreen-state', fullscreen: expanded }, window.location.origin); }, [expanded, ready]);
  useEffect(() => {
    if(!ready || !isVisible) return undefined;
    return registerGuideModule(moduleId, action => new Promise((resolve,reject) => {
      const id=crypto.randomUUID();
      const finish=()=>{clearTimeout(timer);window.removeEventListener('message',receive);};
      const receive=event=>{if(event.origin!==window.location.origin||event.source!==frame.current?.contentWindow||event.data?.protocol!==PROTOCOL||event.data.type!=='guide-result'||event.data.id!==id)return;finish();event.data.ok?resolve(event.data.undo):reject(new Error(event.data.message||'The module could not apply these settings.'));};
      const timer=setTimeout(()=>{finish();reject(new Error('Configuration acknowledgement timed out. Check the module before trying again.'));},12000);
      window.addEventListener('message',receive);
      frame.current?.contentWindow?.postMessage({protocol:PROTOCOL,type:'guide-action',id,action},window.location.origin);
    }));
  },[ready,isVisible,moduleId]);
  if (preview) return <Box sx={{ p: 1.5 }}>
    <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{context?.geneSymbol || definition.title}</Typography>
    <Typography sx={{ fontSize: 12, color: '#64748b', mt: 1 }}>{context?.cellType || 'Explore the related PanKbase resource'}</Typography>
    <Typography sx={{ fontSize: 11, color: '#64748b', mt: 1 }}>Data loads when you open this view.</Typography>
  </Box>;
  return <PersistentGraphViewport fullscreen={expanded} onExit={() => setExpanded(false)} label={definition.title}><Box sx={{ ...BROWSER_FILL_SX, overflow: 'hidden' }}>
    {!ready && !error && <Typography role="status" sx={{ p: 2 }}>{definition.wording.loading}</Typography>}
    {error && <Box role="alert" sx={{ p: 2 }}>{error} <Button onClick={() => { setError(''); setReady(false); setHtml(''); setAttempt(value => value + 1); }}>Retry</Button></Box>}
    {html && <iframe ref={frame} title={definition.title} srcDoc={html} onLoad={send} style={BROWSER_IFRAME_STYLE} />}
    {!genome && <footer className="browser-source-footer" aria-label="Module source"><span>{definition.source_title || definition.title}</span><a href={pankbaseUrl(moduleId, context)} target="_blank" rel="noopener noreferrer">{browserLinks[moduleId]} ↗</a></footer>}
  </Box></PersistentGraphViewport>;
}
