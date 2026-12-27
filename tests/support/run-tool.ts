import assert from "node:assert/strict";
import type { Tool } from "@mastra/core/tools";

/** Run a tool with raw input and fail if its input or output is rejected. */
export async function runTool<Input, Output>(
  tool: Pick<Tool<Input, Output>, "id" | "execute">,
  input: Partial<Input>,
): Promise<Output> {
  assert.ok(tool.execute, `${tool.id} has no execute function`);
  // Mastra applies the input schema's defaults before it calls the tool.
  const result = await tool.execute(input as Input, {});
  // It also returns schema failures as a value instead of throwing.
  const failure = result as { error?: unknown; message?: string } | undefined;
  assert.ok(
    failure !== undefined && failure.error !== true,
    `${tool.id}: ${failure?.message ?? "no output"}`,
  );
  return result as Output;
}
