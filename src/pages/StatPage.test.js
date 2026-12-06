import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import StatPage from './StatPage';
import data from '../statistics/statistics20261206.json';

test('snapshot totals reconcile and no private source records enter the public catalog', () => {
  expect(data.rows.filter(r => r.kind === 'nodes').reduce((n, r) => n + r.count, 0)).toBe(5452456);
  expect(data.rows.filter(r => r.kind === 'edges').reduce((n, r) => n + r.count, 0)).toBe(7344328);
  expect(data.rows.some(r => /ABC_PREDICTED_TARGET|Regulatory_element/.test(r.id))).toBe(false);
  expect(data.rows.some(r => /sample|donor_provenance|data_modality/.test(r.id))).toBe(false);
  expect(data.totals.sqlRows).toBe(25671051);
  expect(data.totals.sqlTables).toBe(7);
  expect(JSON.stringify(data)).not.toMatch(/mail\.google|\/db\/|\/nfs\/|\/Users\/|human-donors\/|authuser|token=|password/i);
  data.rows.forEach(row => {
    expect(row.licenses.length).toBeGreaterThan(0);
    row.library.forEach(link => expect(link.url).toMatch(/^https:\/\/data\.pankbase\.org\/(analysis-sets|curated-sets)\/PKBDS[A-Z0-9]+\/$/));
  });
});

test('researchers can search relationships, inspect terms and distinguish related downloads', () => {
  render(<StatPage />);
  expect(screen.getByRole('heading', { name: 'Statistics & data sources' })).toBeTruthy();
  expect(screen.getByRole('main').textContent).toContain('PanKgraph December symposium version');
  expect(screen.getByRole('main').textContent).not.toMatch(/\b1104\b|development build|development data build/i);
  fireEvent.click(screen.getByRole('button', { name: /Relationships/ }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'BioGRID' } });
  expect(screen.getByRole('status').textContent).toBe('2 of 27 relationship groups');
  expect(screen.getAllByRole('link', { name: /MIT/ }).length).toBe(2);
  expect(screen.queryByRole('link', { name: /Follow PanKbase policy/ })).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'With PanKbase links' }));
  expect(screen.getByText('No matching data types')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'GENE_ENRICHED_IN' } });
  const table = screen.getByRole('table');
  expect(within(table).getByText('Related resource')).toBeTruthy();
  expect(within(table).getByRole('link', { name: /CC-BY-4.0/ }).getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
  expect(screen.queryByText('Not yet verified')).toBeNull();
  expect(within(table).getByRole('link', { name: /PKBDS1349YHGQ/ }).getAttribute('href')).toBe('https://data.pankbase.org/analysis-sets/PKBDS1349YHGQ/');
  fireEvent.change(screen.getByLabelText('Usage terms'), { target: { value: 'unknown' } });
  expect(screen.getByRole('status').textContent).toBe('0 of 27 relationship groups');
  fireEvent.change(screen.getByLabelText('Usage terms'), { target: { value: 'recorded' } });
  expect(screen.getByRole('status').textContent).toBe('1 of 27 relationship groups');
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'HAS_SUBUNIT' } });
  expect(within(table).getByText('See source terms')).toBeTruthy();
  expect(within(table).queryByRole('link', { name: /Follow PanKbase policy/ })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'LIGAND_RECEPTOR' } });
  expect(within(table).getAllByRole('link', { name: /Follow PanKbase policy/ })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  fireEvent.click(screen.getByRole('button', { name: /Nodes/ }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Donors' } });
  expect(within(table).getByRole('link', { name: /Follow HPAP policy/ }).getAttribute('href')).toBe('https://hpap.pmacs.upenn.edu/user-agreement');
  expect(within(table).getByRole('link', { name: /Follow PanKbase policy/ }).getAttribute('href')).toBe('https://pankbase.org/policies.html');
  fireEvent.change(screen.getByLabelText('Usage terms'), { target: { value: 'hpap' } });
  expect(screen.getByRole('status').textContent).toBe('1 of 10 node categories');
});
