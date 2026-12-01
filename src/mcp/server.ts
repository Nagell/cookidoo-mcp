// MCP server over Streamable HTTP, stateless: a fresh server and transport per
// request, so no session affinity is needed on Vercel.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import pkg from "../../package.json" with { type: "json" };
import { registerTools, type ToolContext } from "../tools.js";

export async function handleMcp(request: Request, ctx: ToolContext): Promise<Response> {
  const server = new McpServer({ name: "cookidoo-mcp", version: pkg.version });
  registerTools(server, ctx);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}
