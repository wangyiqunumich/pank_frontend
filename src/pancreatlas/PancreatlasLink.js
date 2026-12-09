import React, { useRef, useState } from 'react';

import { useAuth } from 'react-oidc-context';
import { useLocation } from 'react-router-dom';

import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Alert, Box, Button, Link, Tooltip } from '@mui/material';

import { currentReturnPath, startSignIn } from '../account/accountActions';
import { isLoginEnabled } from '../account/loginConfig';
import { recordPancreatlasAccess } from '../account/profileApi';
import { isPancreatlasUrl } from './pancreatlasLinks';

const NOTE = 'Opens in Pancreatlas. PanKgraph records this view in your access history.';
const UNAVAILABLE = 'Opening Pancreatlas needs PanKgraph sign-in, which is not available on this site yet.';

function openBlankTab() {
  // Runs synchronously inside the click, so pop-up blockers allow the new tab.
  const win = window.open('', '_blank');
  if (!win) return null;
  try {
    win.opener = null;
    win.document.title = 'Opening Pancreatlas…';
    win.document.body.textContent = 'Opening Pancreatlas…';
  } catch (_) { /* The tab still works without a label. */ }
  return win;
}

function Trigger({ variant, onClick, disabled, children }) {
  if (variant === 'text') {
    return (
      <Link
        component="button"
        type="button"
        onClick={onClick}
        disabled={disabled}
        underline="hover"
        sx={{ color: '#0F766E', fontSize: 'inherit', textAlign: 'left', verticalAlign: 'baseline' }}
      >
        {children}
        <OpenInNewIcon sx={{ fontSize: '0.95em', ml: 0.4, verticalAlign: '-0.1em' }} />
      </Link>
    );
  }
  return (
    <Button
      variant="outlined"
      onClick={onClick}
      disabled={disabled}
      endIcon={<OpenInNewIcon />}
      sx={{ textTransform: 'none', color: '#0F766E', borderColor: '#0F766E' }}
    >
      {children}
    </Button>
  );
}

/**
 * A link to a Pancreatlas page. Pancreatlas has no login of its own, so opening it needs
 * PanKgraph sign-in, and each view is recorded (link, this PanKgraph page, and the optional
 * label groups: the Pancreatlas cell types shown, e.g. ["beta cells", "alpha cells"])
 * before Pancreatlas opens in a new tab. If the view cannot be recorded, Pancreatlas is not
 * opened. Links that are not https Pancreatlas URLs render nothing.
 */
export default function PancreatlasLink({
  href, labelGroups = [], children = 'Open in Pancreatlas', variant = 'button', onOpened,
}) {
  const auth = useAuth();
  const location = useLocation();
  const [state, setState] = useState({ status: 'idle', error: null, url: null });
  const busy = useRef(false);

  if (!isPancreatlasUrl(href)) return null;

  if (!isLoginEnabled()) {
    return (
      <Tooltip title={UNAVAILABLE}>
        <span><Trigger variant={variant} disabled>{children}</Trigger></span>
      </Tooltip>
    );
  }

  const returnTo = currentReturnPath(location);
  if (!auth?.isAuthenticated) {
    return (
      <Tooltip title="Pancreatlas asks PanKgraph to record which images you open.">
        <span>
          <Trigger variant={variant} onClick={() => startSignIn(auth, returnTo)}>
            Sign in to open in Pancreatlas
          </Trigger>
        </span>
      </Tooltip>
    );
  }

  const open = async () => {
    if (busy.current) return;
    busy.current = true;
    const win = openBlankTab();
    setState({ status: 'opening', error: null, url: null });
    try {
      const result = await recordPancreatlasAccess(auth.user?.access_token, {
        url: href,
        ...(labelGroups?.length ? { label_groups: labelGroups } : {}),
        source_path: returnTo.replace(/\s/g, '%20').slice(0, 512),
      });
      if (win && !win.closed) {
        win.location.replace(result.url);
        setState({ status: 'idle', error: null, url: null });
      } else {
        setState({ status: 'blocked', error: null, url: result.url });
      }
      if (onOpened) onOpened(result);
    } catch (error) {
      if (win && !win.closed) win.close();
      setState({ status: 'error', error, url: null });
    } finally {
      busy.current = false;
    }
  };

  return (
    <Box component="span" sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
      <Tooltip title={NOTE}>
        <span>
          <Trigger variant={variant} onClick={open} disabled={state.status === 'opening'}>
            {state.status === 'opening' ? 'Opening…' : children}
          </Trigger>
        </span>
      </Tooltip>
      {state.status === 'blocked' ? (
        <Alert severity="info" sx={{ py: 0 }}>
          {'Your browser blocked the new tab. '}
          <Link href={state.url} target="_blank" rel="noopener noreferrer">Continue to Pancreatlas</Link>
        </Alert>
      ) : null}
      {state.status === 'error' ? (
        <Alert
          severity="error"
          sx={{ py: 0 }}
          action={state.error?.status === 401 ? (
            <Button color="inherit" size="small" onClick={() => startSignIn(auth, returnTo)}>Sign in</Button>
          ) : null}
        >
          {`${state.error?.message || 'Something went wrong.'} Pancreatlas was not opened because this view could not be recorded.`}
        </Alert>
      ) : null}
    </Box>
  );
}
