// Mirrors the server-side ORCID iD check of the PanKgraph user API (normalize_orcid).
const ORCID_RE = /^([0-9]{4})-?([0-9]{4})-?([0-9]{4})-?([0-9]{3}[0-9X])$/;

/** ISO 7064 MOD 11-2 check digit used by ORCID. */
export function orcidCheckDigit(base15) {
  let total = 0;
  for (const ch of base15) total = (total + Number(ch)) * 2;
  const result = (12 - (total % 11)) % 11;
  return result === 10 ? 'X' : String(result);
}

/** Returns { value, error }: value is 0000-0000-0000-000X when valid, '' when empty. */
export function normalizeOrcid(input) {
  const raw = String(input ?? '').trim().replace(/^(https?:\/\/)?(www\.)?orcid\.org\//i, '');
  if (!raw) return { value: '', error: null };
  const match = ORCID_RE.exec(raw.toUpperCase());
  if (!match) return { value: raw, error: 'ORCID iD must look like 0000-0002-1825-0097.' };
  const digits = match.slice(1).join('');
  if (orcidCheckDigit(digits.slice(0, 15)) !== digits[15]) {
    return { value: raw, error: "That ORCID iD has a typo: its last character doesn't match." };
  }
  return { value: match.slice(1).join('-'), error: null };
}
