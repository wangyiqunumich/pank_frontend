import React, { useEffect, useRef, useState } from 'react';

import { useAuth } from 'react-oidc-context';
import { Link as RouterLink, Navigate } from 'react-router-dom';

import {
  Alert, Box, Button, Link, Paper, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, TextField, Typography,
} from '@mui/material';

import { startSignIn } from '../account/accountActions';
import { Heading, Loading, Shell, TEXT } from '../account/AccountLayout';
import { isLoginEnabled, PANCREATLAS_HISTORY_PATH, PROFILE_PATH } from '../account/loginConfig';
import { fetchPancreatlasHistory } from '../account/profileApi';
import PancreatlasLink from './PancreatlasLink';
import { describePancreatlasPage, SAMPLE_PANCREATLAS_URL } from './pancreatlasLinks';

const PAGE_SIZE = 20;
const HEAD = { ...TEXT, fontWeight: 700, color: '#334155', fontSize: 13, whiteSpace: 'nowrap' };
const CELL = { ...TEXT, fontSize: 13.5, color: '#1F2937', verticalAlign: 'top' };
const TITLE = 'Pancreatlas access history';

const when = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
const todayUtc = () => new Date().toISOString().slice(0, 10);

function HistoryTable({ items }) {
  return (
    <TableContainer sx={{ mt: 2, border: '1px solid #E2E8F0', borderRadius: '10px', overflowX: 'auto' }}>
      <Table size="small" aria-label={TITLE}>
        <TableHead>
          <TableRow sx={{ bgcolor: '#F8FAFC' }}>
            <TableCell sx={HEAD}>Opened</TableCell>
            <TableCell sx={HEAD}>Pancreatlas page</TableCell>
            <TableCell sx={HEAD}>From PanKgraph page</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.access_id}>
              <TableCell sx={{ ...CELL, whiteSpace: 'nowrap' }}>{when(item.logged_at)}</TableCell>
              <TableCell sx={CELL}>
                <PancreatlasLink href={item.url} labelGroups={item.label_groups} variant="text">
                  {describePancreatlasPage(item)}
                </PancreatlasLink>
              </TableCell>
              <TableCell sx={{ ...CELL, maxWidth: 280, wordBreak: 'break-all' }}>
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
 * The signed-in user's Pancreatlas access history, one page of 20 at a time, newest first.
 * "Go to date" starts the list at the end of a chosen day. IP address and browser are
 * recorded too, but only administrators see them.
 */
export default function PancreatlasHistoryPage() {
  const auth = useAuth();
  const enabled = isLoginEnabled();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const tokenRef = useRef(auth?.user?.access_token);
  tokenRef.current = auth?.user?.access_token;

  // cursors[i] opens page i of the current list; page 0 needs none.
  const cursors = useRef([null]);
  const [view, setView] = useState({ before: '', index: 0, reloadKey: 0 });
  const [dateInput, setDateInput] = useState('');
  const [page, setPage] = useState({ status: 'loading', items: [], hasOlder: false, error: null });
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    if (!enabled || !isAuthenticated) return undefined;
    let cancelled = false;
    const { before, index } = view;
    setPage((current) => ({ ...current, status: 'loading', error: null }));
    fetchPancreatlasHistory(tokenRef.current, { before, cursor: cursors.current[index], limit: PAGE_SIZE })
      .then((data) => {
        if (cancelled) return;
        cursors.current = [...cursors.current.slice(0, index + 1), data.next_cursor || null];
        if (data.summary) setSummary(data.summary);
        setPage({ status: 'ready', items: data.items || [], hasOlder: Boolean(data.next_cursor), error: null });
      })
      .catch((error) => {
        if (!cancelled) setPage({ status: 'error', items: [], hasOlder: false, error });
      });
    return () => { cancelled = true; };
  }, [enabled, isAuthenticated, view]);

  if (!enabled) return <Navigate to="/" replace />;
  if (auth?.isLoading) return <Shell><Loading label="Checking your sign-in…" /></Shell>;

  if (!isAuthenticated) {
    return (
      <Shell>
        <Heading title={TITLE} />
        <Paper elevation={0} sx={{ mt: 4, p: 3, borderRadius: '14px', border: '1px solid #E2E8F0' }}>
          <Typography sx={{ ...TEXT, color: '#334155' }}>
            Sign in to see the Pancreatlas pages you opened from PanKgraph.
          </Typography>
          <Button
            variant="contained"
            disableElevation
            onClick={() => startSignIn(auth, PANCREATLAS_HISTORY_PATH)}
            sx={{ mt: 2.5, textTransform: 'none', bgcolor: '#0F766E' }}
          >
            Sign in
          </Button>
        </Paper>
      </Shell>
    );
  }

  const startAt = (before) => {
    cursors.current = [null];
    setView((current) => ({ before, index: 0, reloadKey: current.reloadKey + 1 }));
  };
  const goToPage = (index) => setView((current) => ({ ...current, index }));
  const { before, index } = view;
  const { status, items, hasOlder, error } = page;

  return (
    <Shell maxWidth={960}>
      <Link component={RouterLink} to={PROFILE_PATH} sx={{ ...TEXT, fontSize: 14, color: '#0F766E' }}>
        ← Your profile
      </Link>
      <Box sx={{ mt: 1.5 }}>
        <Heading
          title={TITLE}
          subtitle="Pancreatlas has no login of its own. To protect its images from bulk downloading, PanKgraph records each Pancreatlas link you open from PanKgraph: the link, the time, the PanKgraph page you came from, your IP address and your browser type. PanKgraph administrators review these records for unusual bulk access."
        />
      </Box>

      <Box sx={{ mt: 3, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        {summary ? (
          <Typography sx={{ ...TEXT, fontSize: 14, color: '#334155', fontWeight: 600 }}>
            {`Today: ${summary.today} · Last 30 days: ${summary.last_30_days}`}
          </Typography>
        ) : null}
        <Box sx={{ flex: 1 }} />
        <PancreatlasLink href={SAMPLE_PANCREATLAS_URL} onOpened={() => startAt('')}>
          Open a sample Pancreatlas page
        </PancreatlasLink>
      </Box>

      <Box
        component="form"
        onSubmit={(event) => { event.preventDefault(); if (dateInput) startAt(dateInput); }}
        sx={{ mt: 2.5, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}
      >
        <TextField
          type="date"
          size="small"
          label="Go to date"
          value={dateInput}
          onChange={(event) => setDateInput(event.target.value)}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: todayUtc() }}
        />
        <Button type="submit" variant="outlined" disabled={!dateInput} sx={{ textTransform: 'none', color: '#0F766E' }}>
          Go
        </Button>
        {before ? (
          <>
            <Typography sx={{ ...TEXT, fontSize: 13.5, color: '#475569' }}>
              {`Showing records on or before ${before} (UTC)`}
            </Typography>
            <Button onClick={() => { setDateInput(''); startAt(''); }} sx={{ textTransform: 'none', color: '#0F766E' }}>
              Back to latest
            </Button>
          </>
        ) : null}
      </Box>

      {status === 'loading' && !items.length ? <Loading label="Loading your Pancreatlas history…" /> : null}

      {status === 'error' ? (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          action={<Button color="inherit" size="small" onClick={() => setView((current) => ({ ...current, reloadKey: current.reloadKey + 1 }))}>Try again</Button>}
        >
          {error?.message || 'Your Pancreatlas history could not be loaded.'}
        </Alert>
      ) : null}

      {status !== 'error' && items.length ? <HistoryTable items={items} /> : null}

      {status === 'ready' && !items.length ? (
        <Typography sx={{ ...TEXT, mt: 3, fontSize: 14, color: '#64748B' }}>
          {before
            ? `No Pancreatlas links opened on or before ${before}.`
            : "You haven't opened any Pancreatlas links from PanKgraph yet."}
        </Typography>
      ) : null}

      {status !== 'error' && (index > 0 || hasOlder) ? (
        <Box component="nav" aria-label="History pages" sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Button onClick={() => goToPage(index - 1)} disabled={index === 0 || status === 'loading'} sx={{ textTransform: 'none', color: '#0F766E' }}>
            ← Newer
          </Button>
          <Typography sx={{ ...TEXT, fontSize: 13.5, color: '#475569' }}>{`Page ${index + 1}`}</Typography>
          <Button onClick={() => goToPage(index + 1)} disabled={!hasOlder || status === 'loading'} sx={{ textTransform: 'none', color: '#0F766E' }}>
            Older →
          </Button>
        </Box>
      ) : null}
    </Shell>
  );
}
