import {formatNumericProse} from './numericProse';
import policy from '../../schema/graph_viewer_panel_schema.json';
test('statistics in prose use the same four significant digits as scalar fields',()=>{
 expect(formatNumericProse('ND: CPM=1180.5385385977313, cells expressing=84.73064573671067%, donors=56','evidence_summary',policy)).toBe('ND: CPM=1.181e+3, cells expressing=8.473e+1%, donors=56');
 expect(formatNumericProse('log2FC=1.33437875497139, padj=1.14455952585001e-14, stat=7.92072044258774','evidence_summary',policy)).toBe('log2FC=1.334e+0, padj=1.145e-14, stat=7.921e+0');
});
test('tiny probabilities, zeros, negative effects and large quantities retain meaning',()=>{
 expect(formatNumericProse('P = 0.00000000123456; beta = -1.234567; n=1200000; CPM=1234567.89; P=0','Evidence statistics',policy)).toBe('P = 1.235e-9; beta = -1.235e+0; n=1200000; CPM=1.235e+6; P<0.01');
});
test('IDs, coordinates, dates, versions, links and unregistered text remain literal',()=>{
 const raw='ENSG00000000003.12 rs123 2:25139367:A:G 2026-12-09 version 1.234567 https://example.org/1.234567';
 expect(formatNumericProse(raw,'description',policy)).toBe(raw);
 expect(formatNumericProse('1.234567','data_version',policy)).toBe('1.234567');
 expect(formatNumericProse(null,'description',policy)).toBeNull();
});
