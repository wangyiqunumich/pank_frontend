import React, { useEffect, useRef, useState } from 'react';

import { Link as RouterLink } from 'react-router-dom';

import { Box, Button, Chip, Paper, Typography } from '@mui/material';

import { PANCREATLAS_HISTORY_PATH } from '../account/loginConfig';
import { fetchPancreatlasHistory } from '../account/profileApi';

const TEXT = { fontFamily: 'Inter' };

/**
 * Profile page card: what is recorded, this user's recent counts, and a link to the full
 * history page. The history itself lives on its own page to keep the profile page short.
 */
export default function PancreatlasAccessPanel({ getToken }) {
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', summary: null });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', summary: null });
    fetchPancreatlasHistory(tokenRef.current(), { limit: 1 })
      .then((data) => { if (!cancelled) setState({ status: 'ready', summary: data.summary || null }); })
      .catch(() => { if (!cancelled) setState({ status: 'error', summary: null }); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const { status, summary } = state;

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
        PanKgraph records each Pancreatlas link you open from PanKgraph, so unusual bulk access can be reviewed.
      </Typography>
      <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Button
          component={RouterLink}
          to={PANCREATLAS_HISTORY_PATH}
          variant="outlined"
          sx={{ textTransform: 'none', color: '#0F766E', borderColor: '#99D5CF' }}
        >
          View access history
        </Button>
        {status === 'ready' && summary ? (
          <Typography sx={{ ...TEXT, fontSize: 13.5, color: '#475569' }}>
            {`Today: ${summary.today} · Last 30 days: ${summary.last_30_days}`}
          </Typography>
        ) : null}
        {status === 'error' ? (
          <Typography sx={{ ...TEXT, fontSize: 13.5, color: '#B91C1C' }}>
            Counts could not be loaded.{' '}
            <Button size="small" onClick={() => setReloadKey((key) => key + 1)} sx={{ textTransform: 'none', p: 0, minWidth: 0, color: '#B91C1C', textDecoration: 'underline' }}>
              Try again
            </Button>
          </Typography>
        ) : null}
      </Box>
    </Paper>
  );
}
