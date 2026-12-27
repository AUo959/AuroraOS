import assert from "node:assert/strict";
import { test } from "node:test";
import { perplexityResearchTool } from "../src/mastra/tools/perplexityResearchTool";
import { runTool } from "./support/run-tool";

test("research calls Perplexity's chat completions endpoint", async (t) => {
  // Perplexity has no OpenAI Responses endpoint, which the SDK uses by default.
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
