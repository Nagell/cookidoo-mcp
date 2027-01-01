import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { describeError, fail, ok } from "../results.js";
import type { ToolContext } from "../server.js";

// The account_settings tool.
export function registerAccountSettings(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "account_settings",
    {
      title: "Open the Cookidoo account settings",
      description:
        "Get a link to the settings page of this connector, for the user to open in a browser. Use it when the user wants to change their Cookidoo country or language, log in to Cookidoo again, see or disconnect connected AI apps, or delete their data. The link works once, is valid for 15 minutes and must not be shared: whoever opens it gets into the settings. Changes nothing itself. Never ask for a Cookidoo password in the chat.",
      inputSchema: z.object({}).strict(),
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        ctx.checkRate();
        return ok({ url: await ctx.accountLink(), note: "Give this link to the user. It works once, is valid for 15 minutes and should not be shared." });
      } catch (e) {
        return fail(describeError(e));
      }
    },
  );
}
