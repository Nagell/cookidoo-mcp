import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { describeError, fail, ok, presentRecipe } from "../results.js";
import { recipeId } from "../schemas.js";
import type { ToolContext } from "../server.js";

// The get_recipe tool.
export function registerGetRecipe(server: McpServer, ctx: ToolContext): void {
  const { store } = ctx;
  server.registerTool(
    "get_recipe",
    {
      title: "Read a Thermomix recipe",
      description: "Read one Created Recipe: name, ingredients, steps as parts (text, ingredient chips, settings), tools, times, yield and hints. The steps can be edited and sent back with update_recipe.",
      inputSchema: z.object({ id: recipeId }).strict(),
    },
    async ({ id }) => {
      try {
        ctx.checkRate();
        return ok(presentRecipe(await store.getRecipe(id), store.recipeUrl(id)));
      } catch (e) {
        return fail(describeError(e), { id });
      }
    },
  );
}
