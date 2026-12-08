// The sidebar is display:none below the md breakpoint and jsdom ignores media queries, so its own buttons need hidden: true.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AgentSidebar from '../components/AgentSidebar';

let mockAuth;
jest.mock('react-oidc-context', () => ({ useAuth: () => mockAuth }));

const renderSidebar = (path = '/skills?tab=1') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/account/profile" element={<div>Profile page</div>} />
      <Route path="*" element={<AgentSidebar />} />
    </Routes>
  </MemoryRouter>,
);

test('signed out: the menu offers optional sign-in and returns to the same page', () => {
  mockAuth = { isAuthenticated: false, isLoading: false, signinRedirect: jest.fn(), removeUser: jest.fn() };
  renderSidebar();
  fireEvent.click(screen.getByRole('button', { name: /Sign in/, hidden: true }));
  expect(screen.getByText('Optional. Used for IIDP data access.')).toBeTruthy();
  expect(screen.queryByText(/us-east-1_/)).toBeNull();
  fireEvent.click(screen.getByRole('menuitem', { name: /Sign in or create account/ }));
  expect(mockAuth.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/skills?tab=1' } });
});

test('signed in: the menu links to the profile page', () => {
  mockAuth = { isAuthenticated: true, isLoading: false, user: { profile: { email: 'a@example.org' } }, signinRedirect: jest.fn(), removeUser: jest.fn() };
  renderSidebar();
  fireEvent.click(screen.getByRole('button', { name: /a@example.org/, hidden: true }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Profile' }));
  expect(screen.getByText('Profile page')).toBeTruthy();
});
