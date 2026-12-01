import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { describeError, fail, ok } from "../results.js";
import type { ToolContext } from "../server.js";

// The list_recipes tool.
export function registerListRecipes(server: McpServer, ctx: ToolContext): void {
  const { store } = ctx;
  server.registerTool(
    "list_recipes",
    {
      title: "List Thermomix recipes",
      description: "List the user's Created Recipes (id, name, last change, url) and the account's recipe limit.",
      inputSchema: z.object({}).strict(),
    },
    async () => {
      try {
        ctx.checkRate();
        const { items, limit } = await store.listRecipes();
        return ok({ count: items.length, limit, recipes: items });
      } catch (e) {
        return fail(describeError(e));
      }
    },
  );
}
