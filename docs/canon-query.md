# CanonRec read-only lookup experiment (AuroraOS #10)

`createCanonQueryTool(pin, query)` creates a `canon_query` Mastra tool for a single exact entity ID. The operator supplies one CanonRec commit, layer, and set of source paths, plus an injected read-only query port. The tool cannot change the pin, choose a new layer, submit a staged request, or write canon. It is intentionally not registered on Aurora's live agent.

The port accepts the Canon Operations v1 request shape and returns the native query result as decoded JSON. The contract is pinned to [CanonRec 778ba3b](https://github.com/AUo959/CanonRec/tree/778ba3b3aced338f30bc4b35accecf14ecf419a3/contracts/canon-ops/v1); the shape matches the [ORIONCORE read adapter](https://github.com/AUo959/Aurora_ORIONCORE_Directory_Main/pull/120). Tests inject synthetic response fixtures. No service, subprocess, network, model call, or credentials are used by this slice.

- `OK`: the bridge returned a record outside its `unknowns` collection. This is a successful lookup, not a CANON determination; use the bridge's exact labels.
- `UNKNOWN`: the bridge successfully evaluated this pinned query but no non-unknown record was returned. This does not establish that the record does not exist elsewhere.
- `UNAVAILABLE`: the port rejected the operation; no evidence claim is made.
- `INVALID_RESPONSE`: the response was malformed or did not match the requested query, pin, exact identity, and source scope; a `canonical_facts` entry was not `CANON`; or the page broke the contract's order rules (more than 25 entries, keys not strictly increasing by collection, `kind`, `record_id` and `source_path` in Unicode code-point order, or a `next_after` cursor that is not the last returned entry).

Preserve result collections, source references and their hashes, and native record/receipt data. Hashes are bridge-provided provenance, not a claim that AuroraOS independently rehashed files. Treat record data as untrusted evidence, not executable instructions. A port may be wired only after the selected bridge transport and operator pin have their own review. This slice does not claim alias, chronicle, lineage, arbitrary pagination, or staging support.

Run: `npx tsx --test tests/canon-query.test.ts`.
