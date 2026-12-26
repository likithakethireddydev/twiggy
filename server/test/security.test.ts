/** Regression tests for the security audit. Numbers such as S-01 are the findings in SECURITY_AUDIT.md. */
import { randomUUID, scryptSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanUp } from "../src/db/cleanup.js";
import { pool } from "../src/db/pool.js";
import { createSession } from "../src/http/auth.js";
import { passwordProblem } from "../src/http/password.js";
import { redact } from "../src/log.js";
import { base, connect, evalUser, mcpUser, useServer } from "./helpers.js";

useServer();
const J = { "content-type": "application/json" };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", headers: { ...J, ...headers }, body: JSON.stringify(body) });
const mcp = (token: string, body: unknown, headers: Record<string, string> = {}) => post("/mcp", body, { accept: "application/json, text/event-stream", authorization: `Bearer ${token}`, ...headers });
const call = (id = 1, name = "view_cart", args = {}) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const GOOD = "correct horse battery";
async function account() {
  const email = `${randomUUID()}@example.com`, res = await post("/api/auth/signup", { email, password: GOOD, name: "Asha Rao" }), cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const req = async (method: string, path: string, body?: unknown, headers = {}) => { const r = await fetch(base + path, { method, headers: { cookie, ...(body !== undefined && J), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) }); return { status: r.status, headers: r.headers, body: (await r.json()) as any }; };
  return { email, cookie, req };
}
const count = (list: number[]) => list.reduce<Record<number, number>>((n, s) => ({ ...n, [s]: (n[s] ?? 0) + 1 }), {});
afterEach(() => { process.env.RATE_LIMIT = "off"; });

describe("sessions and passwords", () => {
  it("S-03: logging out ends the session for a copied cookie too, and only that session", async () => {
    const a = await account(), other = (await post("/api/auth/login", { email: a.email, password: GOOD })).headers.get("set-cookie")!.split(";")[0]!;
    expect((await a.req("POST", "/api/auth/logout", {})).status).toBe(200);
    expect((await a.req("GET", "/api/me")).status).toBe(401);
    expect((await fetch(`${base}/api/me`, { headers: { cookie: other } })).status).toBe(200);
  });
  it.each(["password", "Password123", "P@ssw0rd!", "12345678901", "aaaaaaaa", "qwerty12", "iloveyou1", "welcome@123"])("S-08: refuses the password %s", (p) => expect(passwordProblem(p, [])).toBeTruthy());
  it.each(["correct horse", "teal-kettle-42", "mera ghar pune mein", "Zx9!kLm2@q"])("accepts %s", (p) => expect(passwordProblem(p, ["asha", "Asha"])).toBeNull());
  it("refuses your own name or email", () => { expect(passwordProblem("likitha2026", ["likitha"])).toBeTruthy(); });
  it("S-08: hashes at OWASP's strength, and upgrades an older account the next time it signs in", async () => {
    const a = await account(), stored = async () => (await pool.query("select password_hash h from users where email = $1", [a.email])).rows[0].h as string;
    expect(await stored()).toMatch(/:3$/);
    const salt = Buffer.alloc(16, 7); await pool.query("update users set password_hash = $2 where email = $1", [a.email, `${salt.toString("base64")}:${scryptSync(GOOD, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }).toString("base64")}`]);
    expect((await post("/api/auth/login", { email: a.email, password: "not this one" })).status).toBe(401); expect(await stored()).not.toMatch(/:3$/);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD })).status).toBe(200); expect(await stored()).toMatch(/:3$/);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD })).status).toBe(200);
  });
  it("S-07: stops guessing at one account, and answers the same for an account that doesn't exist", async () => {
    const a = await account(); process.env.RATE_LIMIT = "on";
    for (const email of [a.email, `${randomUUID()}@example.com`]) {
      const tries: number[] = []; for (let i = 0; i < 11; i++) { process.env.RATE_LIMIT = "on"; tries.push((await post("/api/auth/login", { email, password: `wrong-${i}` }, { "x-forwarded-for": `10.0.0.${email === a.email ? 1 : 2}` })).status); }
      expect(tries).toEqual([...Array(10).fill(401), 429]);
    }
    expect((await post("/api/auth/login", { email: a.email, password: GOOD }, { "x-forwarded-for": "10.0.0.3" })).status).toBe(200); // the owner, elsewhere, isn't locked out
  });
});

describe("limits", () => {
  it("S-01: junk headers don't buy a new allowance", async () => {
    const a = await account(); process.env.RATE_LIMIT = "on";
    const chat = await Promise.all(Array.from({ length: 60 }, (_, i) => post("/api/genie/chat", {}, { cookie: `${a.cookie}; x=${i}` }).then((r) => r.status))); expect(count(chat)).toEqual({ 400: 40, 429: 20 });
    const bad = await Promise.all(Array.from({ length: 130 }, (_, i) => mcp(`bad${i}`, call()).then((r) => r.status))); expect(count(bad)).toEqual({ 401: 120, 429: 10 });
    const { token } = await evalUser(); expect((await mcp(token, call())).status).toBe(200); // someone else at that address with a real token still gets in
  });
  it("S-02: every call inside a batch is counted", async () => {
    const { token } = await evalUser(); process.env.RATE_LIMIT = "on"; const batch = Array.from({ length: 100 }, (_, i) => call(i + 1)); const seen: number[] = [];
    for (let i = 0; i < 7; i++) seen.push((await mcp(token, batch)).status);
    expect(seen).toEqual([200, 200, 200, 200, 200, 200, 429]);
    const last = await mcp(token, call()); expect(Number(last.headers.get("retry-after"))).toBeGreaterThan(0); expect(await last.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 } });
  });
  it("S-06: one person can hold twelve live trackers open, and closing one frees a place", async () => {
    const { req, cookie } = await account(); await req("POST", "/api/cart", { dish_id: "D0001" }); const { body: p } = await req("POST", "/api/orders/preview", {}); const { body: o } = await req("POST", "/api/orders", { confirmation_id: p.confirmation_id });
    const open = () => { const stop = new AbortController(); return fetch(`${base}/api/orders/${o.id}/stream`, { headers: { cookie }, signal: stop.signal }).then((r) => ({ status: r.status, stop })); };
    const all = await Promise.all(Array.from({ length: 15 }, open)); expect(count(all.map((x) => x.status))).toEqual({ 200: 12, 429: 3 });
    all.find((x) => x.status === 200)!.stop.abort(); await new Promise((r) => setTimeout(r, 200)); expect((await open()).status).toBe(200); for (const x of all) x.stop.abort();
  });
  it("S-11: test tokens have a limit, and it leaves judges plenty of room", async () => {
    process.env.RATE_LIMIT = "on"; const all: number[] = []; for (let i = 0; i < 7; i++) all.push(...await Promise.all(Array.from({ length: 100 }, () => post("/api/eval/token", { diet: "wrong" }).then((r) => r.status))));
    expect(new Set(all.slice(0, 500))).toEqual(new Set([400])); expect(count(all)[429]).toBeGreaterThanOrEqual(100);
  });
  it("production ignores the switch that turns limits off", async () => {
    const { Counter } = await import("../src/http/rate-limit.js"); const c = new Counter(1); expect([c.take("a"), c.take("a")]).toEqual([true, true]);
    vi.stubEnv("NODE_ENV", "production"); const d = new Counter(1); expect([d.take("a"), d.take("a")]).toEqual([true, false]); vi.unstubAllEnvs();
  });
});

describe("input", () => {
  it("S-05: decimals and huge numbers in a search are answers or refusals, never server errors", async () => {
    const { call: tool } = await mcpUser(), { req } = await account();
    for (const args of [{ max_price: 299.5 }, { max_price: 1e300 }, { max_eta_minutes: 40.5 }]) { const r = await tool("search_restaurants", args); expect(r.ok).toBe(true); expect(r.data.total_restaurants).toBeGreaterThan(0); }
    for (const q of ["max_price=299.5", "min_spice=1.5", "max_price=1e300", "min_rating=4.25"]) expect((await req("GET", `/api/restaurants?${q}`)).status).toBe(200);
  });
  it.each(["constructor", "toString", "valueOf", "hasOwnProperty"])("S-04: a guest called %s can't break the host's cart", async (name) => {
    const { req } = await account(); await req("POST", "/api/cart", { dish_id: "D0001" }); const { body: g } = await req("POST", "/api/group", {});
    expect((await post(`/api/group/${g.token}/items`, { name, dish_id: "D0001", quantity: 2 })).status).toBe(200);
    const { body: t } = await req("POST", "/api/mcp-tokens", { label: "my assistant" }), { call: tool } = await connect(t.token), cart = await tool("view_cart");
    expect(cart.ok).toBe(true); expect(cart.data.cart.items[0].contributors).toEqual({ [name]: 2 });
  });
  it("refuses extra fields, forms and other sites", async () => {
    const { req, cookie, email } = await account();
    const { body } = await req("PUT", "/api/me", { is_eval: true, user_id: "x", email: "a@b.c", onboarded: false, name: "Eve" }); expect(body).toMatchObject({ email, name: "Asha Rao", onboarded: true });
    expect((await fetch(`${base}/api/cart`, { method: "POST", headers: { cookie, "content-type": "text/plain" }, body: '{"dish_id":"D0001"}' })).status).toBe(400);
    for (const origin of ["null", "https://evil.example", "http://localhost:3000.evil.example"]) expect((await req("POST", "/api/cart", { dish_id: "D0001" }, { origin })).status).toBe(403);
    expect((await req("POST", "/api/cart", { dish_id: "D0001", unit_price: 1, total: 1 })).body.total).toBe(343);
  });
});

describe("MCP from a browser", () => {
  it("S-10: refuses other sites' pages, and lets assistants, scripts, local tools and this site through", async () => {
    const { token } = await evalUser();
    for (const [origin, status] of [["https://evil.example", 403], ["https://localhost.evil.example", 403], ["http://localhost:6274", 200], ["http://127.0.0.1:9000", 200], ["http://localhost:3000", 200], ["vscode-webview://abc", 200], ["null", 403]] as const) expect([origin, (await mcp(token, call(), { origin })).status]).toEqual([origin, status]);
    expect((await mcp(token, call())).status).toBe(200);
  });
});

describe("tokens", () => {
  it("S-09: a token can't hide from the list, and there's a most", async () => {
    const { req } = await account(); expect((await req("POST", "/api/mcp-tokens", { label: "Genie" })).status).toBe(400);
    const made = await Promise.all(Array.from({ length: 20 }, (_, i) => req("POST", "/api/mcp-tokens", { label: `t${i}` }))); expect(made.every((r) => r.status === 200)).toBe(true);
    expect((await req("POST", "/api/mcp-tokens", { label: "one more" })).status).toBe(409); expect((await req("GET", "/api/mcp-tokens")).body).toHaveLength(20);
  });
});

describe("clean-up", () => {
  it("S-11: removes throwaway accounts nobody can reach, with their orders, and nothing else", async () => {
    const old = await mcpUser(), fresh = await evalUser(), person = await account();
    await old.call("add_to_cart", { dish_id: "D0001" }); await old.call("place_order", { confirmation_id: (await old.call("preview_order")).data.confirmation_id }); await old.call("add_to_cart", { dish_id: "D0001" }); await old.call("preview_order");
    const waiting = await mcpUser(); // old account, but its token still works
    for (const id of [old.userId, waiting.userId]) await pool.query("update users set created_at = now() - interval '5 days' where id = $1", [id]);
    await pool.query("update users set created_at = now() - interval '90 days' where email = $1", [person.email]);
    await pool.query("update mcp_tokens set expires_at = now() - interval '2 days' where user_id = $1", [old.userId]);
    expect((await cleanUp()).eval_users).toBe(1);
    const left = async (id: string) => (await pool.query("select 1 from users where id = $1", [id])).rowCount;
    expect([await left(old.userId), await left(waiting.userId), await left(fresh.userId)]).toEqual([0, 1, 1]); expect((await person.req("GET", "/api/me")).status).toBe(200);
    expect((await pool.query("select 1 from orders where user_id = $1", [old.userId])).rowCount).toBe(0);
  });
});

describe("what gets written down", () => {
  it("S-12: logs sign-ins, refusals and orders, and never a password, token, email, address or confirmation", async () => {
    const lines: string[] = []; vi.stubEnv("VITEST", ""); for (const k of ["log", "warn"] as const) vi.spyOn(console, k).mockImplementation((l) => { lines.push(String(l)); });
    const a = await account(); await a.req("PUT", "/api/me", { address_line: "77 Secret Lane" }); await a.req("POST", "/api/cart", { dish_id: "D0001" }); const { body: p } = await a.req("POST", "/api/orders/preview", {});
    await a.req("POST", "/api/orders", { confirmation_id: "cnf_made_up_by_someone" }); await a.req("POST", "/api/orders", { confirmation_id: p.confirmation_id }); await post("/api/auth/login", { email: a.email, password: "a wrong guess" });
    const { body: t } = await a.req("POST", "/api/mcp-tokens", { label: "x" }), { body: g } = await a.req("POST", "/api/group", {}); await fetch(`${base}/api/group/${g.token}`); await mcp("bad", call()); await a.req("POST", "/api/cart", {}, { origin: "https://evil.example" });
    vi.restoreAllMocks(); vi.unstubAllEnvs(); const all = lines.join("\n");
    for (const event of ["signed_up", "login_failed", "order_refused", "order_placed", "mcp_token_created", "mcp_token_refused", "csrf_refused"]) expect(all).toContain(`"event":"${event}"`);
    for (const secret of [a.email, GOOD, "a wrong guess", "Secret Lane", t.token, g.token, p.confirmation_id, a.cookie.split("=")[1]!, "127.0.0.1"]) expect(all).not.toContain(secret);
  });
  it("cuts secrets out of library error messages", () => {
    const out = redact('{"error":"postgres://twiggy:hunter2@db/x eyJhbGciOi.eyJzdWIi.c2ln a@b.com cnf_abcdefgh1234 AIzaSyA1234567890123456789012345"}');
    expect(out).toBe('{"error":"postgres://[login]@db/x [token] [email] [confirmation] [key]"}');
  });
  it("an error page says nothing about the inside", async () => {
    const { cookie } = { cookie: `twiggy_session=${await createSession(randomUUID())}` }, quiet = vi.spyOn(console, "error").mockImplementation(() => {}), broken = vi.spyOn(pool, "query").mockRejectedValue(new Error("password authentication failed for postgres://twiggy:hunter2@db") as never);
    const res = await fetch(`${base}/api/me`, { headers: { cookie } }); broken.mockRestore(); quiet.mockRestore();
    expect(res.status).toBe(500); expect(await res.json()).toEqual({ error: { code: "INTERNAL", message: "Something went wrong on Twiggy's side" } });
    expect(Object.fromEntries(res.headers)).toMatchObject({ "content-security-policy": expect.stringContaining("frame-ancestors 'none'"), "x-frame-options": "DENY", "x-content-type-options": "nosniff", "cache-control": "no-store" }); expect(res.headers.get("x-powered-by")).toBeNull();
  });
});
