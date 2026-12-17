import React, { useState } from 'react';

import { Alert, Box, Button, Chip, CircularProgress, Paper, Typography } from '@mui/material';

import { runIidpHandshake } from './profileApi';

const TEXT = { fontFamily: 'Inter' };

function Output({ data }) {
  const body = data.structured != null
    ? JSON.stringify(data.structured, null, 2)
    : (data.text || []).join('\n\n');
  if (!body) return null;
  return (
    <Box
      component="pre"
      aria-label="IIDP response"
      sx={{
        m: 0, mt: 1.5, p: 1.5, maxHeight: 320, overflow: 'auto', borderRadius: '8px',
        bgcolor: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: 12.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
      }}
    >
      {body}
    </Box>
  );
}

/**
 * Test panel on the profile page: runs IIDP's handshake tool through the Consilience
 * gateway as the signed-in user. IIDP currently returns fixture values.
 */
export default function IidpConnectionPanel({ getToken }) {
  const [state, setState] = useState({ status: 'idle', data: null, error: null });
  const running = state.status === 'running';

  const run = async () => {
    setState({ status: 'running', data: null, error: null });
    try {
      setState({ status: 'done', data: await runIidpHandshake(getToken()), error: null });
    } catch (error) {
      setState({ status: 'error', data: null, error });
    }
  };

  const { data, error } = state;
  const failedStep = error?.data?.step;
  const upstream = error?.data?.upstream_status;

  return (
    <Paper
      component="section"
      aria-labelledby="iidp-panel-title"
      elevation={0}
      sx={{ mt: 3, p: { xs: 2.5, md: 3.5 }, borderRadius: '14px', border: '1px solid #E2E8F0' }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography id="iidp-panel-title" component="h2" sx={{ ...TEXT, fontWeight: 700, fontSize: 18, color: '#111827' }}>
          IIDP connection
        </Typography>
        <Chip size="small" label="Test" variant="outlined" />
      </Box>
      <Typography sx={{ ...TEXT, mt: 1, color: '#475569', fontSize: 14.5 }}>
        Checks that PanKgraph can reach IIDP through the Consilience gateway while you are signed in.
        IIDP returns test values for now, not real IIDP results.
      </Typography>

      <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Button
          variant="outlined"
          onClick={run}
          disabled={running}
          sx={{ textTransform: 'none', color: '#0F766E', borderColor: '#0F766E' }}
        >
          {running ? 'Connecting…' : 'Test IIDP connection'}
        </Button>
        {running ? (
          <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#64748B' }}>
            <CircularProgress size={16} />
            <Typography sx={{ ...TEXT, fontSize: 13 }}>The first call can take up to 30 seconds.</Typography>
          </Box>
        ) : null}
      </Box>

      {state.status === 'done' ? (
        <Box sx={{ mt: 2 }}>
          <Alert severity={data?.is_error ? 'warning' : 'success'}>
            {data?.is_error
              ? 'The gateway answered, but the IIDP tool reported an error.'
              : `Connected to IIDP${data?.server?.name ? ` (${data.server.name})` : ''}.`}
          </Alert>
          <Output data={data || {}} />
        </Box>
      ) : null}

      {state.status === 'error' ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error?.message || 'The IIDP connection failed.'}
          {failedStep ? (
            <Typography component="span" sx={{ display: 'block', mt: 0.5, fontSize: 12.5, opacity: 0.85 }}>
              {`Failed at: ${failedStep}${upstream ? ` (HTTP ${upstream})` : ''}`}
            </Typography>
          ) : null}
        </Alert>
      ) : null}
    </Paper>
  );
}
