import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { verifyToken } from "../http/auth.js";
import { TwiggyError } from "../errors.js";
import { createMcpServer } from "./server.js";

const rpcError = (res: Response, status: number, message: string) =>
  res.status(status).json({ jsonrpc: "2.0", error: { code: status === 401 ? -32001 : -32000, message }, id: null });

/** Streamable HTTP without sessions: every request carries its own token, so any instance can answer any request. */
export async function handleMcp(req: Request, res: Response) {
  let userId: string;
  try {
    userId = await verifyToken(req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1], "twiggy-mcp");
  } catch (error) {
    if (!(error instanceof TwiggyError)) throw error;
    res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy", error="invalid_token"');
    rpcError(res, 401, error.message);
    return;
  }
  if (req.method !== "POST") { // no server-initiated stream and no session to delete
    res.setHeader("Allow", "POST");
    rpcError(res, 405, "This server is stateless. Use POST.");
    return;
  }
  const server = createMcpServer(userId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void transport.close(); void server.close(); });
  await server.connect(transport as Parameters<typeof server.connect>[0]);
  await transport.handleRequest(req, res, req.body);
}
