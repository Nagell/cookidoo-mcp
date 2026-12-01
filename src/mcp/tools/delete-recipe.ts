import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { deleteConfirmed } from "../../services/recipes.js";
import { describeError, fail, ok } from "../results.js";
import { recipeId } from "../schemas.js";
import type { ToolContext } from "../server.js";

// The delete_recipe tool.
export function registerDeleteRecipe(server: McpServer, ctx: ToolContext): void {
  const { store } = ctx;
  server.registerTool(
    "delete_recipe",
    {
      title: "Delete a Thermomix recipe",
      description:
        "Permanently delete ONE Created Recipe. Ask the user to confirm first, naming the recipe. confirm_name must equal the recipe's exact name (read it with get_recipe or list_recipes); otherwise nothing is deleted. No bulk delete.",
      inputSchema: z.object({ id: recipeId, confirm_name: z.string().min(1).describe("The recipe's exact current name") }).strict(),
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    async ({ id, confirm_name }) => {
      try {
        ctx.checkRate();
        const { deleted, name } = await deleteConfirmed(store, id, confirm_name);
        if (!deleted) return fail(`Nothing deleted: confirm_name does not match the recipe's name "${name}"`, { id, name });
        return ok({ deleted: id, name });
      } catch (e) {
        return fail(describeError(e), { id });
      }
    },
  );
}
