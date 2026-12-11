import test from 'node:test';
import assert from 'node:assert/strict';
import {parseGeneticsTrack,geneticsQbed,geneticsRegion} from './geneticsTracks.mjs';
const tsv='CHR\tBP\tSNP\tP\tPhenotype\tpip\nNC_000017.11\t4397411\trs9891059\t0\tGWAS\t0.11\n';
test('GRCh38 TSV becomes exact zero-based qBED; original zero P is retained',()=>{
 const rows=parseGeneticsTrack(tsv);assert.equal(rows[0].start,4397410);assert.equal(rows[0].end,4397411);assert.equal(rows[0].p,0);
 assert.match(geneticsQbed(rows,'p'),/\t300\t/);assert.match(geneticsQbed(rows,'p'),/P=0/);assert.equal(geneticsQbed(rows,'pip').trim().split('\t').length,6);
});
test('unknown assembly, empty values, invalid coordinates and mixed chromosomes fail closed',()=>{
 assert.throws(()=>parseGeneticsTrack(tsv.replace('NC_000017.11','NC_000017.10')));
 assert.throws(()=>parseGeneticsTrack(tsv.replace('\t4397411\t','\t0\t')));
 assert.throws(()=>parseGeneticsTrack(tsv.replace('\t0\tGWAS','\t\tGWAS')));
 const rows=parseGeneticsTrack(tsv);assert.throws(()=>geneticsRegion([rows,[{...rows[0],chr:'chr2'}]]));
});
