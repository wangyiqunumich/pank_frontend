// Existing supplementary-panel structure and styles retained; data comes from /api/results.
import ExternalLinksPanel from './ExternalLinksPanel';
import { normalizeExternalLinks } from './externalLinks';
import React from 'react';
export function useResourcePanels(referenceData = {}, resourceStatus, options) {
    const debug = false;
    const referencesLoading = resourceStatus === 'pending';
    const referencesItems = Object.values(referenceData.references || {}).map((ref, i) => ({ ...ref, id: ref.citation_number || i + 1, href: /^https?:\/\//i.test(ref.href || ref.url || '') ? (ref.href || ref.url) : undefined, anchorId: ref.anchorId || `reference-item-main-${ref.pmid || ref.id || i}-${i + 1}` }));
    const pankbaseItems = (referenceData?.pankbase_links || []).map((link, index) => ({
        id: index + 1,
        title: link[0],
        subtitle: link[1],
        href: link[1],
    }));

    const externalGroups = normalizeExternalLinks(referenceData);

    const registeredTabs = {
        references: (referencesItems.length || referencesLoading || debug) ? { label: 'References', items: referencesItems } : null,
        pankbase_links: pankbaseItems.length ? { label: 'Pankbase Links', items: pankbaseItems } : null,
        external_links: externalGroups.length ? { label: 'External Links', content: <ExternalLinksPanel key={externalGroups.map(group => group.entries.map(entry => entry.url).join('|')).join(';')} groups={externalGroups} /> } : null,
    };
    const evidenceTabs = Array.isArray(options?.tabs)
        ? options.tabs.map(({ id, label }) => registeredTabs[id] ? { ...registeredTabs[id], id, label: label || registeredTabs[id].label } : null).filter(Boolean)
        : Object.entries(registeredTabs).filter(([, tab]) => tab).map(([id, tab]) => ({ ...tab, id }));

    return { tabs: evidenceTabs, references: referencesItems, popup: null };
}
