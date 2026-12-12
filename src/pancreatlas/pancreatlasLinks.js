// Pancreatlas pages that PanKgraph links to. Pancreatlas has no login of its own, so PanKgraph
// requires sign-in to open them and records each one through the PanKgraph user API.
export const PANCREATLAS_ORIGIN = 'https://www.pancreatlas.org';
const HOSTS = ['pancreatlas.org', 'www.pancreatlas.org'];

/** True for https links to Pancreatlas; the access log refuses anything else. */
export function isPancreatlasUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && HOSTS.includes(url.hostname)
      && !url.username && !url.password && url.port === '';
  } catch (_) {
    return false;
  }
}

/**
 * An image page, from Pancreatlas's public routes: /datasets/<dataset>/explore/<image>, or
 * /explore-all-images/<image> when there is no dataset. How Pancreatlas puts label groups
 * (cell types) into a URL is not known yet, so pass them to PancreatlasLink to be recorded.
 */
export function pancreatlasImageUrl({ datasetId, imageId }) {
  const image = encodeURIComponent(String(imageId));
  return datasetId == null
    ? `${PANCREATLAS_ORIGIN}/explore-all-images/${image}`
    : `${PANCREATLAS_ORIGIN}/datasets/${encodeURIComponent(String(datasetId))}/explore/${image}`;
}

// A real public dataset page, for the profile page's test link until PanKgraph pages link
// to Pancreatlas images.
export const SAMPLE_PANCREATLAS_URL = `${PANCREATLAS_ORIGIN}/datasets/1138/explore`;

/** Short description of a recorded page, e.g. "Image 24015 · dataset 1138". */
export function describePancreatlasPage(item) {
  const dataset = item.dataset_id ? ` · dataset ${item.dataset_id}` : '';
  if (item.resource_type === 'image') return `Image ${item.image_id}${dataset}`;
  if (item.resource_type === 'omics') return `Omics ${item.omics_id}${dataset}`;
  if (item.resource_type === 'dataset') return `Dataset ${item.dataset_id}`;
  try {
    return new URL(item.url).pathname;
  } catch (_) {
    return item.url;
  }
}
