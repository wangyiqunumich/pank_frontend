import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { queryQueryResult } from '../redux/queryResultSlice';
import { trackGtagEvent } from '../utils/gtag';
import { createResultOnce, isConventionalResult, pollResult, resultStatusPending } from './api';
import { selectedResultParams, templateRequest, templateRunPath } from './contracts';
import { groupToolResults, toolLookupParams, toolSearchState } from './toolSearch';

async function resultPath(state, item, signal) {
  const params = selectedResultParams(state, item);
  const created = await createResultOnce(templateRequest(params));
  if (signal.aborted) return;
  const direct = templateRunPath(created.run_id);
  if (direct) return direct;

  // A formatter may publish its run ID only on the first result snapshots.
  // The destination can load the graph and other components independently.
  if (!isConventionalResult(created.result_id)) {
    const deadline = Date.now() + 60000;
    const result = await pollResult(created.result_id, null, {
      signal,
      stopWhen: value => {
        if (value.run_id || !resultStatusPending(value.status)) return true;
        if (Date.now() >= deadline) throw new Error('Result destination timed out');
        return false;
      },
    });
    if (signal.aborted) return;
    const path = templateRunPath(result.run_id);
    if (path) return path;
    if (['failed', 'cancelled', 'interrupted'].includes(result.status)) throw new Error('Result unavailable');
  }
  params.set('provider', 'vnext');
  params.set('result_id', created.result_id);
  return `/result-new?${params}`;
}

function failureMessage(error, opening) {
  const status = Number(error.status || error.code);
  if (status === 401 || status === 403) return 'Search access denied. Refresh the page and try again.';
  if (status === 422) return 'Check the gene or variant ID and try again.';
  return opening ? 'Could not open this result. Please try again.' : 'Search is unavailable. Please try again.';
}

// Changing the inputs or leaving the page invalidates the whole navigation,
// including completions of shared result creation requests that cannot be aborted.
export default function useToolNavigation(search) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const active = useRef(null);
  const [pending, setPending] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setMessage('');
    setPending('');
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [search]);

  const start = useCallback(async (selected = null, replace = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setMessage('');
    let item = selected;
    try {
      const state = toolSearchState(search);
      if (!item) {
        setPending('Finding results…');
        const task = dispatch(queryQueryResult(toolLookupParams(state)));
        signal.addEventListener('abort', () => task.abort(), { once: true });
        const { results, coverage } = await task.unwrap();
        if (signal.aborted) return;
        const groups = groupToolResults(results, state.relationship);
        const matches = groups.flatMap(group => group.result);
        if (!matches.length) {
          setMessage(coverage?.complete === false
            ? 'No matches in the currently indexed sources. Coverage is incomplete.'
            : 'No matching records found. Try another search.');
          return;
        }
        if (matches.length > 1) {
          // Pass just the request identity. A reload or stale store triggers a fresh lookup.
          navigate(`/intermediate${search}`, { state: { toolLookupId: task.requestId } });
          return;
        }
        item = matches[0];
        trackGtagEvent('intermediate_result_view_click', {
          source: 'tool', credible_set_id: item.credible_set_id, lead_snp: item.lead_snp,
        });
      }
      setPending('Opening result…');
      const path = await resultPath(state, item, signal);
      if (!signal.aborted) navigate(path, { replace });
    } catch (error) {
      if (!signal.aborted) setMessage(failureMessage(error, Boolean(item)));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending('');
      }
    }
  }, [dispatch, navigate, search]);

  return { start, pending, message };
}
