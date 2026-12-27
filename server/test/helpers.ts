import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll } from "vitest";
import { config } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { setModelForTests } from "../src/genie/model.js";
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
    return { events, reply: events.reduce((t, e) => (e.type === "text" ? t + e.delta : e.type === "retract" ? "" : t), ""), tools, names: tools.map((t) => t.name), cart: carts.at(-1), cards: events.flatMap((e) => (e.type === "card" ? [e.card] : [])) };
  };
  return { ...u, cookie, say, orders: () => orderCount(u.userId) };
}

/** A scripted model. Each step is either tool calls or text. */
/** `breaks`: the reply stops there, with an error, by just ending, or for a reason the provider gives. */
export type Step = { text: string; breaks?: "error" | "ends" | "length" | "content-filter" } | { tools: [string, object][] };
export function script(steps: Step[]) {
  let i = 0;
  const seen: { tools: string[]; prompt: string }[] = [];
  setModelForTests(new MockLanguageModelV4({
    doStream: async (options) => {
      seen.push({ tools: (options.tools ?? []).map((t) => t.name), prompt: JSON.stringify(options.prompt) });
      const step = steps[Math.min(i++, steps.length - 1)]!;
      const usage = { inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 10, text: 10, reasoning: undefined } };
      const chunks = "text" in step
        ? [{ type: "text-start" as const, id: "1" }, { type: "text-delta" as const, id: "1", delta: step.text }, { type: "text-end" as const, id: "1" }]
        : step.tools.map(([toolName, input], n) => ({ type: "tool-call" as const, toolCallId: `c${i}-${n}`, toolName, input: JSON.stringify(input) }));
      if ("text" in step && step.breaks) {
        const start = [{ type: "stream-start" as const, warnings: [] }, ...chunks.slice(0, 2)], why = step.breaks;
        const end = why === "error" ? [{ type: "error" as const, error: new Error("Failed to process successful response") }] : why === "ends" ? [] : [chunks[2]!, { type: "finish" as const, usage, finishReason: { unified: why, raw: undefined } }];
        return { stream: simulateReadableStream({ chunks: [...start, ...end] }) };
      }
      return { stream: simulateReadableStream({ chunks: [{ type: "stream-start" as const, warnings: [] }, ...chunks, { type: "finish" as const, usage, finishReason: { unified: "text" in step ? "stop" as const : "tool-calls" as const, raw: undefined } }] }) };
    },
  }));
  return seen;
}
