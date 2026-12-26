import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { verifyToken } from "../http/auth.js";
import { address, Counter, tooMany } from "../http/rate-limit.js";
import { config } from "../config.js";
import { TwiggyError } from "../errors.js";
import { audit } from "../log.js";
import { createMcpServer } from "./server.js";

const rpcError = (res: Response, status: number, message: string) =>
  res.status(status).json({ jsonrpc: "2.0", error: { code: status === 401 ? -32001 : -32000, message }, id: null });

const calls = new Counter(600), badTokens = new Counter(120);
/**
 * The MCP specification asks servers to refuse web pages from other sites. Assistants and scripts send no Origin and pass.
 * Pages on the caller's own computer pass too, since developer tools run there. Everyone still needs a token.
 */
function strangePage(origin: string | undefined) {
  if (!origin || config.webOrigins.includes(origin)) return false;
  try { const { protocol, hostname } = new URL(origin); return /^https?:$/.test(protocol) && !["localhost", "127.0.0.1", "[::1]"].includes(hostname); } catch { return true; }
}

/** Streamable HTTP without sessions: every request carries its own token, so any instance can answer any request. */
export async function handleMcp(req: Request, res: Response) {
  if (strangePage(req.headers.origin)) { audit("mcp_origin_refused", { id: res.locals.id }, "warn"); return void rpcError(res, 403, "Web pages from other sites can't call this server"); }
  let userId: string;
  try {
    userId = await verifyToken(req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1], "twiggy-mcp");
  } catch (error) {
    if (!(error instanceof TwiggyError)) throw error;
    if (req.headers.authorization) audit("mcp_token_refused", { id: res.locals.id }, "warn");
    if (!badTokens.take(address(req))) throw tooMany(res, badTokens.retryAfter(address(req)));
    res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy", error="invalid_token"');
    rpcError(res, 401, error.message);
    return;
  }
  if (req.method !== "POST") { // no server-initiated stream and no session to delete
    res.setHeader("Allow", "POST");
    rpcError(res, 405, "This server is stateless. Use POST.");
    return;
  }
  // Counted by account, after the token is checked. A batch counts as every call inside it.
  if (!calls.take(userId, Array.isArray(req.body) ? Math.max(1, req.body.length) : 1)) throw tooMany(res, calls.retryAfter(userId));
  const server = createMcpServer(userId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void transport.close(); void server.close(); });
  await server.connect(transport as Parameters<typeof server.connect>[0]);
  await transport.handleRequest(req, res, req.body);
}
