import assert from "node:assert/strict";
import { test } from "node:test";
import type { Tool } from "@mastra/core/tools";
import { z } from "zod";
import { constellationStatusTool } from "../src/mastra/tools/constellationStatusTool";
import { contextualAwarenessTool } from "../src/mastra/tools/contextualAwarenessTool";
import { continuityManagementTool } from "../src/mastra/tools/continuityManagementTool";
import { crossPlatformTool } from "../src/mastra/tools/crossPlatformTool";
import { driftMonitoringTool } from "../src/mastra/tools/driftMonitoringTool";
import { ethicsProtocolTool } from "../src/mastra/tools/ethicsProtocolTool";
import { knowledgeQueryTool } from "../src/mastra/tools/knowledgeQueryTool";
import { perplexityResearchTool } from "../src/mastra/tools/perplexityResearchTool";
import { qgiaForecastTool } from "../src/mastra/tools/qgiaForecastTool";
import { quantumModelingTool } from "../src/mastra/tools/quantumModelingTool";
import { simulationTool } from "../src/mastra/tools/simulationTool";
import { symbolicCognitionTool } from "../src/mastra/tools/symbolicCognitionTool";
import { triluxOperationsTool } from "../src/mastra/tools/triluxOperationsTool";
import { useCaseAdaptationTool } from "../src/mastra/tools/useCaseAdaptationTool";
import { runTool } from "./support/run-tool";

const text = "align the relay fields with the station archive";
const ethicsContext = {
  toolName: "archive_reader",
  operation: "read",
  parameters: { id: 1 },
  userIntent: "help me read the archive",
};

// Each tool with its minimal input and the field that selects its operation.
const cases: [Tool<any, any>, Record<string, unknown>, string?][] = [
  [constellationStatusTool, {}],
  [contextualAwarenessTool, { currentInput: text }, "operation"],
  [continuityManagementTool, { contextVector: text }, "operation"],
  [crossPlatformTool, { sourceContent: text }, "operation"],
  [driftMonitoringTool, { currentState: text }, "operation"],
  [
    ethicsProtocolTool,
    { toolExecutionContext: ethicsContext },
    "validationMode",
  ],
  [knowledgeQueryTool, { query: text }],
  [perplexityResearchTool, { query: text }, "researchMode"],
  [qgiaForecastTool, { scenario: text, region: "europe", timeframe_months: 6 }],
  [quantumModelingTool, { problem: text }, "modelType"],
  [simulationTool, { scenario: text }, "simulationType"],
  [symbolicCognitionTool, { input: text }, "operation"],
  [
    triluxOperationsTool,
    { command: "+005//.", threadContext: text },
    "operation",
  ],
  [useCaseAdaptationTool, { request: text }, "domain"],
];

/** List every value the tool accepts for its operation field. */
function operations(tool: Tool<any, any>, field: string): string[] {
  const schema = tool.inputSchema?.["~standard"].jsonSchema.input({
    target: "draft-07",
  });
  const property = (schema?.properties as Record<string, unknown>)[field];
  return z.object({ enum: z.array(z.string()).min(1) }).parse(property).enum;
}

for (const [tool, input, field] of cases) {
  test(`${tool.id} output matches its schema for every operation`, async () => {
    // Without a key the research tool answers offline.
    delete process.env.PERPLEXITY_API_KEY;
    const inputs = field
      ? operations(tool, field).map((value) => ({ ...input, [field]: value }))
      : [input];
    for (const candidate of inputs) {
      assert.ok(await runTool(tool, candidate), JSON.stringify(candidate));
    }
  });
}
