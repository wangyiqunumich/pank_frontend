import {compactDescription} from './presentationText';
const panel={description_display:{compact_max_chars:180,ellipsis:'...'}};
test('compact keeps the biological summary and expanded input remains complete',()=>{
 const summary='Within each ND/T1D/T2D group: target vs other cell types; log2FC > 1, BH-adjusted P < 0.05, CPM > 1 and > 20% expressing cells.';
 const full=summary+'\n\nRequires at least three donors. '+ 'Full eligibility rules. '.repeat(15);
 expect(compactDescription(full,panel)).toBe(summary.replace(/\.$/,'')+'...');
 expect(full).toContain('Requires at least three donors.');
});
test('preserves short prose and bounds long Unicode prose without splitting words',()=>{
 expect(compactDescription('Short description.',panel)).toBe('Short description.');
 const result=compactDescription('α cell '.repeat(100),panel);
 expect(Array.from(result).length).toBeLessThanOrEqual(180);expect(result.endsWith('...')).toBe(true);
 expect(compactDescription(null,panel)).toBeNull();
 expect(compactDescription('Full text',{})).toBe('Full text');
});
