### PanKgraph Query API

Send a read-only Cypher query to the public PanKgraph graph over HTTPS. No API key is required. This endpoint returns Neo4j nodes, relationships and scalar values. It provides no access to PostgreSQL, SQL evidence tables or source files.

#### Run a query

**POST** `https://api.pankgraph.org/12/14/26/query`

Look up CFTR by gene symbol. Copy this command into a Bash or Zsh terminal.

```bash
curl --fail-with-body -sS 'https://api.pankgraph.org/12/14/26/query' \
  -H 'Content-Type: application/json' \
  -d '{"query":"MATCH (g:Gene {name:$symbol}) RETURN g.id AS id, g.name AS gene, g.chr AS chr LIMIT 1","parameters":{"symbol":"CFTR"}}'
```

Use `query` for a single Cypher statement. The optional `parameters` object binds scalar values to names prefixed with `$` in the query. To save the response, append ` > result.json` to the command.

```json
{
  "keys": ["id", "gene", "chr"],
  "records": [{"id": "ENSG00000001626", "gene": "CFTR", "chr": "7"}],
  "truncated": false,
  "max_records": 1000,
  "release_id": "PanKgraph_20261209_local_review"
}
```

Read rows from `records`. An empty array means there were no matches in the public graph. If `truncated` is true, refine your filters or return fewer fields. The endpoint date identifies the API version. Use `release_id` to identify the underlying data.

#### Explore the graph

The following examples are Cypher statements. Supply each as the value of `query`, using your client's JSON encoder. Labels, relationship types and properties are case-sensitive. Use `Gene` for genes.

**Count nodes by label combination**

```cypher
MATCH (n)
RETURN labels(n) AS NodeType, COUNT(n) AS Count
ORDER BY Count DESC
```

**Count directed relationships by type**

```cypher
MATCH ()-[r]->()
RETURN type(r) AS RelationshipType, COUNT(r) AS Count
ORDER BY Count DESC
```

These two inventories are computed for the public graph at release time. Donor, sample, metadata, provenance nodes and KEGG pathways are outside this query scope. Returned annotations retain their source and license fields where available.

**Inspect a gene's properties**

```cypher
MATCH (n:Gene)
RETURN properties(n) LIMIT 1
```

**Inspect an effector gene relationship**

```cypher
MATCH ()-[r:EFFECTOR_GENE_OF]->()
RETURN properties(r) LIMIT 1
```

#### Example queries

**Retrieve the CFTR gene node by Ensembl ID**

```cypher
MATCH (g:Gene {id:'ENSG00000001626'})
RETURN g LIMIT 1
```

For a complete node, read `records[0].g.properties.id` for the biological identifier. The outer `id` and `element_id` describe Neo4j storage and can change between releases. A relationship has a `type`, endpoint identifiers and `properties`.

**Count genes on chromosome X**

```cypher
MATCH (g:Gene {chr:'X'})
RETURN count(g) AS genes
```

**Find pancreatic eQTL variants for LIG3**

```cypher
MATCH (v:variants)-[r:PART_OF_QTL_SIGNAL]->(g:Gene {name:'LIG3'})
WHERE r.tissue_id = 'UBERON_0001264' AND r.qtl_type = 'eQTL'
RETURN DISTINCT v.id AS rsid
ORDER BY rsid LIMIT 20
```

This query returns variants represented by graph edges. It does not enumerate additional credible-set members stored in evidence tables.

**Find effector genes for type 1 diabetes**

```cypher
MATCH (g:Gene)-[:EFFECTOR_GENE_OF]->(d:disease {id:'MONDO_0005147'})
RETURN DISTINCT g.name AS gene
ORDER BY gene LIMIT 20
```

**Find eQTL variants linked to genes annotated with hormone-mediated signaling**

```cypher
MATCH (v:variants)-[r:PART_OF_QTL_SIGNAL]->(g:Gene)-[:FUNCTION_ANNOTATION]->(p:GO_term {id:'GO:0009755'})
WHERE r.qtl_type = 'eQTL'
RETURN DISTINCT v.id AS rsid, g.name AS gene LIMIT 10
```

#### Supported syntax and limits

- Use one connected `MATCH` pattern with up to three fixed-length relationships, optional property maps, simple `WHERE` comparisons joined by `AND` or `OR`, and `RETURN`. You can use `DISTINCT`, `AS`, `ORDER BY`, `SKIP` up to 10,000 and `LIMIT`.
- Functions include `labels`, `type`, `properties`, `keys`, `count`, `min`, `max`, `sum` and `avg`. Use a stable sort before paging. Full Cypher features such as procedures, subqueries, variable-length paths, writes and multiple statements are unavailable.
- Requests are limited to 32 KiB and 8,192 query characters. Each query has a 10-second transaction timeout. Responses are capped at 1,000 rows and approximately 4 MiB.
- Allow 30 requests per minute per IP address and up to three concurrent requests. On HTTP 429, wait before retrying.

#### Troubleshooting

| HTTP status | What to do |
| --- | --- |
| 400 | Check the JSON, parameters, supported syntax, labels and properties. |
| 405 | Use POST. |
| 413 or 415 | Reduce the request size or set Content-Type to application/json. |
| 429 | Slow down and retry later. |
| 503 | The read-only graph is unavailable. Retry later. |
| 504 | Narrow the pattern or add a selective filter to reduce query time. |
