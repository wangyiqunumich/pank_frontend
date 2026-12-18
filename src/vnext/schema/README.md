# Result page presentation schema

Edit `result_page_schema.json` and rebuild the frontend to change presentation.
The selector in `resultPageSchema.js` checks each visual's requirements; the
scBrowser React panel and Vue browser share the same schema via `scBrowserConfig.js`.

## Single-cell browser

All fields below are under `main_visuals.items.single_cell_browser`:

- `enabled` and `hidden`: enable or suppress the main tab.
- `requires: ["rna_expression_pair"]`: require a supported RNA gene/cell pair.
  Detection, enrichment, expression and marker edges are registered in
  `kg_relation_types`; canonical names match case-insensitively. ATAC is excluded.
- `selection.default_pair`: `first_available_in_graph_order`. The first eligible
  pair initializes the gene and cell type without reshuffling on rerender.
- `wording`: shared display text. The regular viewer interpolates
  `display_release` into `atlas_label`.
- `demo_source`: the public PanKbase record used by the ADCY3 Tech Demo only.
  The Source tab uses the same five fields as QTL Browser. Both external links
  use `dataset_id` with the current gene. The PanKbase catalog lists
  `islet_of_Langerhans_scRNA_v3-5`. The old 3.4 browser link selected `HPAP_v1`
  when checked on 2026-12-18.

The worker and expression cache remain pinned to `islet_of_Langerhans_scRNA_v3-4`.
The displayed coordinates, cell types and ADCY3 expression matched the public
3.5 atlas for all 448,935 cells on 2026-12-18. This check covers the demo
projection only. See `single-cell-browser/DATA-PROCESSING.md` for atlas upgrades.

Validate with the vNext schema and browser tests. Rebuild to publish schema edits to both bundles.

## QTL fine-mapping

`main_visuals.items.qtl_fine_mapping` owns the production QTL visual:

- `enabled`, `hidden`, `requires` and `kg_relation_types` control activation. A
  returned `PART_OF_QTL_SIGNAL` or `PART_OF_QTL` edge activates the tab even if its
  source metadata is missing, in which case an explicit unavailable message appears.
- `sources` contains the four existing production QTL source aliases, display
  labels and exact S3 folders. `context_fields` controls the recorded context shown.
  Request keys use the returned source and credible-set ID; no set is guessed.
- `selection` documents first-in-graph-order initialization and deduplication by
  source/set. The source picker allows switching between distinct pairs.
- `request` records the existing AWS **production** `/typeToImage` endpoint,
  `manhattan` image type, timeout, response limit and memory-cache limit. The API
  returns plain base64 with an image/jpeg content type; quoted JSON base64 is also
  accepted. No credentials, Cypher, new graph retrieval or model work is sent.
- `plot` records the production renderer's three tracks, LD color/lead-marker
  semantics and editable maximum display height. These statistical descriptors
  describe the AWS image; changing them does not change the AWS renderer itself.
- `wording` owns title, full description, source-picker label, image accessibility
  text, loading/failure/missing-context messages, expansion and download labels.
- `download_origin` binds exact source/set downloads to the existing public S3
  origin. `supporting_material: main_visual_only` promotes the matching QTL plot
  out of supporting material; other empirical sources and raw downloads remain.

The frontend displays the original AWS image rather than reconstructing its
statistics, LD or axes. The previous vNext coordinate-based two-track image remains
in the saved resource payload but is not shown for the promoted QTL source/set.

`single_cell_browser.full_view` controls the compact browser tab: compact styling,
context-note/badge visibility, no pair-navigation row and space reserved above the
plot. Its `external_browser` owns the Integrated Cell Browser URL and query-parameter
names/aliases. The inline header link follows the current explored gene and the
actual atlas ID. `wording.header_browser_link`, `expression_description` and
`expression_badge` own the associated text. Display V3.3 does not alter dataset identity.

## Source-data downloads

`ai_summary.insertions.raw_data_download.file_table` owns the file-table columns,
format tags, action/status labels, bulk threshold, request timeout and response
media types. It records Zhiyuan's October 5 atlas design as its reference.
`resultPageSchema.js` passes the original `download_name` as `filename`, the
validated media type as `mediaType`, and source/cohort context as `contextLabel`.
Long names and descriptions are truncated with full-text tooltips. Styling lives
in the scoped `SourceData.css`, including compact icon actions below 340px.

Existing availability, asset-kind, media-type and URL gates remain authoritative;
unavailable assets are omitted. Download actions fetch the registered same-origin
resource and hand its successful file response to the browser with the original
filename. Failed requests are retryable. “Downloaded” means browser handoff, not
confirmed saving to disk. Download all appears for two or more files and fetches
sequentially; browser multiple-download restrictions still apply. No atlas demo
files, simulated delays, inferred source URLs or extra retrieval are used.

The scBrowser shows one initialized gene/cell context. `full_view.pair_navigation`
is `none`; there is no pair carousel, even when several expression edges exist.
The header label is controlled by `wording.header_browser_link`.

`full_view.expression_cache` controls the same-origin gene-vector endpoint,
enablement, default-gene prefetch and upstream fallback. See
`single-cell-browser/DATA-PROCESSING.md` for version preparation, cache provenance,
refresh behavior and prewarming.

## Main visualization tabs

All modules use their persistent main tabs. Graph-adjacent visualization previews,
preview launchers and preview-specific rendering modes have been removed. New
modules must not reserve or overlay graph space. Switching main tabs preserves
the graph camera and mounted module state.

`main_visuals.tab_switch` owns the main switcher accessibility label and scrollable
tabs. QTL `layout` records compact headers, contained image scaling and source
details. Its `wording` owns the title, description, legend and download labels.
