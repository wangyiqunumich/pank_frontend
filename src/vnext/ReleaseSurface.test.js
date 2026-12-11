import React from 'react';
import {render,screen} from '@testing-library/react';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import ReleaseSurface,{hiddenReleasePath,hiddenReleaseQuery} from './ReleaseSurface';
import SkillsPage from '../pages/SkillsPage';
import policy from './schema/release_surface.json';
jest.mock('../components/AgentSidebar',()=>()=>null);
test.each(policy.hidden_routes)('hidden route %s returns to landing',path=>{
 render(<MemoryRouter initialEntries={[path]}><ReleaseSurface><Routes><Route path="/" element={<p>Landing</p>}/><Route path="*" element={<p>Hidden content</p>}/></Routes></ReleaseSurface></MemoryRouter>);
 expect(screen.getByText('Landing')).toBeTruthy();expect(screen.queryByText('Hidden content')).toBeNull();
});
test('preserves active result, documentation, agent and internal health routes',()=>{
 for(const path of ['/result-new','/result-new2','/docs/ontology','/agent-vnext','/pankgraph/health','/pankgraph-vnext/health-dashboard'])expect(hiddenReleasePath(path)).toBe(false);
});
test('library hides HIRN standalone tool while retaining QTL',()=>{
 render(<MemoryRouter><SkillsPage/></MemoryRouter>);
 expect(screen.queryByText('HIRN Literature QA Tool')).toBeNull();
 expect(screen.getByText('QTL Explorer Tool')).toBeTruthy();
});

test.each(['plandemo', 'mock_plan', 'debug'])('production blocks result control parameter %s', key=>{
 for(const path of ['/result', '/result-new', '/result-new2', '/result-new2/']) {
  expect(hiddenReleaseQuery(path, `?${key}=true`, 'pankgraph.org')).toBe(true);
  expect(hiddenReleaseQuery(path, `?${key}=true`, 'www.pankgraph.org')).toBe(true);
  expect(hiddenReleaseQuery(path, `?${key}=true`, 'dev.pankgraph.org')).toBe(false);
 }
});
test('normal saved result identities remain available',()=>{
 expect(hiddenReleaseQuery('/result-new2','?provider=vnext&run_id=saved&session_id=session','pankgraph.org')).toBe(false);
});
