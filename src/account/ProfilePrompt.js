import React, { useEffect, useRef, useState } from 'react';

import { useAuth } from 'react-oidc-context';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';

import { safeLocalStorage, safeSessionStorage } from '../utils/safeStorage';
import { isLoginEnabled, PROFILE_PATH } from './loginConfig';
import { fetchProfile, profileCheckedKey, promptDismissedKey } from './profileApi';

/**
 * After someone signs in without a saved profile, offer the profile page once.
 * Skipping is always allowed: PanKgraph never requires a profile.
 */
export default function ProfilePrompt() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const enabled = isLoginEnabled();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const sub = auth?.user?.profile?.sub || '';
  const tokenRef = useRef(auth?.user?.access_token);
  tokenRef.current = auth?.user?.access_token;
  const onProfilePage = location.pathname === PROFILE_PATH;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!enabled || !isAuthenticated || !sub || onProfilePage) return undefined;
    if (safeLocalStorage.getItem(promptDismissedKey(sub)) || safeSessionStorage.getItem(profileCheckedKey(sub))) {
      return undefined;
    }
    let cancelled = false;
    fetchProfile(tokenRef.current)
      .then((data) => {
        if (cancelled) return;
        safeSessionStorage.setItem(profileCheckedKey(sub), '1');
        if (!data?.exists) setOpen(true);
      })
      .catch(() => { /* Optional prompt: stay quiet and check again next session. */ });
    return () => { cancelled = true; };
  }, [enabled, isAuthenticated, sub, onProfilePage]);

  const close = (goToProfile) => {
    safeLocalStorage.setItem(promptDismissedKey(sub), new Date().toISOString());
    setOpen(false);
    if (goToProfile) navigate(PROFILE_PATH);
  };

  if (!open || onProfilePage) return null;

  return (
    <Dialog open onClose={() => close(false)} aria-labelledby="profile-prompt-title" maxWidth="xs" fullWidth>
      <DialogTitle id="profile-prompt-title" sx={{ fontFamily: 'Inter', fontWeight: 700 }}>
        Complete your profile?
      </DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ fontFamily: 'Inter' }}>
          PanKgraph works without a profile. Adding your ORCID iD will let PanKgraph match you to IIDP data you are approved for.
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={() => close(false)} sx={{ textTransform: 'none', color: '#475569' }}>Skip for now</Button>
        <Button onClick={() => close(true)} variant="contained" disableElevation sx={{ textTransform: 'none', bgcolor: '#0F766E' }}>
          Complete profile
        </Button>
      </DialogActions>
    </Dialog>
  );
}
