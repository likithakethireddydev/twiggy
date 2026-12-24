import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll } from "vitest";
import { config } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import type { GenieEvent } from "../src/genie/toolbox.js";
import { createApp } from "../src/http/app.js";
import { createSession } from "../src/http/auth.js";

export let base = "";
export function useServer() {
  let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
  beforeAll(async () => {
    server = createApp().listen(0);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    config.mcpUrl = `${base}/mcp`;
  });
  afterAll(async () => { server.closeAllConnections(); server.close(); await pool.end(); });
}
export interface EvalProfile { diet?: string; allergens?: string[]; city?: string; budget?: number }
export async function evalUser(profile: EvalProfile = {}) {
  const res = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile }) });
  const { token } = (await res.json()) as { token: string };
  const userId = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()).sub as string;
  return { token, userId };
}
export async function connect(token: string) {
  const client = new Client({ name: "tests", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }) as Parameters<typeof client.connect>[0]);
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<{ ok: boolean; data: any; code?: string; error?: any }> => {
    const r = await client.callTool({ name, arguments: args });
    if (!r.isError) return { ok: true, data: r.structuredContent };
    const text = (r.content as { text: string }[])[0]!.text;
    let error; try { error = JSON.parse(text).error; } catch { error = { code: "SCHEMA", message: text }; }
    return { ok: false, data: null, code: error.code, error };
  };
  return { client, call };
}
export const mcpUser = async (profile: EvalProfile = {}) => { const u = await evalUser(profile); return { ...u, ...(await connect(u.token)) }; };
export const orderCount = async (userId: string) => (await pool.query("select count(*) n from orders where user_id = $1", [userId])).rows[0].n as number;

export async function genie(profile: EvalProfile = {}) {
  const u = await evalUser(profile);
  const cookie = `twiggy_session=${await createSession(u.userId)}`;
  let conversation: string | undefined;
  const say = async (message: string, extra: Record<string, unknown> = {}) => {
    const res = await fetch(`${base}/api/genie/chat`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ message, ...(conversation && { conversation_id: conversation }), ...extra }) });
    const events = (await res.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as GenieEvent);
    const done = events.find((e) => e.type === "done"); if (done?.type === "done") conversation = done.conversation_id;
    const tools = events.flatMap((e) => (e.type === "tool" && e.status !== "running" ? [e] : []));
    const carts = events.flatMap((e) => (e.type === "cart" ? [e.cart] : []));
    return { events, reply: events.map((e) => (e.type === "text" ? e.delta : "")).join(""), tools, names: tools.map((t) => t.name), cart: carts.at(-1), cards: events.flatMap((e) => (e.type === "card" ? [e.card] : [])) };
  };
  return { ...u, cookie, say, orders: () => orderCount(u.userId) };
}
