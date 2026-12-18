# ADCY3 Tech Demo on dev

[Open the ADCY3 result](https://dev.pankgraph.org/techdemo/). The standard result page opens on scBrowser. The Knowledge Graph tab remains available. The entry does not appear in navigation.

The dev hostname and exact entry path select the demo even when Amplify serves the root SPA document. Local packaging with `PANK_BUILD_TECHDEMO=1 npm run build` requires the marked demo document. Other hosts, ordinary results, query parameters and the former guide route cannot activate it.

`src/vnext/techdemoApi.js` pins one saved dev result at graph revision 2. The demo reads the existing result and viewer data through the same-origin dev API. It does not invoke the agent. Keep the saved result available when rotating dev storage.

The `techdemo` profile in the result page schema permits only scBrowser. The `registry` profile supports cross-module tests. Neither changes the regular `result` profile. The V3.5 preview label applies to the demo only. The source atlas remains `islet_of_Langerhans_scRNA_v3-4` and retains its original cache keys and outbound links.

Check `/techdemo/techdemo-release.json` against `/result-modules-release.json` for the deployed commit and enabled modules.
