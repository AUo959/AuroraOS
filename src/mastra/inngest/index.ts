import { inngest } from "./client";
import { init, InngestWorkflow } from "@mastra/inngest";
import { registerApiRoute as originalRegisterApiRoute } from "@mastra/core/server";
import { type Mastra } from "@mastra/core";
import { type Inngest, InngestFunction, NonRetriableError } from "inngest";
import { serve as originalInngestServe } from "inngest/hono";

// Initialize Inngest with Mastra to get Inngest-compatible workflow helpers
const {
  createWorkflow: originalCreateWorkflow,
  createStep,
  cloneStep,
} = init(inngest);

// The cast keeps the generic step types, which spreading the parameters would lose.
export const createWorkflow = ((
  params: Parameters<typeof originalCreateWorkflow>[0],
) =>
  originalCreateWorkflow({
    ...params,
    retryConfig: {
      attempts: 3,
      ...(params.retryConfig ?? {}),
    },
  })) as typeof originalCreateWorkflow;

// Export the Inngest client and Inngest-compatible workflow helpers
export { inngest, createStep, cloneStep };

const inngestFunctions: InngestFunction.Any[] = [];

// Create a middleware for Inngest to be able to route triggers to Mastra directly.
export function registerApiRoute<P extends string>(
  ...args: Parameters<typeof originalRegisterApiRoute<P>>
): ReturnType<typeof originalRegisterApiRoute<P>> {
  const [path, options] = args;
  if (path.startsWith("/api/") || typeof options !== "object") {
    // This will throw an error.
    return originalRegisterApiRoute(...args);
  }
  inngestFunctions.push(
    inngest.createFunction(
      {
        id: `api-${path.replace(/^\/+/, "").replaceAll(/\/+/g, "-")}`,
        name: path,
        triggers: [
          {
            event: `event/api.${path.replace(/^\/+/, "").replaceAll(/\/+/g, ".")}`,
          },
        ],
      },
      async ({ event, step }) => {
        await step.run("forward request to Mastra", async () => {
          // It is hard to obtain an internal handle on the Hono server,
          // so we just forward the request to the local Mastra server.
          const response = await fetch(`http://localhost:5000${path}`, {
            method: event.data.method,
            headers: event.data.headers,
            body: event.data.body,
          });

          if (!response.ok) {
            if (
              (response.status >= 500 && response.status < 600) ||
              response.status == 429 ||
              response.status == 408
            ) {
              // 5XX, 429 (Rate-Limit Exceeded), 408 (Request Timeout) are retriable.
              throw new Error(
                `Failed to forward request to Mastra: ${response.statusText}`,
              );
            } else {
              // All other errors are non-retriable.
              throw new NonRetriableError(
                `Failed to forward request to Mastra: ${response.statusText}`,
              );
            }
          }
        });
      },
    ),
  );

  return originalRegisterApiRoute(...args);
}

export function registerCronWorkflow(cronExpression: string, workflow: any) {
  const f = inngest.createFunction(
    {
      id: "cron-trigger",
      triggers: [{ event: "replit/cron.trigger" }, { cron: cronExpression }],
    },
    async ({ event, step }) => {
      const run = await workflow.createRun();
      const result = await run.start({ inputData: {} });
      return result;
    },
  );
  inngestFunctions.push(f);
}

export function inngestServe({
  mastra,
  inngest,
}: {
  mastra: Mastra;
  inngest: Inngest;
}): ReturnType<typeof originalInngestServe> {
  const wfs = mastra.listWorkflows();

  const functions = new Set<InngestFunction.Any>();
  for (const wf of Object.values(wfs)) {
    if (!(wf instanceof InngestWorkflow)) {
      continue;
    }
    wf.__registerMastra(mastra);
    for (const f of wf.getFunctions()) {
      functions.add(f);
    }
  }
  for (const fn of inngestFunctions) {
    functions.add(fn);
  }
  let serveOrigin: string | undefined = undefined;
  if (process.env.NODE_ENV === "production") {
    if (process.env.REPLIT_DOMAINS) {
      serveOrigin = `https://${process.env.REPLIT_DOMAINS.split(",")[0]}`;
    }
  } else {
    serveOrigin = "http://localhost:5000";
  }
  return originalInngestServe({
    client: inngest,
    functions: Array.from(functions),
    serveOrigin,
  });
}
