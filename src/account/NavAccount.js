import React, { useState } from 'react';

import { useAuth } from 'react-oidc-context';
import { useLocation, useNavigate } from 'react-router-dom';

import AccountCircleOutlinedIcon from '@mui/icons-material/AccountCircleOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import { Box, Divider, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material';

import { currentReturnPath, signOut, startSignIn } from './accountActions';
import { isLoginEnabled, PROFILE_PATH } from './loginConfig';

const USER_ICON = 'https://hugeampkpncms.org/sites/default/files/users/user32/pankbase/user-icon.svg';
const MENU_ID = 'pankgraph-account-menu';

const UserIcon = () => <img src={USER_ICON} style={{ height: '15px', width: '15px' }} alt="" />;

/**
 * The "Login" item at the top right of the nav bar. Signing in is optional; where login is
 * not enabled (see loginConfig) it stays the greyed-out placeholder PanKbase shows.
 */
export function NavAccountTopItem() {
  if (!isLoginEnabled()) {
    return (
      <span className="topmenu-item topmenu-item-disabled">
        <span>Login</span>
        <UserIcon />
      </span>
    );
  }
  return <TopItem />;
}

function TopItem() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState(null);
  const open = Boolean(anchorEl);
  const close = () => setAnchorEl(null);

  if (!auth?.isAuthenticated) {
    return (
      <button
        type="button"
        className="topmenu-item topmenu-button"
        onClick={() => startSignIn(auth, currentReturnPath(location))}
      >
        <span>Login</span>
        <UserIcon />
      </button>
    );
  }

  const email = auth.user?.profile?.email || '';
  return (
    <>
      <button
        type="button"
        className="topmenu-item topmenu-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? MENU_ID : undefined}
        onClick={(event) => setAnchorEl(event.currentTarget)}
      >
        <span>Account</span>
        <UserIcon />
      </button>
      <Menu
        id={MENU_ID}
        anchorEl={anchorEl}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ zIndex: 1400 }}
        PaperProps={{ sx: { minWidth: 220, borderRadius: '10px', mt: 0.5 } }}
      >
        {email ? (
          <Box component="li" role="none" sx={{ px: 2, pt: 0.5, pb: 1 }}>
            <Typography sx={{ fontFamily: 'Inter', fontSize: 12, color: '#6B7280' }}>Signed in as</Typography>
            <Typography sx={{ fontFamily: 'Inter', fontSize: 14, fontWeight: 600, color: '#1F2937', overflowWrap: 'anywhere' }}>
              {email}
            </Typography>
          </Box>
        ) : null}
        {email ? <Divider component="li" role="none" /> : null}
        <MenuItem onClick={() => { close(); navigate(PROFILE_PATH); }}>
          <ListItemIcon><AccountCircleOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Profile" />
        </MenuItem>
        <MenuItem onClick={() => { close(); signOut(auth); }}>
          <ListItemIcon><LogoutOutlinedIcon fontSize="small" /></ListItemIcon>
          <ListItemText primary="Log out" />
        </MenuItem>
      </Menu>
    </>
  );
}

/** The same actions in the mobile drawer, which replaces the top bar below 1000px. */
export function NavAccountMobileLinks({ onNavigate }) {
  if (!isLoginEnabled()) return null;
  return <MobileLinks onNavigate={onNavigate} />;
}

function MobileLinks({ onNavigate }) {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const run = (action) => () => { onNavigate?.(); action(); };

  if (!auth?.isAuthenticated) {
    return (
      <button type="button" className="pkb-nav-mobile-link pkb-nav-mobile-button" onClick={run(() => startSignIn(auth, currentReturnPath(location)))}>
        Login
      </button>
    );
  }
  return (
    <>
      <button type="button" className="pkb-nav-mobile-link pkb-nav-mobile-button" onClick={run(() => navigate(PROFILE_PATH))}>
        Profile
      </button>
      <button type="button" className="pkb-nav-mobile-link pkb-nav-mobile-button" onClick={run(() => signOut(auth))}>
        Log out
      </button>
    </>
  );
}
