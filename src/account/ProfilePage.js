import React, { useEffect, useRef, useState } from 'react';

import { useAuth } from 'react-oidc-context';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  FormControlLabel,
  FormLabel,
  Paper,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from '@mui/material';

import AgentSidebar from '../components/AgentSidebar';
import IidpConnectionPanel from './IidpConnectionPanel';
import { safeSessionStorage } from '../utils/safeStorage';
import { isLoginEnabled, PROFILE_PATH } from './loginConfig';
import { normalizeOrcid } from './orcid';
import {
  fetchProfile,
  profileCheckedKey,
  saveProfile,
  SECTORS,
} from './profileApi';

const NAME_MAX = 100;
const EMPTY_FORM = { first_name: '', last_name: '', orcid: '', sector: '' };
const TEXT = { fontFamily: 'Inter' };

const toForm = (profile) => ({
  first_name: profile?.first_name || '',
  last_name: profile?.last_name || '',
  orcid: profile?.orcid || '',
  sector: profile?.sector || '',
});

export function validateProfileForm(form) {
  const errors = {};
  [['first_name', 'First name'], ['last_name', 'Last name']].forEach(([field, label]) => {
    if (form[field].trim().length > NAME_MAX) errors[field] = `${label} must be at most ${NAME_MAX} characters.`;
  });
  const orcid = normalizeOrcid(form.orcid);
  if (orcid.error) errors.orcid = orcid.error;
  return {
    errors,
    body: {
      first_name: form.first_name.trim() || null,
      last_name: form.last_name.trim() || null,
      orcid: orcid.error ? null : orcid.value || null,
      sector: form.sector || null,
    },
  };
}

function Shell({ children }) {
  return (
    <Box sx={{ flex: 1, bgcolor: '#FFFFFF', display: 'flex', minHeight: 0 }}>
      <AgentSidebar activeNav="account" />
      <Box component="main" sx={{ flex: 1, px: { xs: 2.5, md: 6, lg: 8 }, py: { xs: 3, md: 6 } }}>
        <Box sx={{ maxWidth: 720, mx: 'auto' }}>{children}</Box>
      </Box>
    </Box>
  );
}

function Heading({ title, subtitle }) {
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

const Loading = ({ label }) => (
  <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 6, color: '#475569' }}>
    <CircularProgress size={22} />
    <Typography sx={TEXT}>{label}</Typography>
  </Box>
);

export function SignInCallback() {
  const { isLoading, error } = useAuth();
  const { search } = useLocation();
  if (!isLoginEnabled()) return <Navigate to="/" replace />;
  if (isLoading) return <Loading label="Signing you in…" />;
  const params = new URLSearchParams(search);
  // Only successful callbacks run completeSignIn. Drop failed callback parameters too.
  if (error || params.has('error')) {
    return <Navigate to={PROFILE_PATH} replace state={{ signInIncomplete: true }} />;
  }
  if (params.get('code') && params.get('state')) {
    return <Loading label="Signing you in…" />;
  }
  return <Navigate to="/" replace />;
}

export default function ProfilePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const enabled = isLoginEnabled();
  const isAuthenticated = Boolean(auth?.isAuthenticated);
  const sub = auth?.user?.profile?.sub || '';
  // Silent renewal replaces the token about hourly; read the latest one without refetching.
  const tokenRef = useRef(auth?.user?.access_token);
  tokenRef.current = auth?.user?.access_token;

  const [reloadKey, setReloadKey] = useState(0);
  const [load, setLoad] = useState({ status: 'idle', error: null, exists: false, profile: null });
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [save, setSave] = useState({ status: 'idle', error: null });

  useEffect(() => {
    if (!enabled || !isAuthenticated || !sub) return undefined;
    let cancelled = false;
    setLoad({ status: 'loading', error: null, exists: false, profile: null });
    fetchProfile(tokenRef.current)
      .then((data) => {
        if (cancelled) return;
        setLoad({ status: 'ready', error: null, exists: Boolean(data?.exists), profile: data?.profile || {} });
        setForm(toForm(data?.profile));
      })
      .catch((error) => {
        if (!cancelled) setLoad({ status: 'error', error, exists: false, profile: null });
      });
    return () => { cancelled = true; };
  }, [enabled, isAuthenticated, sub, reloadKey]);

  if (!enabled) return <Navigate to="/" replace />;

  const signIn = () => auth.signinRedirect({ state: { returnTo: PROFILE_PATH } });
  const signInAction = <Button color="inherit" size="small" onClick={signIn}>Sign in</Button>;

  if (auth?.isLoading) {
    return <Shell><Loading label="Checking your sign-in…" /></Shell>;
  }

  if (!isAuthenticated) {
    return (
      <Shell>
        <Heading
          title="Your PanKgraph account"
          subtitle="Signing in is optional: all of PanKgraph works without an account."
        />
        {state?.signInIncomplete && (
          <Alert severity="info" sx={{ mt: 3 }}>Sign-in wasn’t completed. Try again or continue without an account.</Alert>
        )}
        <Paper elevation={0} sx={{ mt: 4, p: 3, borderRadius: '14px', border: '1px solid #E2E8F0' }}>
          <Typography sx={{ ...TEXT, color: '#334155' }}>
            An account lets PanKgraph connect you to IIDP data you are approved for, matched by your ORCID iD.
          </Typography>
          <Button variant="contained" disableElevation onClick={signIn} sx={{ mt: 2.5, textTransform: 'none', bgcolor: '#0F766E' }}>
            Sign in or create account
          </Button>
        </Paper>
      </Shell>
    );
  }

  if (load.status === 'idle' || load.status === 'loading') {
    return <Shell><Heading title="Your profile" /><Loading label="Loading your profile…" /></Shell>;
  }

  if (load.status === 'error') {
    const expired = load.error?.status === 401;
    return (
      <Shell>
        <Heading title="Your profile" />
        <Alert
          severity={expired ? 'warning' : 'error'}
          sx={{ mt: 4 }}
          action={expired ? signInAction : (
            <Button color="inherit" size="small" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
          )}
        >
          {load.error?.message || 'Your profile could not be loaded.'}
        </Alert>
      </Shell>
    );
  }

  const { profile, exists } = load;
  const savedOrcid = profile?.orcid || '';

  const update = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    if (save.status !== 'saving') setSave({ status: 'idle', error: null });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const { errors, body } = validateProfileForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setSave({ status: 'saving', error: null });
    try {
      const data = await saveProfile(tokenRef.current, body);
      setLoad((current) => ({ ...current, exists: true, profile: data?.profile || current.profile }));
      setForm(toForm(data?.profile));
      safeSessionStorage.setItem(profileCheckedKey(sub), '1');
      setSave({ status: 'saved', error: null });
    } catch (error) {
      setSave({ status: 'error', error });
    }
  };

  return (
    <Shell>
      <Heading
        title="Your profile"
        subtitle="Every field is optional. PanKgraph uses your ORCID iD only to match IIDP data access."
      />
      {!exists ? (
        <Alert severity="info" sx={{ mt: 3 }}>
          You can skip this and come back any time from the account menu.
        </Alert>
      ) : null}

      <Paper
        component="form"
        noValidate
        onSubmit={handleSubmit}
        aria-label="Profile"
        elevation={0}
        sx={{ mt: 3, p: { xs: 2.5, md: 3.5 }, borderRadius: '14px', border: '1px solid #E2E8F0', display: 'grid', gap: 3 }}
      >
        <TextField
          label="Email"
          value={profile?.email || ''}
          InputProps={{ readOnly: true }}
          helperText={profile?.email_verified ? 'Verified. Your email and password are managed by PanKgraph sign-in.' : 'Not verified yet.'}
        />

        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField
            label="First name"
            value={form.first_name}
            onChange={update('first_name')}
            autoComplete="given-name"
            error={Boolean(fieldErrors.first_name)}
            helperText={fieldErrors.first_name || ' '}
          />
          <TextField
            label="Last name"
            value={form.last_name}
            onChange={update('last_name')}
            autoComplete="family-name"
            error={Boolean(fieldErrors.last_name)}
            helperText={fieldErrors.last_name || ' '}
          />
        </Box>

        <Box>
          <TextField
            fullWidth
            label="ORCID iD"
            placeholder="0000-0002-1825-0097"
            value={form.orcid}
            onChange={update('orcid')}
            error={Boolean(fieldErrors.orcid)}
            helperText={fieldErrors.orcid || 'Needed for IIDP data access. Find yours at orcid.org.'}
            inputProps={{ spellCheck: false, autoCapitalize: 'characters' }}
          />
          {savedOrcid ? (
            <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Chip
                size="small"
                label={profile?.orcid_verified ? 'Verified with ORCID' : 'Not verified'}
                color={profile?.orcid_verified ? 'success' : 'default'}
                variant="outlined"
              />
              {!profile?.orcid_verified ? (
                <Typography sx={{ ...TEXT, fontSize: 13, color: '#64748B' }}>
                  You will be asked to confirm it by signing in to ORCID before it is used for IIDP access.
                </Typography>
              ) : null}
            </Box>
          ) : null}
        </Box>

        <FormControl>
          <FormLabel id="profile-sector-label" sx={TEXT}>Sector</FormLabel>
          <RadioGroup row aria-labelledby="profile-sector-label" value={form.sector} onChange={update('sector')}>
            {SECTORS.map(({ value, label }) => (
              <FormControlLabel key={value} value={value} control={<Radio />} label={label} />
            ))}
          </RadioGroup>
        </FormControl>

        {save.status === 'saved' ? <Alert severity="success">Profile saved.</Alert> : null}
        {save.status === 'error' ? (
          <Alert
            severity={save.error?.status === 401 ? 'warning' : 'error'}
            action={save.error?.status === 401 ? signInAction : null}
          >
            {save.error?.message || 'Your profile could not be saved.'}
          </Alert>
        ) : null}

        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            type="submit"
            variant="contained"
            disableElevation
            disabled={save.status === 'saving'}
            sx={{ textTransform: 'none', bgcolor: '#0F766E' }}
          >
            {save.status === 'saving' ? 'Saving…' : 'Save profile'}
          </Button>
          <Button onClick={() => navigate('/')} sx={{ textTransform: 'none', color: '#0F766E' }}>
            {exists ? 'Back to PanKgraph' : 'Skip for now'}
          </Button>
        </Box>
      </Paper>

      <IidpConnectionPanel getToken={() => tokenRef.current} />
    </Shell>
  );
}
