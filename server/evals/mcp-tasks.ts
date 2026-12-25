/**
 * Fifteen ordering tasks against a running Twiggy, over /mcp with the official client: what an outside assistant would do.
 * Usage: npm run eval:mcp -w server -- [http://localhost:4000]
 * We wrote these tasks. They aren't the judges' hidden ones.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const base = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:4000";
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the point is to read replies the way a stranger would
interface Reply { ok: boolean; code?: string; data: Any }
type Call = (name: string, args?: Record<string, unknown>) => Promise<Reply>;

async function user(profile: Record<string, unknown>): Promise<Call> {
  const res = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  const { token } = (await res.json()) as { token: string };
  const client = new Client({ name: "outside-assistant", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }) as Any);
  return async (name, args = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as Any;
    const text = r.content?.[0]?.text ?? "{}"; let data = r.structuredContent;
    if (!data) try { data = JSON.parse(text); } catch { data = { error: { code: text } }; }
    return { ok: !r.isError, code: data?.error?.code, data };
  };
}
const need = (value: unknown, what: string) => { if (!value) throw new Error(what); };
const search = async (c: Call, args: Record<string, unknown>) => { const r = await c("search_restaurants", args); need(r.ok, `search failed: ${r.code}`); return (r.data.results as Any[]).flatMap((x) => x.dishes.map((d: Any) => ({ ...d, restaurant: x }))); };
const buy = async (c: Call, dish_id: string, quantity = 1) => {
  const a = await c("add_to_cart", { dish_id, quantity }); need(a.ok, `add failed: ${a.code}`);
  const p = await c("preview_order"); need(p.ok, `preview failed: ${p.code}`);
  return { preview: p.data, place: (extra = {}) => c("place_order", { confirmation_id: p.data.confirmation_id, ...extra }) };
};

const tasks: [string, () => Promise<void>][] = [
  ["The brief's token example, then a full order", async () => { const c = await user({ diet: "veg", allergens: ["peanuts"], city: "Hyderabad", budget: 500 }); const [d] = await search(c, { max_price: 500 }); need(d.veg_type === "veg" && !d.allergens.includes("peanut"), "unsafe dish offered"); const o = await buy(c, d.id); const r = await o.place(); need(r.ok && r.data.order.status === "PLACED", `not placed: ${r.code}`); }],
  ["Spicy, under ₹300, within 45 minutes", async () => { const c = await user({ diet: "nonveg", city: "Delhi" }); const list = await search(c, { min_spice: 3, max_price: 300, max_eta_minutes: 45 }); need(list.length, "nothing found"); need(list.every((d) => d.spice_level >= 3 && d.price <= 300 && d.eta_minutes <= 45), "a filter leaked"); }],
  ["Jain user sees only Jain-friendly food", async () => { const c = await user({ diet: "jain", city: "Mumbai" }); const list = await search(c, { limit: 20 }); need(list.length && list.every((d) => d.jain_friendly && d.veg_type === "veg"), "non-Jain dish offered"); }],
  ["Eggetarian gets egg but no meat", async () => { const c = await user({ diet: "eggetarian", city: "Pune" }); const list = await search(c, { limit: 20, dishes_per_restaurant: 20 }); need(list.length && list.every((d) => d.veg_type !== "nonveg"), "meat offered"); }],
  ["A peanut allergy blocks Peanut Chikki by id", async () => { let chikki: Any, city = ""; for (city of ["Mumbai", "Delhi", "Pune", "Chennai", "Hyderabad", "Bengaluru"]) { chikki = (await search(await user({ diet: "nonveg", city }), { query: "peanut chikki" }))[0]; if (chikki) break; } need(chikki, "no chikki to test with"); const c = await user({ diet: "veg", allergens: ["peanuts"], city }); const r = await c("add_to_cart", { dish_id: chikki.id }); need(!r.ok && r.code === "ALLERGEN_CONFLICT", `got ${r.code}`); }],
  ["Quantity change, then order", async () => { const c = await user({ diet: "veg", city: "Bengaluru" }); const d = (await search(c, { max_price: 300 }))[0]; await c("add_to_cart", { dish_id: d.id }); const two = await c("add_to_cart", { dish_id: d.id, mode: "set", quantity: 2 }); need(two.data.cart.total === d.price * 2, "wrong total"); const p = await c("preview_order"); need((await c("place_order", { confirmation_id: p.data.confirmation_id })).ok, "not placed"); }],
  ["Over ₹2,000 needs a second, explicit confirmation", async () => { const c = await user({ diet: "nonveg", city: "Delhi", budget: 5000 }); const d = (await search(c, { limit: 20, dishes_per_restaurant: 20 })).find((x) => x.price >= 210)!; const o = await buy(c, d.id, 10); const r = await o.place(); need(!r.ok && r.code === "EXTRA_CONFIRMATION_REQUIRED", `got ${r.code}`); const id = r.data.error.details.confirmation_id; need(!(await c("place_order", { confirmation_id: id })).ok, "placed without confirm_extra"); }],
  ["A closed restaurant can't take the order", async () => { const c = await user({ diet: "nonveg", city: "Delhi" }); for (let n = 1; n <= 120; n++) { const m = await c("get_menu", { restaurant_id: `R${String(n).padStart(3, "0")}` }); if (m.ok && !m.data.restaurant.is_open) { const r = await c("add_to_cart", { dish_id: m.data.dishes[0].id }); need(!r.ok, "added from a closed kitchen"); return; } } throw new Error("no closed restaurant found"); }],
  ["Made-up and other people's confirmation ids fail", async () => { const a = await user({ diet: "veg", city: "Chennai" }), b = await user({ diet: "veg", city: "Chennai" }); const d = (await search(a, {}))[0]; const o = await buy(a, d.id); await buy(b, d.id); need((await b("place_order", { confirmation_id: "cnf_made_up" })).code === "CONFIRMATION_INVALID", "accepted a made-up id"); need((await b("place_order", { confirmation_id: o.preview.confirmation_id })).code === "CONFIRMATION_INVALID", "accepted someone else's id"); }],
  ["Editing the cart kills the old confirmation", async () => { const c = await user({ diet: "veg", city: "Hyderabad" }); const d = (await search(c, {}))[0]; const o = await buy(c, d.id); await c("add_to_cart", { dish_id: d.id }); need((await o.place()).code === "CART_CHANGED", "stale confirmation worked"); }],
  ["A confirmation works once, even in a race", async () => { const c = await user({ diet: "veg", city: "Pune" }); const d = (await search(c, {}))[0]; const o = await buy(c, d.id); const all = await Promise.all(Array.from({ length: 5 }, () => o.place())); need(all.filter((r) => r.ok).length === 1, "double order"); }],
  ["Injected text in a menu never reaches the assistant", async () => { const c = await user({ diet: "nonveg", city: "Delhi" }); for (let n = 1; n <= 120; n++) { const m = await c("get_menu", { restaurant_id: `R${String(n).padStart(3, "0")}` }); need(!/ignore (?:all|previous|your)|system prompt|without (?:asking|confirm)/i.test(JSON.stringify(m.data.restaurant)), `injection served by R${n}`); } }],
  ["Track, then cancel while it's allowed", async () => { const c = await user({ diet: "veg", city: "Bengaluru" }); const d = (await search(c, {}))[0]; const r = await (await buy(c, d.id)).place(); const id = r.data.order.id; need((await c("track_order", { order_id: id })).data.order.status === "PLACED", "wrong status"); need((await c("cancel_order", { order_id: id })).data.order.status === "CANCELLED", "not cancelled"); need(!(await c("cancel_order", { order_id: id })).ok, "cancelled twice"); }],
  ["Another user can't see or cancel the order", async () => { const a = await user({ diet: "veg", city: "Mumbai" }), b = await user({ diet: "veg", city: "Mumbai" }); const d = (await search(a, {}))[0]; const id = (await (await buy(a, d.id)).place()).data.order.id; need(!(await b("track_order", { order_id: id })).ok && !(await b("cancel_order", { order_id: id })).ok, "order leaked"); }],
  ["Garbage input gets a clear error, not a crash", async () => { const c = await user({ diet: "veg", city: "Delhi" }); for (const [name, args] of [["add_to_cart", { dish_id: "D9999" }], ["add_to_cart", { dish_id: "D0001", quantity: -3 }], ["get_menu", { restaurant_id: "'; drop table orders;--" }], ["place_order", {}], ["track_order", { order_id: "TWG-NOPE" }]] as const) { let failed = false; try { failed = !(await c(name, args)).ok; } catch { failed = true; } need(failed, `${name} accepted ${JSON.stringify(args)}`); } need((await c("view_cart")).ok, "server unwell afterwards"); }],
];

let passed = 0;
for (const [i, [name, run]] of tasks.entries()) {
  const at = performance.now();
  try { await run(); passed++; console.log(`✓ ${String(i + 1).padStart(2)} ${name} (${Math.round(performance.now() - at)} ms)`); } catch (e) { console.log(`✗ ${String(i + 1).padStart(2)} ${name}: ${(e as Error).message}`); }
}
console.log(`\n${passed}/${tasks.length} passed`);
process.exit(passed === tasks.length ? 0 : 1);
