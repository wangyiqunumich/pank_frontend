// Identity selection is release-schema owned; accessions remain exact in data.
import {presentationText} from './presentationText';
export function identityFieldKeys(card, panel) {
  if (card.ref?.kind !== 'edge') return [];
  const key = `${card.ref.kind}:${card.ref.type_id}`;
  return [...new Set([...(panel.record_view?.identity_fields?.[key] || []),
    ...(card.fields || []).filter(f => f.key.startsWith('alt_id_')).map(f => f.key)])];
}
export function identityFields(card, panel) {
  const fields = new Map((card.fields || []).map(f => [f.key,f]));
  const primary = fields.get('id')?.value;
  return identityFieldKeys(card,panel).flatMap(key => {
    const field = fields.get(key);
    if (!field || field.value == null || field.value === '') return [];
    let values = Array.isArray(field.value) ? field.value : [field.value];
    const prefix = panel.record_view?.alias_namespaces?.[key]?.primary_prefix;
    if (key.startsWith('alt_id_')) values = values.filter(value => value !== primary && (!prefix || `${prefix}${value}` !== primary));
    if (!values.length) return [];
    return [{key,rawValue:values,label:panel.field_labels[key] || field.label || key,
      value:values.map(value => presentationText(String(value),panel,key)).join('; ')}];
  });
}
