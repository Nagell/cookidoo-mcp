import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StepInput } from "../../domain/recipe-builder.js";
import type { Labels } from "../../i18n/index.js";
import { planCreate, RecipeNotFilledError, saveCreate, type CreatePlan } from "../../services/recipes.js";
import { guide } from "../guide.js";
import { describeError, fail, ok, reason } from "../results.js";
import { createSchema } from "../schemas.js";
import type { ToolContext } from "../server.js";

// The create_recipe tool.
export function registerCreateRecipe(server: McpServer, ctx: ToolContext, labels: Labels): void {
  const { store } = ctx;
  server.registerTool(
    "create_recipe",
    {
      title: "Create a Thermomix TM7 recipe",
      description: `Create a Created Recipe in the user's Cookidoo account for the TM7, with guided-cooking settings and ingredient chips. Returns id, url and warnings. Do not retry after an error: if the error contains an id, fix it with update_recipe; after a timeout, call list_recipes first to see whether the recipe already exists.\n\n${guide(labels)}`,
      inputSchema: createSchema,
    },
    async (input) => {
      const create = { ...input, steps: input.steps as StepInput[] };
      let plan: CreatePlan;
      try {
        ctx.checkRate();
        plan = planCreate(create, labels);
      } catch (e) {
        return fail(describeError(e));
      }
      try {
        return ok(await saveCreate(store, create, plan, { labels, lookup: ctx.lookup, explain: reason }));
      } catch (e) {
        if (e instanceof RecipeNotFilledError) {
          return fail(`${describeError(e.cause)}. The recipe was created but not filled in; fix it with update_recipe or delete it on the website.`, { id: e.id, url: e.url });
        }
        return fail(describeError(e));
      }
    },
  );
}
