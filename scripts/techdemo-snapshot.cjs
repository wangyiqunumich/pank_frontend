// Dev build only. Keep the generated result outside Git and out of the main bundle.
const {createHash} = require('node:crypto');
const {promisify} = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const fs = require('node:fs');
const path = require('node:path');
const source = 'https://pankgraph.org/pankgraph-production/api';
const saved = '/results/simple-qwen-49d74bc771454bd88367855567fd30a2%3Afinal?graph_revision=2';
const filename = 'adcy3-20261218.json';
const expected = '8348ed6562bce6c59e046cc38e7ae8da8aa3a1b3e3a6bf17e6fafc5dea299411';
const hash = data => createHash('sha256').update(data).digest('hex');
const pick = (record, keys) => Object.fromEntries(keys.map(k => [k, record[k]]));

async function download(url, body) {
  const args = ['-fsS', '--max-time', '20', '--retry', '1'];
  if (body) args.push('-H', 'Content-Type: application/json', '-H', 'Origin: https://pankgraph.org', '--data-binary', JSON.stringify(body));
  const {stdout} = await execFile('curl', [...args, url], {maxBuffer: 2 * 1024 * 1024});
  return stdout;
}

// Preserve the returned answer, evidence and renderer inputs. Omit conversations,
// service diagnostics, model accounting and fields unused by this result page.
async function snapshot(read) {
  const d = await read(saved);
  if (d.graph_revision !== 2 || d.status !== 'ready' || d.node_count !== 9 || d.edge_count !== 13
    || !d.title.startsWith('ADCY3 expression across pancreatic cell types/structures')) throw Error('Unexpected ADCY3 result');
  const result = pick(d, ['title','status','answer','kg_release','graph_revision','combined_query_result','xy_json',
    'edge_routes','display','completeness','component_status','node_count','edge_count']);
  result.metadata = {layout: d.metadata.layout};
  result.resources_tabs = pick(d.resources_tabs, ['references','pankbase_links','external_links','external_link_groups']);
  const sources = {};
  for (const key of ['hirn','glkb']) {
    sources[key] = pick(d.literature.sources[key], ['status','display_answer','references']);
  }
  result.literature = {status: d.literature.status, sources};
  const schema = await read('/viewer/v1/schema?release_id=' + encodeURIComponent(d.kg_release));
  const refs = [...result.combined_query_result.nodes, ...result.combined_query_result.edges].map(r => r.ref);
  const profiles = new Set(refs.map(ref => ref.kind + ':' + ref.type_id));
  schema.profiles = Object.fromEntries(Object.entries(schema.profiles).filter(([key]) => profiles.has(key)));
  for (const profile of Object.values(schema.profiles)) delete profile.examples;
  const cards = [];
  for (let i = 0; i < refs.length; i += 4) {
    cards.push(...await Promise.all(refs.slice(i, i + 4).map(ref =>
      read('/viewer/v1/inspect', {ref, release_id: d.kg_release}))));
  }
  return JSON.stringify({result,schema,cards});
}

async function publishSnapshot(destination) {
  // Reuse the immutable artifact on subsequent builds, even if result storage rotates.
  let data = await download('https://dev.pankgraph.org/techdemo/' + filename).catch(() => '');
  if (hash(data) !== expected) data = await snapshot(async (route, body) => JSON.parse(await download(source + route, body)));
  if (hash(data) !== expected) throw Error('ADCY3 snapshot changed. Refusing to publish unreviewed data.');
  fs.writeFileSync(path.join(destination, filename), data);
}
module.exports = {snapshot, publishSnapshot};
