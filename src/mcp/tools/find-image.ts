import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { findImages } from "../../services/images.js";
import { fail, ok, reason } from "../results.js";
import type { ToolContext } from "../server.js";

// The find_image tool.
export function registerFindImage(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "find_image",
    {
      title: "Find a recipe photo",
      description:
        "Search openly licensed photos (Openverse: CC0, public domain, CC BY, CC BY-SA; non-commercial licenses only with allow_nc). Returns up to 5 results with license, creator and source. Pick the best match and pass it unchanged as `image` to create_recipe or update_recipe; the credit line is added to the hints automatically. Tell the user whose photo it is.",
      inputSchema: z.object({ query: z.string().min(1).describe("What the dish looks like, e.g. 'lentil soup'"), allow_nc: z.boolean().optional() }).strict(),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query, allow_nc }) => {
      try {
        ctx.checkRate();
        return ok({ results: await findImages(query, allow_nc) });
      } catch (e) {
        return fail(reason(e));
      }
    },
  );
}
