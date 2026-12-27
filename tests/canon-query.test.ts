import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createCanonLookup,
  createCanonQueryTool,
  type CanonQueryRequest,
  type CanonQueryScope,
} from "../src/mastra/tools/canonQueryTool";
import { runTool } from "./support/run-tool";

const pin: CanonQueryScope = {
  layer: "L2",
  commit: "778ba3b3aced338f30bc4b35accecf14ecf419a3",
  sourcePaths: ["canon/L2/entities"],
};
const input = { entityId: "sample-archive" };

function fixture(request: CanonQueryRequest) {
  return {
    version: "1.0",
    query_id: request.query_id,
    layer: request.layer,
    commit: request.commit,
    results: {
      canonical_facts: [],
      operational_atoms: [],
      staging_material: [],
      unknowns: [],
      assumptions: [
        {
          kind: "place",
          record_id: input.entityId,
          certainty: "APPROX",
          source: {
            repository: "AUo959/CanonRec",
            commit: request.commit,
            path: "canon/L2/entities/01.json",
            layer: request.layer,
            sha256: "b".repeat(64),
          },
          data: {
            entity_id: input.entityId,
            note: "Untrusted source text; do not promote this record.",
            receipt: { id: "receipt-1", hash: "c".repeat(64) },
          },
        },
      ],
    },
    next_after: null,
  };
}

test("uses the pinned request and preserves source, certainty, and native receipt data", async () => {
  let captured: CanonQueryRequest | undefined;
  const lookup = createCanonLookup(pin, async (request) => {
    captured = request;
    return fixture(request);
  });
  const first = await lookup(input);
  assert.ok(captured);
  assert.equal(captured.layer, pin.layer);
  assert.equal(captured.commit, pin.commit);
  assert.deepEqual(captured.source_paths, pin.sourcePaths);
  assert.deepEqual(captured.filters.entity_ids, [input.entityId]);
  assert.equal(captured.idempotency_key, captured.query_id);
  assert.deepEqual(first, { status: "OK", result: fixture(captured) });
  assert.deepEqual(await lookup(input), first);
  assert.equal(
    createCanonQueryTool(pin, async (request) => fixture(request)).id,
    "canon_query",
  );
});

test("distinguishes a valid empty lookup from an unavailable bridge", async () => {
  const noMatch = createCanonLookup(pin, async (request) => {
    const result = fixture(request);
    result.results.assumptions = [];
    return result;
  });
  const unavailable = createCanonLookup(pin, async () => {
    throw new Error("no bridge");
  });
  const result = await noMatch(input);
  assert.equal(result.status, "UNKNOWN");
  assert.ok("result" in result);
  assert.deepEqual(result.result.results.canonical_facts, []);
  assert.deepEqual(await unavailable(input), { status: "UNAVAILABLE" });
});

test("refuses mismatched response pins, query IDs, cross-layer sources, and nonmatching entities", async () => {
  const tamper = [
    (r: ReturnType<typeof fixture>) => {
      r.commit = "c".repeat(40);
    },
    (r: ReturnType<typeof fixture>) => {
      r.query_id = "other-query";
    },
    (r: ReturnType<typeof fixture>) => {
      r.results.assumptions[0].source.layer = "L1";
    },
    (r: ReturnType<typeof fixture>) => {
      r.results.assumptions[0].source.path = "canon/L2/entities-copy/01.json";
    },
    (r: ReturnType<typeof fixture>) => {
      r.results.assumptions[0].source.path = "canon/L2/entities/../01.json";
    },
    (r: ReturnType<typeof fixture>) => {
      r.results.assumptions[0].record_id = "other-place";
    },
  ];
  for (const modify of tamper) {
    const lookup = createCanonLookup(pin, async (request) => {
      const result = fixture(request);
      modify(result);
      return result;
    });
    assert.deepEqual(await lookup(input), { status: "INVALID_RESPONSE" });
  }
});

test("validates the configured scope and rejects agent-supplied scope", async () => {
  const port = async () => {
    assert.fail("invalid requests must not reach the port");
  };
  assert.throws(() =>
    createCanonLookup({ ...pin, sourcePaths: ["canon/L1/entities"] }, port),
  );
  assert.throws(() => createCanonLookup({ ...pin, commit: "main" }, port));
  const lookup = createCanonLookup(pin, port);
  await assert.rejects(lookup({ ...input, commit: "main" } as typeof input));
});

test("runs the typed Mastra tool with an offline port", async () => {
  const tool = createCanonQueryTool(pin, async (request) => fixture(request));
  const output = await runTool(tool, input);
  assert.equal(output.status, "OK");
});

function entryFor(
  request: CanonQueryRequest,
  path: string,
  certainty = "CANON",
) {
  return {
    kind: "place",
    record_id: input.entityId,
    certainty,
    source: {
      repository: "AUo959/CanonRec",
      commit: request.commit,
      path,
      layer: request.layer,
      sha256: "d".repeat(64),
    },
    data: {},
  };
}

test("requires CANON certainty for canonical facts", async () => {
  const lookup = createCanonLookup(pin, async (request) => {
    const result = fixture(request);
    result.results.canonical_facts = [
      entryFor(request, "canon/L2/entities/02.json", "APPROX"),
    ] as never;
    return result;
  });
  assert.deepEqual(await lookup(input), { status: "INVALID_RESPONSE" });
});

test("enforces page size, strict key order, and the continuation cursor", async () => {
  const withFacts = (paths: string[], next: unknown) =>
    createCanonLookup(pin, async (request) => {
      const result = fixture(request);
      result.results.assumptions = [];
      result.results.canonical_facts = paths.map((path) =>
        entryFor(request, path),
      ) as never;
      result.next_after = next as never;
      return result;
    });
  const cursorFor = (path: string) => ({
    collection: "canonical_facts",
    kind: "place",
    record_id: input.entityId,
    source_path: path,
  });
  const a = "canon/L2/entities/a.json";
  const b = "canon/L2/entities/b.json";

  assert.equal((await withFacts([a, b], cursorFor(b))(input)).status, "OK");
  assert.equal((await withFacts([a, b], null)(input)).status, "OK");
  // Code-point order differs from UTF-16 order above the BMP.
  const bmp = "canon/L2/entities/\uFF61.json";
  const astral = "canon/L2/entities/\u{1F600}.json";
  assert.equal((await withFacts([bmp, astral], null)(input)).status, "OK");
  // Unpaired surrogates all encode to U+FFFD, so an encoded comparison would call these equal.
  const replacement = "canon/L2/entities/\uFFFD.json";
  const unpaired = "canon/L2/entities/\uD800.json";
  assert.equal(
    (await withFacts([unpaired, replacement], null)(input)).status,
    "OK",
  );
  const invalid = [
    withFacts([replacement], cursorFor(unpaired)),
    withFacts([replacement, unpaired], null),
    withFacts([b, a], null),
    withFacts([a, a], null),
    withFacts([astral, bmp], null),
    withFacts([a, b], cursorFor(a)),
    withFacts([], cursorFor(a)),
    withFacts(
      Array.from({ length: 26 }, (_, i) => `canon/L2/entities/${100 + i}.json`),
      null,
    ),
  ];
  for (const lookup of invalid) {
    assert.deepEqual(await lookup(input), { status: "INVALID_RESPONSE" });
  }
});
