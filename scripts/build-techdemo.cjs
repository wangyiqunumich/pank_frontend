// Publish a dedicated entry document for the already-built dev application.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const config = require('../config/techdemo.json');
const resultPageProfile = require('../src/vnext/schema/resultPageProfile');
const surface = require('../src/vnext/schema/release_surface.json');
const root = path.resolve(__dirname, '..');
const build = path.join(root, 'build');
const destination = path.join(build, 'techdemo');
for (const name of ['tech_demo', 'hirn-index.html']) {
  fs.rmSync(path.join(build, name), {recursive: true, force: true});
}
const devBuild = process.env.AWS_BRANCH === config.source_branch;
const localPreview = !process.env.AWS_BRANCH && process.env.PANK_BUILD_TECHDEMO === '1';
if (!surface.demo_enabled || !(devBuild || localPreview)) {
  fs.rmSync(destination, {recursive: true, force: true});
  process.exit(0);
}

const html = fs.readFileSync(path.join(build, 'index.html'), 'utf8');
if (!html.includes('<head>') || !html.includes('src="/static/')) {
  throw new Error('Expected root-hosted React assets in the development build');
}
fs.mkdirSync(destination, {recursive: true});
fs.writeFileSync(path.join(destination, 'index.html'),
  html.replace('<head>', '<head><meta name="pankgraph-page" content="techdemo">'));

// Use the same browser builds as regular results, with the demo-relative base.
for (const folder of ['scbrowser', 'pankbase-browser']) {
  const browser = path.join(build, folder);
  const entry = JSON.parse(fs.readFileSync(path.join(browser, 'embed.json'), 'utf8'));
  if (entry.version !== 1 || !entry.html.startsWith('<!doctype html')) throw new Error('Missing module entry: ' + folder);
  fs.cpSync(browser, path.join(destination, folder), {recursive: true});
}
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
const schema = resultPageProfile('techdemo');
const modules = schema.main_visuals.default_order.filter(id => {
  const item = schema.main_visuals.items[id];
  return item.extension && item.enabled && !item.hidden;
});
fs.writeFileSync(path.join(destination, 'techdemo-release.json'), JSON.stringify({
  ...config, source_commit: commit, host_commit: commit, schema_version: schema.schema.version, modules,
  display_release: 'V' + schema.main_visuals.items.single_cell_browser.demo_source.data_version,
  built_at: new Date().toISOString(),
}, null, 2) + '\n');
require('./techdemo-snapshot.cjs').publishSnapshot(destination).catch(error => {
  console.error('ADCY3 demo packaging failed', error.message);
  process.exitCode = 1;
});
