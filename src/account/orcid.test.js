import { normalizeOrcid, orcidCheckDigit } from './orcid';

test('computes ORCID check digits, including X', () => {
  expect(orcidCheckDigit('000000021825009')).toBe('7');
  expect(orcidCheckDigit('000000021694233')).toBe('X');
});

test('accepts dashed, undashed, lower-case x and orcid.org URLs', () => {
  expect(normalizeOrcid('0000-0002-1825-0097')).toEqual({ value: '0000-0002-1825-0097', error: null });
  expect(normalizeOrcid('000000021694233x').value).toBe('0000-0002-1694-233X');
  expect(normalizeOrcid(' https://orcid.org/0000-0002-1825-0097 ').value).toBe('0000-0002-1825-0097');
  expect(normalizeOrcid('orcid.org/0000-0002-1825-0097').value).toBe('0000-0002-1825-0097');
});

test('empty input is allowed and clears the field', () => {
  expect(normalizeOrcid('   ')).toEqual({ value: '', error: null });
  expect(normalizeOrcid(null)).toEqual({ value: '', error: null });
});

test('rejects wrong shapes, bad checksums and non-ASCII digits', () => {
  expect(normalizeOrcid('1234').error).toMatch(/must look like/);
  expect(normalizeOrcid('0000-0002-1825-0098').error).toMatch(/typo/);
  const arabicIndic = '0000-0002-1825-0097'.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
  expect(normalizeOrcid(arabicIndic).error).toMatch(/must look like/);
});
