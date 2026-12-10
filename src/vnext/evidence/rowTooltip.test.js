import {displayValue} from './displayPolicy';
import {rowTooltip} from './rowTooltip';
const config={template:'{source} → {target}: rank {specificity_rank}; {n_donors_sig}/{n_donors_celltypes_ok} ({frac_sig_of_eligible}).',formats:{specificity_rank:{significant_digits:3},frac_sig_of_eligible:{scale:100,decimals:1,suffix:'%'}},cases:[{field:'n_donors_celltypes_ok',equals:0,template:'{source} → {target}: no eligible donors; donor concordance is not testable.'}]};
test('formats the owned cell pair and preserves its raw values',()=>{const row={source:'Endothelial',target:'Ductal',specificity_rank:0.01608849,n_donors_sig:5,n_donors_celltypes_ok:6,frac_sig_of_eligible:5/6};const before=JSON.stringify(row);expect(rowTooltip(row,config,(_,v)=>v)).toBe('Endothelial → Ductal: rank 1.609 × 10⁻²; 5/6 (83.33%).');expect(JSON.stringify(row)).toBe(before);});
test('distinguishes untestable, zero and missing',()=>{expect(rowTooltip({source:'A',target:'B',n_donors_celltypes_ok:0},config,(_,v)=>v)).toContain('not testable');expect(rowTooltip({source:'A',target:'B',specificity_rank:0,n_donors_sig:0,n_donors_celltypes_ok:6,frac_sig_of_eligible:0},config,(_,v)=>v)).toContain('0/6 (0%)');expect(rowTooltip({},config,(_,v)=>v)).toContain('not recorded');expect(rowTooltip({},null)).toBeUndefined();});

test('percentage presentation preserves zero and missing',()=>{const policy={numeric_transforms:{frac_sig_of_eligible:{scale:100,decimals:1}}};expect(displayValue('frac_sig_of_eligible',5/6,policy)).toBe(83.3);expect(displayValue('frac_sig_of_eligible',0,policy)).toBe(0);expect(displayValue('frac_sig_of_eligible',null,policy)).toBeNull();});

test('zero P display overrides legacy bounds and tooltip decimal formatting',()=>{
expect(displayValue('cellphone_pvals',0)).toBe('<0.01');
expect(displayValue('p_adj','0.0')).toBe('<0.01');
expect(rowTooltip({p_value:0},{template:'P: {p_value}',formats:{p_value:{decimals:4}}})).toBe('P: <0.01');
expect(displayValue('p_value',1.1e-5)).toBe(1.1e-5);
});
