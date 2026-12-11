import defaultPolicy from '../../schema/graph_viewer_panel_schema.json';
// Presentation only. Never apply to lookup keys, hrefs, filters or exports.
export function presentationText(value, policy = defaultPolicy, key = '') {
 const rules=(policy.panel_presentation || policy).text_presentation || defaultPolicy.text_presentation || {};
 if(Array.isArray(value))return value.map(item=>presentationText(item,policy,key));
 if(typeof value!=='string' || !rules.replace_underscores || rules.literal_syntax_fields?.includes(key))return value;
 // Readable data fields must arrive clean from the candidate, not be repaired here.
 // Names/prose may still contain immutable accessions, which get ID-only formatting.
 const normalized=rules.normalized_data_fields?.includes(key);
 if(normalized && !['name','description','qualifications'].includes(key))return value;
 // Structured annotations must be parsed before their individual values are formatted.
 if(/^[\[{]/.test(value.trim()))return value;
 // Preserve complete URL tokens, including embedded links in descriptions.
 const format=part=>{
   // Protein residue ranges are scientific syntax, not machine separators.
   const pieces=part.split(/(\b[A-Z][A-Z0-9]*\d[A-Z0-9]*:[ACDEFGHIKLMNPQRSTVWY]\d+_[ACDEFGHIKLMNPQRSTVWY]\d+\b)/g);
   return pieces.map(piece=>/^[A-Z][A-Z0-9]*\d[A-Z0-9]*:[ACDEFGHIKLMNPQRSTVWY]\d+_[ACDEFGHIKLMNPQRSTVWY]\d+$/.test(piece)?piece:normalized
     ? piece.replace(/\b[A-Za-z0-9][A-Za-z0-9:.-]*_[A-Za-z0-9_.:-]+/g,token=>/[A-Z0-9]/.test(token)?token.replace(/_+/g,' '):token)
     :piece.replace(/_+/g,' ')).join('');
 };
 return value.split(/(https?:\/\/[^\s<>]+)/g).map(part=>/^https?:\/\//.test(part)?part:format(part)).join('');
}

// Only compact prose is shortened. Stored values, exports and expanded records stay complete.
export function compactDescription(value, panel = defaultPolicy) {
 const rule=(panel.panel_presentation || panel).description_display || {};
 const limit=rule.compact_max_chars;
 if(typeof value!=='string' || !Number.isInteger(limit) || limit<8 || Array.from(value).length<=limit)return value;
 const suffix=rule.ellipsis || '...';
 const budget=limit-Array.from(suffix).length;
 const chars=Array.from(value);let prefix=chars.slice(0,budget).join('');
 const paragraph=prefix.indexOf('\n\n');
 if(paragraph>0)prefix=prefix.slice(0,paragraph);
 else if(chars.length>budget && !/\s/.test(chars[budget])){
  const boundary=prefix.search(/\s+\S*$/);if(boundary>0)prefix=prefix.slice(0,boundary);
 }
 return prefix.trimEnd().replace(/\.+$/,'')+suffix;
}
