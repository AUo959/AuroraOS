import assert from "node:assert/strict";
import { test } from "node:test";
import { mastra } from "../src/mastra/index";

test("custom routes stay outside the prefix Mastra reserves", () => {
  const paths = (mastra.getServer()?.apiRoutes ?? []).map(({ path }) => path);
  assert.ok(paths.includes("/inngest/api"));
  assert.ok(paths.includes("/webhooks/slack/action"));
  // Mastra refuses to start the server if a custom route is under /api.
  assert.deepEqual(
    paths.filter((path) => path === "/api" || path.startsWith("/api/")),
    [],
  );
});
