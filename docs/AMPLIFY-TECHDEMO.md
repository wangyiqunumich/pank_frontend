# ADCY3 Tech Demo on dev

[Open the ADCY3 result](https://dev.pankgraph.org/techdemo/). The standard result page opens on scBrowser. Knowledge Graph, Genome Browser and QTL Browser remain available. The entry does not appear in navigation.

The dev hostname and exact entry path select the demo even when Amplify serves the root SPA document. Local packaging with `PANK_BUILD_TECHDEMO=1 npm run build` requires the marked demo document. Other hosts, ordinary results, query parameters and the former guide route cannot activate it.

The dev postbuild packages the saved ADCY3 result as `/techdemo/adcy3-20261218.json`. It contains the original overview, condition table, literature, links, graph coordinates, evidence schema and all 22 inspected cards. The browser reads one static file, without the source run or session IDs. Interactive browsers and explicit requests for deeper evidence tables still use their existing data services.

`scripts/techdemo-snapshot.cjs` reuses the published snapshot by SHA-256. For the first build or recovery it projects the reviewed revision of the production result and verifies the same hash before publishing. A new result requires reviewing the fields, changing the asset name and pinning the new digest. Generated snapshots stay outside Git.

The `techdemo` profile in the result page schema adds only scBrowser to the three visualizations in the saved result. The `registry` profile supports cross-module tests. Neither changes the regular `result` profile. The V3.5 preview label applies to the demo only. The source atlas remains `islet_of_Langerhans_scRNA_v3-4` and retains its original cache keys and outbound links.

Check `/techdemo/techdemo-release.json` against `/result-modules-release.json` for the deployed commit and enabled modules.
