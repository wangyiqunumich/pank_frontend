import React from 'react';

import { Box, CircularProgress, Typography } from '@mui/material';

import AgentSidebar from '../components/AgentSidebar';

export const TEXT = { fontFamily: 'Inter' };

/** Page frame for the account pages: the site sidebar and a centred column. */
export function Shell({ children, maxWidth = 720 }) {
  return (
    <Box sx={{ flex: 1, bgcolor: '#FFFFFF', display: 'flex', minHeight: 0 }}>
      <AgentSidebar activeNav="account" />
      <Box component="main" sx={{ flex: 1, px: { xs: 2.5, md: 6, lg: 8 }, py: { xs: 3, md: 6 } }}>
        <Box sx={{ maxWidth, mx: 'auto' }}>{children}</Box>
      </Box>
    </Box>
  );
}

export function Heading({ title, subtitle }) {
  return (
    <>
      <Typography component="h1" sx={{ ...TEXT, fontWeight: 800, fontSize: { xs: 30, md: 36 }, color: '#111827' }}>
        {title}
      </Typography>
      {subtitle ? (
        <Typography sx={{ ...TEXT, mt: 1, fontSize: 17, color: '#475569' }}>{subtitle}</Typography>
      ) : null}
    </>
  );
}

export const Loading = ({ label }) => (
  <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 6, color: '#475569' }}>
    <CircularProgress size={22} />
    <Typography sx={TEXT}>{label}</Typography>
  </Box>
);
