import React, { useEffect, useRef, useState } from 'react';

import { Link as RouterLink } from 'react-router-dom';

import {
  Alert, Box, Button, Chip, CircularProgress, Link, Paper, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';

import { fetchPancreatlasHistory } from '../account/profileApi';
import PancreatlasLink from './PancreatlasLink';
import { describePancreatlasPage, SAMPLE_PANCREATLAS_URL } from './pancreatlasLinks';

const TEXT = { fontFamily: 'Inter' };
const HEAD = { ...TEXT, fontWeight: 700, color: '#334155', fontSize: 13, whiteSpace: 'nowrap' };
const CELL = { ...TEXT, fontSize: 13.5, color: '#1F2937', verticalAlign: 'top' };

const when = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

function HistoryTable({ items }) {
  return (
    <TableContainer sx={{ mt: 2, border: '1px solid #E2E8F0', borderRadius: '10px', overflowX: 'auto' }}>
      <Table size="small" aria-label="Pancreatlas access history">
        <TableHead>
          <TableRow sx={{ bgcolor: '#F8FAFC' }}>
            <TableCell sx={HEAD}>Opened</TableCell>
            <TableCell sx={HEAD}>Pancreatlas page</TableCell>
            <TableCell sx={HEAD}>Label groups</TableCell>
            <TableCell sx={HEAD}>From PanKgraph page</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.access_id}>
              <TableCell sx={{ ...CELL, whiteSpace: 'nowrap' }}>{when(item.logged_at)}</TableCell>
              <TableCell sx={CELL}>
                <PancreatlasLink href={item.url} labelGroups={item.label_groups || []} variant="text">
                  {describePancreatlasPage(item)}
                </PancreatlasLink>
              </TableCell>
              <TableCell sx={CELL}>
                {item.label_groups?.length ? (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {item.label_groups.map((name) => <Chip key={name} label={name} size="small" />)}
                  </Box>
                ) : '—'}
              </TableCell>
              <TableCell sx={{ ...CELL, maxWidth: 220, wordBreak: 'break-all' }}>
                {item.source_path ? (
                  <Link component={RouterLink} to={item.source_path} sx={{ color: '#0F766E' }}>{item.source_path}</Link>
                ) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/**
 * Profile page panel: the Pancreatlas links this user opened from PanKgraph, newest first.
 * IP address and browser are recorded too, but only administrators see them.
 */
export default function PancreatlasAccessPanel({ getToken }) {
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState({ status: 'loading', items: [], next: null, summary: null, error: null });
  const [more, setMore] = useState({ loading: false, error: null });

  useEffect(() => {
    let cancelled = false;
    setPage((current) => ({ ...current, status: 'loading', error: null }));
    fetchPancreatlasHistory(tokenRef.current())
      .then((data) => {
        if (cancelled) return;
        setPage({ status: 'ready', items: data.items || [], next: data.next_cursor || null, summary: data.summary || null, error: null });
        setMore({ loading: false, error: null });
      })
      .catch((error) => {
        if (!cancelled) setPage({ status: 'error', items: [], next: null, summary: null, error });
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const loadMore = async () => {
    setMore({ loading: true, error: null });
    try {
      const data = await fetchPancreatlasHistory(tokenRef.current(), page.next);
      setPage((current) => ({ ...current, items: [...current.items, ...(data.items || [])], next: data.next_cursor || null }));
      setMore({ loading: false, error: null });
    } catch (error) {
      setMore({ loading: false, error });
    }
  };

  const { status, items, summary, error } = page;

  return (
    <Paper
      component="section"
      aria-labelledby="pancreatlas-panel-title"
      elevation={0}
      sx={{ mt: 3, p: { xs: 2.5, md: 3.5 }, borderRadius: '14px', border: '1px solid #E2E8F0' }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography id="pancreatlas-panel-title" component="h2" sx={{ ...TEXT, fontWeight: 700, fontSize: 18, color: '#111827' }}>
          Pancreatlas access history
        </Typography>
        <Chip size="small" label="Test" variant="outlined" />
      </Box>
      <Typography sx={{ ...TEXT, mt: 1, color: '#475569', fontSize: 14.5 }}>
        Pancreatlas has no login of its own. To protect its images from bulk downloading, PanKgraph
        records each Pancreatlas link you open from PanKgraph: the link, the time, the PanKgraph page
        you came from, your IP address and your browser type. PanKgraph administrators review these
        records for unusual bulk access.
      </Typography>

      <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <PancreatlasLink href={SAMPLE_PANCREATLAS_URL} labelGroups={['Test']} onOpened={reload}>
          Open a sample Pancreatlas page
        </PancreatlasLink>
        {summary ? (
          <Typography sx={{ ...TEXT, fontSize: 13.5, color: '#475569' }}>
            {`Today: ${summary.today} · Last 30 days: ${summary.last_30_days}`}
          </Typography>
        ) : null}
      </Box>

      {status === 'loading' && !items.length ? (
        <Box role="status" sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1, color: '#64748B' }}>
          <CircularProgress size={16} />
          <Typography sx={{ ...TEXT, fontSize: 13 }}>Loading your Pancreatlas history…</Typography>
        </Box>
      ) : null}

      {status === 'error' ? (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          action={<Button color="inherit" size="small" onClick={reload}>Try again</Button>}
        >
          {error?.message || 'Your Pancreatlas history could not be loaded.'}
        </Alert>
      ) : null}

      {status !== 'error' && items.length ? <HistoryTable items={items} /> : null}
      {status === 'ready' && !items.length ? (
        <Typography sx={{ ...TEXT, mt: 2, fontSize: 14, color: '#64748B' }}>
          You haven&apos;t opened any Pancreatlas links from PanKgraph yet.
        </Typography>
      ) : null}

      {page.next && status !== 'error' ? (
        <Box sx={{ mt: 1.5 }}>
          <Button onClick={loadMore} disabled={more.loading} sx={{ textTransform: 'none', color: '#0F766E' }}>
            {more.loading ? 'Loading…' : 'Show older'}
          </Button>
          {more.error ? <Alert severity="error" sx={{ mt: 1 }}>{more.error.message}</Alert> : null}
        </Box>
      ) : null}
    </Paper>
  );
}
