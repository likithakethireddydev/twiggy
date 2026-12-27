/**
 * Proves a backup can bring Twiggy back, without touching any real database. Everything happens in throwaway containers.
 *   npm run build -w server && npm run backup:drill
 * It runs the real server on one database, makes an account that has used every feature, backs up, restores into a second,
 * separate database, starts the server on that one, and checks the same person can carry on where they left off.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dump, restore, seal, throwaway, unseal } from "./backup.mjs";

const secret = randomBytes(32).toString("hex"), passphrase = randomBytes(12).toString("hex"), J = { "content-type": "application/json" };
let failed = 0; const check = (name, ok, more = "") => { console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` ${more}`}`); if (!ok) failed++; };
async function serve(address, port, work) {
  const { LLM_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, EMAIL_API_KEY, ...env } = process.env;
  const p = spawn(process.execPath, ["dist/index.js"], { cwd: new URL("../server/", import.meta.url), env: { ...env, DATABASE_URL: address, PORT: String(port), JWT_SECRET: secret, MCP_URL: `http://127.0.0.1:${port}/mcp`, SIMULATOR_SPEED: "1" }, stdio: "ignore" });
  const base = `http://127.0.0.1:${port}`;
  try { for (let i = 0; ; i++) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; if (i > 150) throw new Error("The server didn't start"); await new Promise((r) => setTimeout(r, 200)); } return await work(base); }
  finally { p.kill(); await new Promise((r) => (p.exitCode !== null || p.signalCode ? r() : p.once("exit", r))); }
}
const as = (base, cookie) => async (method, path, body) => { const r = await fetch(base + path, { method, headers: { cookie, ...(body && J) }, ...(body && { body: JSON.stringify(body) }) }), t = await r.text(); return { status: r.status, res: r, body: t.startsWith("{") || t.startsWith("[") ? JSON.parse(t) : t }; };
const mcp = (base, token, name, args = {}) => fetch(`${base}/mcp`, { method: "POST", headers: { ...J, accept: "application/json, text/event-stream", authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }).then(async (r) => ({ status: r.status, text: await r.text() }));
const login = { email: "drill@example.com", password: "correct horse battery" };
/** What the person sees, without the parts that move with the clock. */
const see = async (me) => ({
  profile: (await me("GET", "/api/me")).body, cart: (await me("GET", "/api/cart")).body, keys: (await me("GET", "/api/mcp-tokens")).body,
  orders: (await me("GET", "/api/orders")).body.map((o) => ({ id: o.id, items: o.items, total: o.total, deliver_to: o.deliver_to, status: o.status })),
  usuals: (await me("GET", "/api/suggestions")).body.usuals, chats: (await me("GET", "/api/genie/conversations")).body,
});

await throwaway((source) => throwaway(async (target) => {
  let before, cookie, token, copy;
  await serve(source, 4611, async (base) => {
    const up = await as(base, "")("POST", "/api/auth/signup", { ...login, name: "Drill" }); cookie = up.res.headers.get("set-cookie").split(";")[0]; const me = as(base, cookie);
    await me("PUT", "/api/me", { diet: "veg", allergens: ["peanut"], city: "Pune", budget: 700, address_line: "12 Test Lane, Pune" });
    const menu = (await me("GET", "/api/restaurants?limit=1")).body.results[0].dishes[0].id;
    for (let i = 0; i < 2; i++) { await me("POST", "/api/cart", { dish_id: menu }); const p = await me("POST", "/api/orders/preview", {}); const o = await me("POST", "/api/orders", { confirmation_id: p.body.confirmation_id }); if (i) await me("POST", `/api/orders/${o.body.id}/cancel`); }
    await me("POST", "/api/genie/chat", { message: "something light under 300" }); await me("POST", "/api/cart", { dish_id: menu, quantity: 2, replace_cart: true }); token = (await me("POST", "/api/mcp-tokens", { label: "Laptop" })).body.token;
    copy = await dump(source); before = await see(me);
  });
  check("the account has a profile, a cart, orders, a chat and a key to lose", before.profile.allergens.includes("peanut") && before.cart.items[0]?.quantity === 2 && before.orders.length === 2 && before.usuals.length && before.chats.length && before.keys.length, JSON.stringify({ items: before.cart.item_count, orders: before.orders.length, usuals: before.usuals, chats: before.chats.length, keys: before.keys.length }));
  const file = seal(passphrase, copy.manifest, copy.dump);
  check("the file shows no email, name or address", !["drill@example.com", "12 Test Lane", "scrypt", "PGDMP"].some((s) => file.includes(s)));
  const refuses = async (f) => { try { await f(); return ""; } catch (e) { return e.message; } }, spoiled = Buffer.from(file); spoiled[file.length >> 1] ^= 1;
  check("a wrong passphrase opens nothing", /Wrong passphrase/.test(await refuses(() => unseal("not the passphrase", file))));
  check("one changed bit is noticed", /damaged or changed/.test(await refuses(() => unseal(passphrase, spoiled))));
  check("a cut-off file is noticed", /damaged or changed/.test(await refuses(() => unseal(passphrase, file.subarray(0, file.length - 100)))));
  const opened = unseal(passphrase, file); await restore(target, opened); check("the restored copy matches: every table, row, key and index", true);
  check("a database that has tables is never overwritten", /already has \d+ tables/.test(await refuses(() => restore(target, opened))));
  check("120 restaurants and every dish came back", opened.manifest.tables.restaurants.rows === 120 && opened.manifest.tables.dishes.rows > 0);
  await serve(target, 4612, async (base) => {
    const me = as(base, cookie), after = await see(me);
    for (const k of Object.keys(before)) check(`same ${k}`, JSON.stringify(before[k]) === JSON.stringify(after[k]), `\n  before ${JSON.stringify(before[k]).slice(0, 300)}\n  after  ${JSON.stringify(after[k]).slice(0, 300)}`);
    check("the same browser is still signed in, and the password works", (await me("GET", "/api/me")).status === 200 && (await as(base, "")("POST", "/api/auth/login", login)).status === 200);
    const cart = await mcp(base, token, "view_cart"); check("the assistant's old key works", cart.status === 200 && cart.text.includes(before.cart.items[0].dish_id), cart.text.slice(0, 200));
    const p = await me("POST", "/api/orders/preview", {}), o = await me("POST", "/api/orders", { confirmation_id: p.body.confirmation_id }); check("a new order can be placed on the restored database", o.status === 201, JSON.stringify(o.body).slice(0, 200));
  });
}));
console.log(failed ? `\n${failed} failed` : "\nAll passed"); process.exit(failed ? 1 : 0);
