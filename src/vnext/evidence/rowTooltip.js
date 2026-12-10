import {zeroPValue, ZERO_P_DISPLAY} from '../pValueDisplay';
// Declarative, source-row-only hover copy. No inference or data mutation.
export function rowTooltip(row, config, display = (_, value) => value) {
  if (!config) return undefined;
  const branch = (config.cases || []).find(rule => row[rule.field] === rule.equals);
  const template = branch?.template || config.template;
  if (!template) return undefined;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    const value = row[key];
    if (value == null || value === '') return config.missing_text || 'not recorded';
    if (zeroPValue(value,key)) return ZERO_P_DISPLAY;
    const format = config.formats?.[key];
    if (format && typeof value === 'number' && Number.isFinite(value)) {
      const scaled = value * (format.scale ?? 1);
      return (format.decimals != null ? scaled.toFixed(format.decimals) : Number(scaled.toPrecision(format.significant_digits || 5)).toString()) + (format.suffix || '');
    }
    return String(display(key,value));
  });
}
