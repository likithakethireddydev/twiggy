/** Forgotten passwords and deleted accounts. Mail goes to a stand-in for the email service, so its real address is never called. */
import { randomUUID } from "node:crypto";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config.js";
import { cleanUp } from "../src/db/cleanup.js";
import { pool } from "../src/db/pool.js";
import { deleteAccount } from "../src/http/account.js";
import { redact } from "../src/log.js";
import { base, connect, evalUser, script, genie, useServer } from "./helpers.js";
import { setModelForTests } from "../src/genie/model.js";

useServer();
const J = { "content-type": "application/json" }, GOOD = "correct horse battery", NEW = "a better horse 42";
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", headers: { ...J, ...headers }, body: JSON.stringify(body) });
const db = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
const cookieOf = (r: Response) => r.headers.get("set-cookie")!.split(";")[0]!;
async function account(name = "Asha Rao") {
  const email = `${randomUUID()}@example.com`, cookie = cookieOf(await post("/api/auth/signup", { email, password: GOOD, name }));
  const send = (method: string, path: string, body?: unknown, headers = {}) => fetch(base + path, { method, headers: { cookie, ...(body !== undefined && J), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  const { user_id: id } = (await (await send("GET", "/api/me")).json()) as { user_id: string };
  return { id, email, cookie, send, status: async (method: string, path: string, body?: unknown) => (await send(method, path, body)).status };
}
type User = Awaited<ReturnType<typeof account>>;
async function order(u: User) {
  expect(await u.status("POST", "/api/cart", { dish_id: "D0001" })).toBe(200);
  const p = (await (await u.send("POST", "/api/orders/preview", {})).json()) as { confirmation_id: string };
  return ((await (await u.send("POST", "/api/orders", { confirmation_id: p.confirmation_id })).json()) as { id: string }).id;
}

let mailbox: Server, answer = 201; const mail: { key: unknown; body: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
beforeAll(async () => {
  mailbox = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { mail.push({ key: req.headers["api-key"], body: JSON.parse(b) }); res.writeHead(answer, J).end(JSON.stringify(answer < 300 ? { messageId: "1" } : { code: "unauthorized", message: "no" })); }); }).listen(0);
  await new Promise((r) => mailbox.once("listening", r));
});
beforeEach(() => { mail.length = 0; answer = 201; Object.assign(config.email, { url: `http://127.0.0.1:${(mailbox.address() as AddressInfo).port}`, apiKey: "test-key", from: "hello@twiggy.test" }); });
afterEach(() => { process.env.RATE_LIMIT = "off"; vi.restoreAllMocks(); setModelForTests(undefined as never); });
afterAll(() => { mailbox.closeAllConnections(); mailbox.close(); });
const mailTo = (email: string) => mail.filter((m) => m.body.to[0].email === email);
/** Asks for a link and takes the secret out of the email, as a person would by clicking it. */
async function link(email: string) {
  const before = mailTo(email).length; expect((await post("/api/auth/forgot", { email })).status).toBe(202);
  await vi.waitFor(() => expect(mailTo(email).length).toBe(before + 1));
  return /\/reset#([\w-]+)/.exec(mailTo(email).at(-1)!.body.textContent)![1]!;
}

describe("a forgotten password", () => {
  it("emails a link that changes the password once", async () => {
    const a = await account(), token = await link(a.email);
    expect(token.length).toBeGreaterThanOrEqual(43); // 32 random bytes
    expect(mail[0]!.key).toBe("test-key"); expect(mail[0]!.body).toMatchObject({ sender: { email: "hello@twiggy.test" }, to: [{ email: a.email }], subject: "Reset your Twiggy password" });
    expect((await post("/api/auth/reset", { token, password: NEW })).status).toBe(200);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD })).status).toBe(401);
    expect((await post("/api/auth/login", { email: a.email, password: NEW })).status).toBe(200);
    const again = await post("/api/auth/reset", { token, password: "yet another horse" }); expect(again.status).toBe(400); expect(await again.json()).toMatchObject({ error: { code: "RESET_LINK_INVALID" } });
    await vi.waitFor(() => expect(mailTo(a.email).at(-1)!.body.subject).toBe("Your Twiggy password was changed"));
  });
  it("stores only a hash of the secret, for thirty minutes", async () => {
    const a = await account(), token = await link(a.email), [row] = await db("select token_hash, extract(epoch from expires_at - now()) s from password_resets where user_id = $1", [a.id]);
    expect(row!.token_hash).toMatch(/^[0-9a-f]{64}$/); expect(row!.token_hash).not.toContain(token); expect(Number(row!.s)).toBeGreaterThan(1700); expect(Number(row!.s)).toBeLessThanOrEqual(1800);
    expect((await post("/api/auth/reset", { token: row!.token_hash, password: NEW })).status).toBe(400); // a stolen table opens nothing
  });
  it("answers the same for an unknown email, an evaluation account and a real one, and mails only the real one", async () => {
    const a = await account(), { userId } = await evalUser(), [e] = await db("select email from users where id = $1", [userId]);
    await db("update users set email = $2 where id = $1", [userId, `${userId}@example.com`]); expect(e).toBeTruthy();
    const seen = []; for (const email of [`${randomUUID()}@example.com`, `${userId}@example.com`, a.email]) { const r = await post("/api/auth/forgot", { email }); seen.push([r.status, await r.text(), [...r.headers.keys()].sort().join()]); }
    expect(new Set(seen.map(String)).size).toBe(1);
    await vi.waitFor(() => expect(mail).toHaveLength(1)); expect(mail[0]!.body.to[0].email).toBe(a.email);
  });
  it("sends the link to our own address, whatever the request claims to be for", async () => {
    const a = await account(), { hostname, port } = new URL(base);
    const status = await new Promise((resolve, reject) => { request({ hostname, port, path: "/api/auth/forgot", method: "POST", headers: { ...J, host: "evil.example", "x-forwarded-host": "evil.example" } }, (r) => { r.resume(); resolve(r.statusCode); }).on("error", reject).end(JSON.stringify({ email: a.email })); });
    expect(status).toBe(202); await vi.waitFor(() => expect(mailTo(a.email)).toHaveLength(1));
    const sent = JSON.stringify(mailTo(a.email)[0]!.body); expect(sent).toContain(`${config.webOrigins[0]}/reset#`); expect(sent).not.toContain("evil.example");
  });
  it("answers before it looks, so the time taken says nothing", async () => {
    const a = await account(), real = pool.query.bind(pool); let looked = false;
    vi.spyOn(pool, "query").mockImplementation((async (...args: unknown[]) => { if (String(args[0]).includes("password_hash is not null")) { await new Promise((r) => setTimeout(r, 1500)); looked = true; } return (real as (...x: unknown[]) => unknown)(...args); }) as never);
    const t = performance.now(); expect((await post("/api/auth/forgot", { email: a.email })).status).toBe(202); expect(performance.now() - t).toBeLessThan(1000); expect(looked).toBe(false);
    await vi.waitFor(() => expect(mail).toHaveLength(1), { timeout: 5000 });
  });
  it("refuses an expired link, a made-up one and one meant for someone else's session", async () => {
    const a = await account(), token = await link(a.email); await db("update password_resets set expires_at = now() - interval '1 second' where user_id = $1", [a.id]);
    for (const t of [token, "", "x".repeat(43), "' or 1=1 --"]) expect((await post("/api/auth/reset", { token: t, password: NEW })).status).toBe(400);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD })).status).toBe(200);
    expect((await cleanUp()).resets).toBeGreaterThan(0); expect(await db("select 1 from password_resets where user_id = $1", [a.id])).toHaveLength(0);
  });
  it("a weak password is refused without using up the link", async () => {
    const a = await account(), token = await link(a.email);
    for (const password of ["short", "password", "Password123", a.email, "asharao1"]) expect((await post("/api/auth/reset", { token, password })).status).toBe(400);
    expect((await post("/api/auth/reset", { token, password: NEW })).status).toBe(200);
  });
  it("works once even when used ten times at the same moment", async () => {
    const a = await account(), token = await link(a.email);
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => post("/api/auth/reset", { token, password: `a better horse ${i}` }).then((r) => r.status)));
    expect(all.filter((s) => s === 200)).toHaveLength(1); expect(all.filter((s) => s === 400)).toHaveLength(9);
  });
  it("signs out every browser, assistant and other link, and leaves other people alone", async () => {
    const a = await account(), b = await account(), other = cookieOf(await post("/api/auth/login", { email: a.email, password: GOOD }));
    const { token: key } = (await (await a.send("POST", "/api/mcp-tokens", { label: "Laptop" })).json()) as { token: string }, group = ((await (await a.send("POST", "/api/group", {})).json()) as { token: string }).token;
    const first = await link(a.email), second = await link(a.email); expect((await post("/api/auth/reset", { token: second, password: NEW })).status).toBe(200);
    for (const cookie of [a.cookie, other]) expect((await fetch(`${base}/api/me`, { headers: { cookie } })).status).toBe(401);
    await expect(connect(key)).rejects.toThrow(); expect((await fetch(`${base}/api/group/${group}`)).status).toBe(404);
    expect((await post("/api/auth/reset", { token: first, password: "third horse 99" })).status).toBe(400);
    expect(await b.status("GET", "/api/me")).toBe(200);
  });
  it("someone logging in with the old password during the change doesn't stay in", async () => {
    const a = await account(), token = await link(a.email), { logIn, createSession } = await import("../src/http/auth.js");
    const { id, version } = await logIn(a.email, GOOD); expect((await post("/api/auth/reset", { token, password: NEW })).status).toBe(200);
    expect((await fetch(`${base}/api/me`, { headers: { cookie: `twiggy_session=${await createSession(id, version)}` } })).status).toBe(401);
  });
  it("keeps profile, orders and dishes as they were", async () => {
    const a = await account(), id = await order(a); await post("/api/auth/reset", { token: await link(a.email), password: NEW });
    const cookie = cookieOf(await post("/api/auth/login", { email: a.email, password: NEW })); expect((await fetch(`${base}/api/orders/${id}`, { headers: { cookie } })).status).toBe(200);
  });
  it("sends at most three links an hour for one account, and at most five requests a minute from one address, without saying so", async () => {
    const a = await account(); process.env.RATE_LIMIT = "on";
    for (let i = 0; i < 6; i++) expect((await post("/api/auth/forgot", { email: a.email }, { "x-forwarded-for": `10.1.0.${i}` })).status).toBe(202);
    await new Promise((r) => setTimeout(r, 300)); expect(mailTo(a.email)).toHaveLength(3);
    const all = []; for (let i = 0; i < 7; i++) all.push((await post("/api/auth/forgot", { email: `${randomUUID()}@example.com` }, { "x-forwarded-for": "10.2.0.1" })).status); expect(all).toEqual([202, 202, 202, 202, 202, 429, 429]);
  });
  it("limits guesses at links", async () => {
    process.env.RATE_LIMIT = "on"; const all = []; for (let i = 0; i < 12; i++) all.push((await post("/api/auth/reset", { token: `guess-${i}`, password: NEW }, { "x-forwarded-for": "10.3.0.1" })).status); expect(all.slice(10)).toEqual([429, 429]);
  });
  it("lets the owner in after a reset even if a guesser had locked the account", async () => {
    const a = await account(), token = await link(a.email); process.env.RATE_LIMIT = "on"; const h = { "x-forwarded-for": "10.4.0.1" };
    for (let i = 0; i < 11; i++) await post("/api/auth/login", { email: a.email, password: "wrong wrong" }, h); expect((await post("/api/auth/login", { email: a.email, password: GOOD }, h)).status).toBe(429);
    expect((await post("/api/auth/reset", { token, password: NEW }, h)).status).toBe(200); expect((await post("/api/auth/login", { email: a.email, password: NEW }, h)).status).toBe(200);
  });
  it("says plainly when email isn't set up, to everyone", async () => {
    const a = await account(); config.email.apiKey = undefined;
    for (const email of [a.email, `${randomUUID()}@example.com`]) { const r = await post("/api/auth/forgot", { email }); expect(r.status).toBe(503); expect(await r.json()).toMatchObject({ error: { code: "UNAVAILABLE" } }); }
    expect(await db("select 1 from password_resets where user_id = $1", [a.id])).toHaveLength(0);
  });
  it("a refusal from the email service is logged without the address or key, and leaves no link behind", async () => {
    const a = await account(), said = vi.spyOn(console, "error").mockImplementation(() => {}); answer = 401; await post("/api/auth/forgot", { email: a.email });
    await vi.waitFor(() => expect(said).toHaveBeenCalled()); const line = said.mock.calls.flat().join(); expect(line).toMatch(/reset_email_failed.*401 unauthorized/); expect(line).not.toContain(a.email); expect(line).not.toContain("test-key");
    expect(await db("select 1 from password_resets where user_id = $1", [a.id])).toHaveLength(0); expect(redact("xkeysib-0123456789abcdef0123")).toBe("[key]");
  });
  it("the link's address comes from settings, not from the request", async () => { const a = await account(); await post("/api/auth/forgot", { email: a.email }, { "x-forwarded-host": "evil.example", origin: "https://evil.example" }); await vi.waitFor(() => expect(mail).toHaveLength(1)); expect(mail[0]!.body.textContent).toContain(`${config.webOrigins[0]}/reset#`); expect(JSON.stringify(mail[0]!.body)).not.toContain("evil"); });
});

const OWNED = ["users:id", "profiles:user_id", "mcp_tokens:user_id", "carts:user_id", "cart_items:user_id", "confirmations:user_id", "orders:user_id", "conversations:user_id", "group_links:user_id", "password_resets:user_id"];
const held = async (id: string) => Object.fromEntries(await Promise.all(OWNED.map(async (t) => { const [table, column] = t.split(":"); return [table, Number((await db(`select count(*) n from ${table} where ${column} = $1`, [id]))[0]!.n)]; })));
const menu = async () => (await db("select (select md5(string_agg(r::text, '' order by id)) from restaurants r) r, (select md5(string_agg(d::text, '' order by id)) from dishes d) d"))[0];
const remove = (u: User, body: unknown = { password: GOOD, confirm: "DELETE" }, headers = {}) => u.send("POST", "/api/me/delete", body, headers);

describe("deleting an account", () => {
  it("knows every table that holds something about a person", async () => {
    const found = await db("select c.conrelid::regclass::text t, a.attname c from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey) where c.contype = 'f' and c.confrelid in ('users'::regclass,'carts'::regclass)");
    expect(found.map((f) => `${f.t}:${f.c}`).sort()).toEqual(OWNED.filter((t) => t !== "users:id").sort());
  });
  it("removes everything about that person and nothing else", async () => {
    const a = await account(), b = await account(), before = await menu(); const id = await order(a), kept = await order(b);
    await a.status("POST", "/api/cart", { dish_id: "D0001" }); await a.status("POST", "/api/orders/preview", {}); await a.status("POST", "/api/mcp-tokens", { label: "Laptop" }); const { token: group } = (await (await a.send("POST", "/api/group", {})).json()) as { token: string };
    await (await a.send("POST", "/api/genie/chat", { message: "something spicy" })).text(); await link(a.email); expect(Object.values(await held(a.id)).every((n) => Number(n) > 0)).toBe(true);
    const others = await held(b.id), r = await remove(a); expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true, cancelled: [id] }); expect(r.headers.get("set-cookie")).toMatch(/twiggy_session=;/);
    expect(Object.values(await held(a.id)).every((n) => n === 0)).toBe(true); for (const t of ["order_items", "order_events"]) expect(await db(`select 1 from ${t} where order_id = $1`, [id])).toHaveLength(0);
    expect(await held(b.id)).toEqual(others); expect(await b.status("GET", `/api/orders/${kept}`)).toBe(200); expect(await menu()).toEqual(before);
    expect((await fetch(`${base}/api/group/${group}`)).status).toBe(404);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD })).status).toBe(401); expect((await post("/api/auth/signup", { email: a.email, password: GOOD, name: "Asha" })).status).toBe(200);
  });
  it("ends every session and key at once", async () => {
    const a = await account(), other = cookieOf(await post("/api/auth/login", { email: a.email, password: GOOD })), { token } = (await (await a.send("POST", "/api/mcp-tokens", { label: "Laptop" })).json()) as { token: string }; const { call } = await connect(token);
    await remove(a); for (const cookie of [a.cookie, other]) expect((await fetch(`${base}/api/me`, { headers: { cookie } })).status).toBe(401); await expect(call("view_cart")).rejects.toThrow();
  });
  it.each([["no session", { password: GOOD, confirm: "DELETE" }, 401, false], ["a wrong password", { password: "wrong wrong", confirm: "DELETE" }, 403, true], ["no password", { confirm: "DELETE" }, 400, true], ["no confirmation", { password: GOOD }, 400, true], ["a different word", { password: GOOD, confirm: "delete" }, 400, true]])("refuses with %s", async (_n, body, status, signedIn) => {
    const a = await account(); expect((signedIn ? await remove(a, body) : await post("/api/me/delete", body)).status).toBe(status); expect(await a.status("GET", "/api/me")).toBe(200);
  });
  it("can't be pointed at another person", async () => {
    const a = await account(), b = await account();
    for (const extra of [{ user_id: b.id }, { id: b.id }, { email: b.email }]) await remove(a, { password: "wrong wrong", confirm: "DELETE", ...extra });
    expect((await a.send("POST", `/api/me/delete?user_id=${b.id}`, { password: GOOD, confirm: "DELETE", user_id: b.id, id: b.id, email: b.email })).status).toBe(200);
    expect(await b.status("GET", "/api/me")).toBe(200); expect((await fetch(`${base}/api/me`, { headers: { cookie: a.cookie } })).status).toBe(401);
  });
  it("another site can't trigger it, and a stolen assistant key can't either", async () => {
    const a = await account(); expect((await remove(a, undefined, { origin: "https://evil.example" })).status).toBe(403);
    const { token } = (await (await a.send("POST", "/api/mcp-tokens", { label: "Laptop" })).json()) as { token: string }; expect((await post("/api/me/delete", { password: GOOD, confirm: "DELETE" }, { cookie: `twiggy_session=${token}` })).status).toBe(401); expect((await post("/api/me/delete", { password: GOOD, confirm: "DELETE" }, { authorization: `Bearer ${token}` })).status).toBe(401);
    expect(await a.status("GET", "/api/me")).toBe(200);
  });
  it("password guesses here count towards the login limit", async () => {
    const a = await account(); process.env.RATE_LIMIT = "on"; const h = { "x-forwarded-for": "10.5.0.1" };
    for (let i = 0; i < 10; i++) expect((await remove(a, { password: `wrong ${i}`, confirm: "DELETE" }, h)).status).toBe(403);
    expect((await post("/api/auth/login", { email: a.email, password: GOOD }, h)).status).toBe(429); process.env.RATE_LIMIT = "off"; expect(await a.status("GET", "/api/me")).toBe(200);
  });
  it.each(["PREPARING", "OUT_FOR_DELIVERY"])("waits while an order is %s, then works once it arrives", async (status) => {
    const a = await account(), id = await order(a); await db("update orders set status = $2, next_status_at = now() + interval '1 hour' where id = $1", [id, status]);
    const r = await remove(a); expect(r.status).toBe(409); expect(await r.json()).toMatchObject({ error: { code: "ACTIVE_ORDER" } }); expect(await a.status("GET", `/api/orders/${id}`)).toBe(200);
    await db("update orders set status = 'DELIVERED', next_status_at = null where id = $1", [id]); expect((await remove(a)).status).toBe(200);
  });
  it("a guest in the host's group order is told it ended, and can't add to it", async () => {
    const a = await account(); await a.status("POST", "/api/cart", { dish_id: "D0001" }); const { token } = (await (await a.send("POST", "/api/group", {})).json()) as { token: string };
    expect((await post(`/api/group/${token}/items`, { name: "Ravi", dish_id: "D0001" })).status).toBe(200); await remove(a);
    expect((await post(`/api/group/${token}/items`, { name: "Ravi", dish_id: "D0001" })).status).toBe(404);
  });
  it("ordering, saving and deleting at the same moment leave no half-account and no server error", async () => {
    for (let i = 0; i < 12; i++) {
      const a = await account(); await a.status("POST", "/api/cart", { dish_id: "D0001" }); const p = (await (await a.send("POST", "/api/orders/preview", {})).json()) as { confirmation_id: string };
      const all = await Promise.all([a.status("POST", "/api/orders", { confirmation_id: p.confirmation_id }), remove(a).then((r) => r.status), a.status("POST", "/api/cart", { dish_id: "D0001" }), a.status("PUT", "/api/me", { budget: 500 }), remove(a).then((r) => r.status)]);
      expect(all.filter((s) => s >= 500), String(all)).toHaveLength(0); expect([all[1], all[4]]).toContain(200); expect(Object.values(await held(a.id)).every((n) => n === 0)).toBe(true);
    }
  });
  it("deleting twice, or an account that isn't there, is refused", async () => { const a = await account(); await deleteAccount(a.id); await expect(deleteAccount(a.id)).rejects.toThrow("no longer exists"); await expect(deleteAccount(randomUUID())).rejects.toThrow("no longer exists"); });
});

describe("honest reasons when nobody sells a dish", () => {
  const empty = { tools: [["search_restaurants", { cuisine: "Desserts" }]] as [string, object][] };
  it("tells the model the real reason, and corrects it if it blames the person anyway", async () => {
    const seen = script([empty, { text: "No restaurant in Hyderabad has a dessert matching your diet and allergen needs." }]), g = await genie({ diet: "veg", allergens: ["tree_nut"], city: "Hyderabad" }), { reply } = await g.say("a dessert under 150");
    expect(seen[1]!.prompt).toContain("nothing was left out for their diet or allergens"); expect(reply).toContain("that isn't about your diet, allergies or budget. No restaurant in Hyderabad has it on Twiggy.");
  });
  it("adds nothing to an honest reply, or where dessert is sold", async () => {
    script([empty, { text: "No restaurant in Mumbai sells dessert on Twiggy. Pani Puri would fit your diet." }]); expect((await (await genie({ diet: "veg", city: "Mumbai" })).say("a dessert under 150")).reply).not.toContain("To be clear");
    script([empty, { text: "Nothing matches your diet." }]); expect((await (await genie({ diet: "veg", city: "Delhi" })).say("a dessert under 150")).reply).not.toContain("that isn't about your diet");
  });
});
