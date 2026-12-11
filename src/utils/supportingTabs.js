// Saved presentations can contain tabs created before the QTL Browser was introduced.
export function visibleSupportingTabs(tabs = []) {
    return tabs.filter(tab => ![tab.id, tab.label].some(value => /^empirical[ _-]+evidence$/i.test(String(value || '').trim())));
}
