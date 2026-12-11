# PanKgraph Query API

**POST** `https://api.pankgraph.org/12/14/26/query`

Query the public PanKgraph knowledge graph with read-only Cypher. No API key is required. You can retrieve nodes, relationships and their properties. The API does not provide access to PostgreSQL evidence tables or source files.

## Find a gene with curl

Run this command in Bash or Zsh to look up **CFTR**. Change the value of `symbol` to look up another gene.

```bash
curl -sS --fail-with-body 'https://api.pankgraph.org/12/14/26/query' \
  -H 'Content-Type: application/json' \
  -d '{
    "query": "MATCH (g:Gene {name:$symbol}) RETURN g.id AS id, g.chr AS chr LIMIT 1",
    "parameters": {"symbol": "CFTR"}
  }'
```

The response gives the Ensembl gene ID and chromosome. To save it as a file, add `-o result.json` immediately after `curl`.

```json
{
  "keys": ["id", "chr"],
  "records": [{"id": "ENSG00000001626", "chr": "7"}],
  "truncated": false,
  "max_records": 1000,
  "release_id": "PanKgraph_20261209_local_review"
}
```

- `keys` lists the columns in the order requested. Each object in `records` is one row.
- `truncated` indicates whether the API cut the response short. A query with `LIMIT 1` can return one row and `truncated: false` even if more matches exist.
- `max_records` is the API row cap. Record `release_id` with your results to identify the graph version you queried.

## Run a query in Python

This example uses only the Python 3 standard library. It sends one Cypher statement in `query` and binds `$symbol` to a value in the optional `parameters` object.

```python
import json
from urllib.request import Request, urlopen

URL = "https://api.pankgraph.org/12/14/26/query"

def query(cypher, parameters=None):
    body = {"query": cypher, "parameters": parameters or {}}
    request = Request(
        URL,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urlopen(request, timeout=20) as response:
        return json.load(response)

result = query(
    "MATCH (g:Gene {name:$symbol}) RETURN g.id AS id, g.chr AS chr LIMIT 1",
    {"symbol": "CFTR"},
)
print(result["records"])
```

## Example queries

To run any example below, replace the two arguments in the Python `query` call with the entire Cypher block enclosed in triple quotes. Use the same capitalization for labels, relationship types and property names.

### Retrieve the CFTR node by Ensembl ID

```cypher
MATCH (g:Gene {id: 'ENSG00000001626'})
RETURN g LIMIT 1
```

Read `records[0].g.properties.name` for the gene symbol and `records[0].g.properties.id` for the Ensembl ID. The outer `id` and `element_id` are Neo4j storage identifiers and can change across releases.

### Count genes on chromosome X

```cypher
MATCH (g:Gene {chr: 'X'})
RETURN count(g) AS genes
```

The example release contains **2,958** gene nodes on chromosome X.

### Find pancreatic eQTL variants for LIG3

```cypher
MATCH (v:variants)-[r:PART_OF_QTL_SIGNAL]->(g:Gene {name: 'LIG3'})
WHERE r.tissue_id = 'UBERON_0001264' AND r.qtl_type = 'eQTL'
RETURN DISTINCT v.id AS rsid
ORDER BY rsid LIMIT 20
```

The example release returns **rs2339123** and **rs28363289**. These variants have direct graph edges to LIG3. Additional credible-set members held only in evidence tables are outside the query scope.

### Find effector genes for type 1 diabetes

```cypher
MATCH (g:Gene)-[:EFFECTOR_GENE_OF]->(d:disease {id: 'MONDO_0005147'})
RETURN DISTINCT g.name AS gene
ORDER BY gene LIMIT 20
```

This returns the first 20 distinct gene symbols in alphabetical order. To retrieve the next page, replace `LIMIT 20` with `SKIP 20 LIMIT 20` and keep the same sort order.

### Link eQTL variants to hormone-mediated signaling

Follow two relationships through the same gene. The first connects a variant to a gene through an eQTL signal. The second connects that gene to the Gene Ontology term for hormone-mediated signaling.

```cypher
MATCH (v:variants)-[r:PART_OF_QTL_SIGNAL]->(g:Gene)
      -[:FUNCTION_ANNOTATION]->(p:GO_term {id: 'GO:0009755'})
WHERE r.qtl_type = 'eQTL'
RETURN DISTINCT v.id AS variant, g.name AS gene
ORDER BY gene, variant LIMIT 10
```

Each row is a variant–gene pair. The GO annotation applies to the gene.

## Explore the graph

These two queries return public graph counts computed at release time. A node may have multiple labels, so each row in the first query represents a combination of labels. The second query counts each directed relationship once.

**Count nodes by label combination**

```cypher
MATCH (n)
RETURN labels(n) AS NodeType, COUNT(n) AS Count
ORDER BY Count DESC
```

**Count relationships by type**

```cypher
MATCH ()-[r]->()
RETURN type(r) AS RelationshipType, COUNT(r) AS Count
ORDER BY Count DESC
```

**Inspect the properties of one gene**

```cypher
MATCH (g:Gene {name: 'CFTR'})
RETURN properties(g) AS gene LIMIT 1
```

**Inspect the properties of one effector gene relationship**

```cypher
MATCH (g:Gene)-[r:EFFECTOR_GENE_OF]->(d:disease {id: 'MONDO_0005147'})
RETURN g.name AS gene, properties(r) AS relationship_properties
ORDER BY gene LIMIT 1
```

Properties vary by record. Check the source, version and license fields where available. An empty `records` array means the query found no matches in the public graph. Donor, sample, metadata and provenance nodes, as well as KEGG pathways, are excluded.

## Supported syntax and limits

Use one connected `MATCH` pattern with up to three fixed-length relationships. You can filter with property maps or simple `WHERE` comparisons joined by `AND` or `OR`. Return fields with `RETURN`, `DISTINCT` and `AS`. Supported functions include `labels`, `type`, `properties`, `keys`, `count`, `min`, `max`, `sum` and `avg`.

The API rejects writes, procedures, subqueries, variable-length paths and multiple statements. Use scalar parameter values.

| Resource | Limit |
| --- | --- |
| Request | 32 KiB of JSON and 8,192 characters of Cypher |
| Query | 10 seconds per transaction and up to 24 return expressions |
| Response | 1,000 rows or approximately 4 MiB, whichever comes first |
| Pagination | `SKIP` up to 10,000 rows with a consistent `ORDER BY` |
| Traffic | 30 requests per minute per IP address and up to 3 concurrent queries across the service |

## Troubleshooting

| HTTP status | What to try |
| --- | --- |
| 400 | Check the JSON, parameter names, supported syntax and capitalization. |
| 405 | Send a POST request. Opening the URL in a browser sends GET. |
| 413 | Reduce the JSON request size. |
| 415 | Set `Content-Type` to `application/json`. |
| 429 | Pause before retrying and reduce concurrent requests. |
| 503 | The graph is temporarily unavailable. Retry later. |
| 504 | Narrow the pattern with a gene ID, tissue or other selective filter. |
