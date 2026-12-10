import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import QtlInteractivePlot,{qtlGeometry,ldColor} from './QtlInteractivePlot';
const records=[{snp:'rs1',pip:.2,nominal_p:.01,lbf:2,ld_r2:.1},{snp:'rs2',pip:.7,nominal_p:.00001,lbf:5,ld_r2:1},{snp:'rs3',pip:.1,nominal_p:.2,lbf:1,ld_r2:null}];
test('hover and keyboard identify the exact source SNP across all three tracks',()=>{
 const {container}=render(<QtlInteractivePlot facts={{lead_snp:'rs2',records}} title="QTL test"/>);
 fireEvent.mouseEnter(container.querySelector('circle[data-snp="rs2"]'));
 expect(screen.getByRole('tooltip').textContent).toContain('rs2 · Lead SNP');
 expect(screen.getByRole('tooltip').textContent).toContain('1.000e-5');
 fireEvent.keyDown(screen.getByRole('img'),{key:'ArrowRight'});
 expect(screen.getByRole('tooltip').textContent).toContain('rs3');
 expect(screen.getByRole('tooltip').textContent).toContain('Unavailable');
 fireEvent.keyDown(screen.getByRole('img'),{key:'Escape'});
 expect(screen.queryByRole('tooltip')).toBeNull();
 expect(container.querySelectorAll('circle')).toHaveLength(9);
});
test('dense sets keep all SNPs but only spaced row ticks, with padded points and responsive width',()=>{
 const dense=Array.from({length:113},(_,i)=>({...records[i%3],snp:`rs${i}`}));
 const small=qtlGeometry(dense,400,420),large=qtlGeometry(dense,1200,700);
 expect(small.ticks.length).toBeLessThan(5);
 expect(large.ticks.length).toBeGreaterThan(small.ticks.length);
 expect(small.ticks[0]).toBe(0);expect(small.ticks.at(-1)).toBe(112);
 expect(small.x(0)).toBeGreaterThan(small.left);expect(small.x(112)).toBeLessThan(small.right);
 for(const track of small.tracks)for(const row of dense){expect(track.y(track.value(row))).toBeGreaterThan(track.yTop);expect(track.y(track.value(row))).toBeLessThan(track.yBottom);}
 expect(large.x(112)).toBeGreaterThan(small.x(112));
});
test('singleton, equal values and missing LD remain finite without changing source data',()=>{
 const geometry=qtlGeometry([records[0]],400,420);
 expect(geometry.ticks).toEqual([0]);
 expect(geometry.x(0)).toBe((geometry.left+geometry.right)/2);
 expect(ldColor(null,0,1)).toBe('#94a3b8');
 expect(ldColor(1,1,1)).toBe('rgb(30,145,151)');
 expect(ldColor(1,0,1)).toBe('rgb(232,84,43)');
 for(const track of geometry.tracks)expect(Number.isFinite(track.y(track.value(records[0])))).toBe(true);
});
