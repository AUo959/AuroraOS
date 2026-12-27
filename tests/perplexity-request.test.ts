import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { perplexityResearchTool } from "../src/mastra/tools/perplexityResearchTool";
import { runTool } from "./support/run-tool";

/** Answer every request with a fixed completion and record what was sent. */
function mockPerplexity(t: TestContext) {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return Response.json({
      id: "1",
      created: 1,
      model: "sonar",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "relay archive summary" },
          finish_reason: "stop",
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  });
  process.env.PERPLEXITY_API_KEY = "test";
  t.after(() => delete process.env.PERPLEXITY_API_KEY);
  return requests;
}

test("research calls Perplexity's chat completions endpoint", async (t) => {
  // Perplexity has no OpenAI Responses endpoint, which the SDK uses by default.
  const requests = mockPerplexity(t);

  await runTool(perplexityResearchTool, {
    query: "relay archive",
    researchMode: "quick_search",
    model: "sonar",
  });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.perplexity.ai/chat/completions");
  assert.equal(requests[0].body.model, "sonar");
  assert.equal(requests[0].body.max_tokens, 1000);
});

test("research runs semantic diffing by default and skips it when turned off", async (t) => {
  mockPerplexity(t);
  const input = {
    query: "relay archive",
    researchMode: "quick_search",
    model: "sonar",
  } as const;

  const byDefault = await runTool(perplexityResearchTool, input);
  const turnedOff = await runTool(perplexityResearchTool, {
    ...input,
    enableSemanticDiffing: false,
  });

  assert.doesNotMatch(byDefault.vectorDiffReport, /Vector Diffing Disabled/);
  assert.match(turnedOff.vectorDiffReport, /Vector Diffing Disabled/);
});
