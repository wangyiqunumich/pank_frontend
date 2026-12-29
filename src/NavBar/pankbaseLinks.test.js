import React from 'react';
import { render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NavBar from './index';
import Footer from '../Footer/footer';
import { menuSections } from './pankbaseLinks';

test('PanKbase menus have current resource and support destinations', () => {
  const links = Object.fromEntries(menuSections.flatMap(section =>
    section.subMenuItems.map(({ label, href }) => [label, href])
  ));
  expect(links).toMatchObject({
    'Cell State Browser': 'https://pankbase.org/cell-states.html',
    'MCP Server': 'https://pankbase.org/mcp-server.html',
    GitHub: 'https://github.com/PanKbase',
  });
  for (const href of Object.values(links)) {
    expect(href).toMatch(/^https:\/\/[^/:]+(\/|$)/);
  }
});

test('header, footer and mobile drawer expose the same PanKbase sections', () => {
  const { container, getByRole } = render(<MemoryRouter><NavBar /><Footer /></MemoryRouter>);
  const check = root => {
    const links = [...root.querySelectorAll('a')].map(a => [a.textContent.trim(), a.href]);
    for (const section of menuSections) {
      for (const { label, href } of section.subMenuItems) {
        expect(links).toContainEqual([label, new URL(href).href]);
      }
    }
  };
  check(container.querySelector('.pkb-nav'));
  check(container.querySelector('.pkb-footer'));
  fireEvent.click(getByRole('button', {name: 'Open context navigation'}));
  for (const {label} of menuSections) fireEvent.click(getByRole('button', {name: label}));
  check(document.querySelector('.MuiDrawer-paper'));
});
