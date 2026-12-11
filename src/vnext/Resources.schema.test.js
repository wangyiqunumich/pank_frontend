import React from 'react';
import { render, screen } from '@testing-library/react';
import { useResourcePanels } from './Resources';

function Panels({ resources, options, status }) {
  const panels = useResourcePanels(resources, status, options);
  return <>{panels.tabs.map((tab) => <section key={tab.label} aria-label={tab.label}>{tab.content || tab.items.map((item) => <div key={item.id}>{item.title}</div>)}</section>)}{panels.popup}</>;
}

const references = { first: { id: 'first', title: 'Recorded paper', pmid: '12345678' } };

test('supporting tabs honor schema order and labels while the default adapter keeps legacy ordering', () => {
  const resources = { references, pankbase_links: [['Portal record', 'https://pankbase.org/record']], external_links: [['Source record', 'Source', 'https://example.org/record']] };
  const { rerender } = render(<Panels resources={resources} />);
  expect(screen.getAllByRole('region').map((item) => item.getAttribute('aria-label'))).toEqual(['References', 'Pankbase Links', 'External Links']);
  rerender(<Panels resources={resources} options={{ tabs: [{ id: 'external_links', label: 'External sources' }, { id: 'references', label: 'References' }] }} />);
  expect(screen.getAllByRole('region').map((item) => item.getAttribute('aria-label'))).toEqual(['External sources', 'References']);
  expect(screen.queryByText('Portal record')).toBeNull();
});

test('old resources and saved tab selections cannot render the retired panel', () => {
  render(<Panels resources={{ empirical_evidence: { title: 'Old plot' } }} status="partial"
    options={{ tabs: [{ id: 'empirical_evidence', label: 'Empirical Evidence' }] }} />);
  expect(screen.queryByRole('region')).toBeNull();
  expect(screen.queryByText('Old plot')).toBeNull();
});
