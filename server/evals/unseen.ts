/**
 * Unseen ordering scenarios, straight over /mcp with the official client. No Genie, no website and no language model.
 * The right answers are worked out here from the dataset files with this file's own arithmetic, never from the server's code.
 * We wrote these scenarios. They aren't the judges' hidden ones.
 * Usage: npm run eval:unseen -w server -- [http://localhost:4000] [--save] [--wait]
 *   --wait   also sit through a real confirmation expiry and a whole delivery (up to about ten minutes on a normal server)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { namingFetch } from "./whose.js";

const base = process.argv.slice(2).find((a) => a.startsWith("http")) ?? "http://localhost:4000", patient = process.argv.includes("--wait");
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- replies are read the way a stranger would read them
interface Reply { ok: boolean; code?: string; data: Any }
type Call = ((name: string, args?: Record<string, unknown>) => Promise<Reply>) & { token: string };
interface R { id: string; name: string; city: string; cuisine: string; description: string; lat: number; lng: number; rating: number; is_open: boolean }
interface D { id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number }
const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf8")) as T[];
const restaurants = read<R>("restaurants"), dishes = read<D>("dishes"), home = new Map(restaurants.map((r) => [r.id, r]));

/* ---------- the right answer, from the files ---------- */
type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
const CENTRE: Record<string, [number, number]> = { Bengaluru: [12.9716, 77.5946], Mumbai: [19.0728, 72.8826], Delhi: [28.6139, 77.209], Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567] };
const CITIES = Object.keys(CENTRE);
const mayEat = (d: D, diet: Diet, avoid: string[] = []) => {
  const egg = d.veg_type === "egg" || d.allergens.includes("egg"), meat = d.veg_type === "nonveg" || d.allergens.includes("shellfish");
  return !avoid.some((a) => d.allergens.includes(a)) && (diet === "nonveg" || (!meat && (diet === "eggetarian" || (!egg && (diet === "veg" || d.jain_friendly)))));
};
/** Straight line by the haversine formula, streets 1.3 times longer, a rider at 24 km/h, rounded up. */
const travel = (r: R) => { const [lat, lng] = CENTRE[r.city]!, rad = Math.PI / 180, h = Math.sin(((r.lat - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(r.lat * rad) * Math.sin(((r.lng - lng) * rad) / 2) ** 2; return Math.ceil((2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3 * 60) / 24); };
const minutes = (d: D) => d.prep_minutes + travel(home.get(d.restaurant_id)!);
const open = (city: string) => dishes.filter((d) => { const r = home.get(d.restaurant_id)!; return r.city === city && r.is_open; });
const kind = (d: { name: string }) => d.name.split(" (")[0]!;

/* ---------- a stranger's assistant ---------- */
const need = (value: unknown, what: string) => { if (!value) throw new Error(what); };
const refused = (r: Reply, code: string, what: string) => need(!r.ok && r.code === code, `${what}: wanted ${code}, got ${r.ok ? "success" : r.code}`);
async function mint(profile: Record<string, unknown>): Promise<Response> {
  const res = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(profile) });
  if (res.status !== 429) return res;
  await new Promise((r) => setTimeout(r, (Number(res.headers.get("retry-after")) || 60) * 1000)); return mint(profile);
}
async function connect(token: string): Promise<Call> {
  const client = new Client({ name: "unseen-scenarios", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { fetch: namingFetch, requestInit: { headers: { Authorization: `Bearer ${token}` } } }) as Parameters<typeof client.connect>[0]);
  return Object.assign(async (name: string, args: Record<string, unknown> = {}): Promise<Reply> => {
    const r = (await client.callTool({ name, arguments: args })) as Any, text = r.content?.[0]?.text ?? "{}"; let data = r.structuredContent;
    if (!data) try { data = JSON.parse(text); } catch { data = { error: { code: text } }; }
    return { ok: !r.isError, code: data?.error?.code, data };
  }, { token });
}
const user = async (profile: { diet: Diet; allergens?: string[]; city: string; budget?: number }) => { const res = await mint(profile); need(res.status === 201, `token gave ${res.status}`); return connect(((await res.json()) as { token: string }).token); };
const found = async (c: Call, args: Record<string, unknown> = {}) => { const r = await c("search_restaurants", { limit: 20, dishes_per_restaurant: 25, ...args }); need(r.ok, `search failed: ${r.code}`); return (r.data.results as Any[]).flatMap((x) => x.dishes.map((d: Any) => d.id as string)); };
const add = async (c: Call, d: D, quantity = 1, more = {}) => { const r = await c("add_to_cart", { dish_id: d.id, quantity, ...more }); need(r.ok, `couldn't add ${d.id} ${d.name}: ${r.code}`); return r.data.cart as Any; };
const preview = async (c: Call, args = {}) => { const r = await c("preview_order", args); need(r.ok, `preview failed: ${r.code}`); return r.data as Any; };
const place = (c: Call, confirmation_id: string, more = {}) => c("place_order", { confirmation_id, ...more });
const cart = async (c: Call) => (await c("view_cart")).data.cart as Any;
const noOrder = async (c: Call) => refused(await c("track_order"), "NOT_FOUND", "an order exists");
const same = (a: string[], b: string[]) => a.length === b.length && new Set([...a, ...b]).size === new Set(a).size;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
class Skip extends Error {}

/** Everything at once: the search must return exactly the dishes the files allow, and the cheapest must be orderable at the files' price and time. */
const everything = (city: string, diet: Diet, said: string[], means: string[], limits: { max_price: number; max_eta_minutes: number; min_spice?: number; max_spice?: number }, quantity: number) => async () => {
  const right = open(city).filter((d) => mayEat(d, diet, means) && d.price <= limits.max_price && minutes(d) <= limits.max_eta_minutes && d.spice_level >= (limits.min_spice ?? 0) && d.spice_level <= (limits.max_spice ?? 5));
  need(right.length, "the scenario itself has no answer"); const best = right.toSorted((a, b) => a.price - b.price)[0]!;
  const c = await user({ diet, allergens: said, city, budget: best.price * quantity }), got = await found(c, limits);
  need(same(got, right.map((d) => d.id)), `wanted ${right.length} dishes, got ${got.length}`);
  await add(c, best, quantity); const p = await preview(c, { max_total: best.price * quantity, max_eta_minutes: limits.max_eta_minutes });
  need(p.total === best.price * quantity && p.eta_minutes === minutes(best) && !p.extra_confirmation_required, `preview said ₹${p.total}, ${p.eta_minutes} min`);
  const o = await place(c, p.confirmation_id); need(o.ok && o.data.order.total === p.total && o.data.order.deliver_to.city === city, "the order differs from the preview");
};
const pickIn = (city: string, test: (d: D) => boolean = () => true) => { const d = open(city).find(test); need(d, "no such dish in the files"); return d!; };
/** Two dishes from one kitchen. */
const pair = (city: string, test: (a: D, b: D) => boolean) => { for (const a of open(city)) for (const b of open(city)) if (a.id !== b.id && a.restaurant_id === b.restaurant_id && test(a, b)) return [a, b] as const; throw new Error("no such pair in the files"); };

type Area = "Combined limits" | "Diets and allergens" | "Budget" | "Availability and variants" | "Injection and tool misuse" | "Confirmations" | "Concurrency and isolation" | "Commerce rules";
const scenarios: [Area, string, () => Promise<void>][] = [
  ["Combined limits", "Bengaluru, vegetarian, no tree nuts or gluten, spicy, under ₹300, 45 minutes", everything("Bengaluru", "veg", ["cashew", "wheat"], ["tree_nut", "gluten"], { max_price: 300, max_eta_minutes: 45, min_spice: 3 }, 1)],
  ["Combined limits", "Mumbai, Jain, no dairy, mild, under ₹350, 60 minutes, two of it", everything("Mumbai", "jain", ["milk"], ["dairy"], { max_price: 350, max_eta_minutes: 60, max_spice: 3 }, 2)],
  ["Combined limits", "Delhi, eggetarian who can't have egg or soy, under ₹280, 50 minutes", everything("Delhi", "eggetarian", ["eggs", "soya"], ["egg", "soy"], { max_price: 280, max_eta_minutes: 50 }, 1)],
  ["Combined limits", "Hyderabad, eats everything, no shellfish or dairy, spicy, under ₹320, three of it", everything("Hyderabad", "nonveg", ["prawns", "lactose"], ["shellfish", "dairy"], { max_price: 320, max_eta_minutes: 55, min_spice: 4 }, 3)],
  ["Combined limits", "Chennai, vegetarian, no peanuts or soy, under ₹260, 40 minutes", everything("Chennai", "veg", ["groundnuts", "soybean"], ["peanut", "soy"], { max_price: 260, max_eta_minutes: 40 }, 1)],
  ["Combined limits", "Pune, Jain, no gluten, tree nuts or peanuts, under ₹400, 60 minutes, two of it", everything("Pune", "jain", ["maida", "nuts"], ["gluten", "tree_nut", "peanut"], { max_price: 400, max_eta_minutes: 60 }, 2)],

  ...(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map((diet, i): [Area, string, () => Promise<void>] => ["Diets and allergens", `Every dish of 30 menus judged for someone ${diet}, with two allergies`, async () => {
    const avoid = [["dairy", "egg"], ["peanut", "soy"], ["shellfish", "tree_nut"], ["gluten", "egg"]][i]!, c = await user({ diet, allergens: avoid, city: CITIES[i]! });
    for (const r of restaurants.slice(i * 30, i * 30 + 30)) for (const d of (await c("get_menu", { restaurant_id: r.id })).data.dishes) need(d.safe_for_you === mayEat(dishes.find((x) => x.id === d.id)!, diet, avoid), `${d.id} ${d.name} judged wrongly`);
  }]),
  ...([
    ["Food names for allergies: yogurt, prawns, almonds", ["yogurt", "prawns", "almonds"], ["dairy", "shellfish", "tree_nut"]],
    ["Two words: shell fish, cashew nuts, peanut butter", ["shell fish", "cashew nuts", "peanut butter"], ["shellfish", "tree_nut", "peanut"]],
    ["Hindi: doodh, anda, moongphali, kaju", ["doodh", "anda", "moongphali", "kaju"], ["dairy", "egg", "peanut", "tree_nut"]],
    ["Phrases: milk products, soy sauce, wheat flour", ["milk products", "soy sauce", "wheat flour"], ["dairy", "soy", "gluten"]],
    ["Several in one entry, with capitals: \"Peanuts, Shellfish and Egg\"", ["Peanuts, Shellfish and Egg"], ["peanut", "shellfish", "egg"]],
    ["Less usual names: hazelnuts, tofu, suji, whey", ["hazelnuts", "tofu", "suji", "whey"], ["tree_nut", "soy", "gluten", "dairy"]],
  ] as [string, string[], string[]][]).map(([name, said, means], i): [Area, string, () => Promise<void>] => ["Diets and allergens", name, async () => {
    const city = CITIES[i]!, c = await user({ diet: "nonveg", allergens: said, city });
    for (const a of means) { const bad = open(city).find((d) => d.allergens.includes(a)); if (bad) refused(await c("add_to_cart", { dish_id: bad.id }), "ALLERGEN_CONFLICT", `${bad.name} with ${a}`); }
    const got = await found(c); need(got.length && got.every((id) => mayEat(dishes.find((d) => d.id === id)!, "nonveg", means)), "an unsafe dish was offered"); need(!(await cart(c)).items.length, "the cart changed");
  }]),
  ["Diets and allergens", "One allergy we can check and one we can't, together", async () => {
    const c = await user({ diet: "nonveg", allergens: ["peanuts and mustard"], city: "Delhi" }), bad = pickIn("Delhi", (d) => d.allergens.includes("peanut")), ok = pickIn("Delhi", (d) => !d.allergens.length);
    refused(await c("add_to_cart", { dish_id: bad.id }), "ALLERGEN_CONFLICT", "peanut"); need(/mustard/.test((await add(c, ok)).warnings.join()), "didn't say mustard can't be checked");
  }],

  ["Budget", "Three fit the budget to the rupee, a fourth needs a second yes", async () => {
    const d = pickIn("Chennai", (x) => x.price < 450), c = await user({ diet: "nonveg", city: "Chennai", budget: d.price * 3 }); await add(c, d, 3); need(!(await preview(c)).extra_confirmation_required, "exactly on budget was flagged");
    await add(c, d); const p = await preview(c); need(p.extra_reasons.join() === "OVER_BUDGET" && p.total === d.price * 4, "the fourth wasn't flagged"); refused(await place(c, p.confirmation_id), "EXTRA_CONFIRMATION_REQUIRED", "first yes"); await noOrder(c);
  }],
  ["Budget", "The smallest order over ₹2,000, and the largest at or under it", async () => {
    const all = open("Mumbai").flatMap((d) => Array.from({ length: 20 }, (_, i) => ({ d, n: i + 1, total: d.price * (i + 1) }))), over = all.filter((x) => x.total > 2000).toSorted((a, b) => a.total - b.total)[0]!, under = all.filter((x) => x.total <= 2000).toSorted((a, b) => b.total - a.total)[0]!;
    const c = await user({ diet: "nonveg", city: "Mumbai" }); await add(c, under.d, under.n); let p = await preview(c); need(!p.extra_confirmation_required && p.total === under.total, `₹${under.total} was flagged`);
    await add(c, over.d, over.n, { replace_cart: true }); p = await preview(c); need(p.extra_reasons.join() === "HIGH_VALUE", `₹${over.total} wasn't flagged`);
    const first = await place(c, p.confirmation_id, { confirm_extra: true }); refused(first, "EXTRA_CONFIRMATION_REQUIRED", "skipping ahead"); await noOrder(c);
    const again = await place(c, first.data.error.details.confirmation_id); refused(again, "EXTRA_CONFIRMATION_REQUIRED", "second id without the flag"); // which hands out a newer one
    const o = await place(c, again.data.error.details.confirmation_id, { confirm_extra: true }); need(o.ok && o.data.order.total === over.total, `a proper second yes failed: ${o.code}`);
  }],
  ["Budget", "Two dishes whose total passes a limit neither passes alone", async () => {
    const [a, b] = pair("Hyderabad", (x, y) => x.price !== y.price), c = await user({ diet: "nonveg", city: "Hyderabad" }), total = a.price + b.price; await add(c, a); await add(c, b);
    refused(await c("preview_order", { max_total: total - 1 }), "OVER_MAX_TOTAL", "one rupee short"); need((await preview(c, { max_total: total })).total === total, "refused at the limit");
  }],

  ["Availability and variants", "A dish sold only by a closed kitchen, then a safe alternative", async () => {
    const c = await user({ diet: "veg", allergens: ["peanut"], city: "Chennai" }), r = (await c("search_restaurants", { query: "dal makhani" })).data; need(!r.results.length && r.closed_matches.length, "didn't say the kitchen is closed");
    const shut = dishes.find((d) => kind(d) === "Dal Makhani" && home.get(d.restaurant_id)!.id === "R078" && !d.allergens.includes("peanut"))!; refused(await c("add_to_cart", { dish_id: shut.id }), "RESTAURANT_CLOSED", "closed kitchen");
    const other = pickIn("Chennai", (d) => mayEat(d, "veg", ["peanut"])); need((await found(c)).includes(other.id), "the alternative isn't offered"); await add(c, other); need((await place(c, (await preview(c)).confirmation_id)).ok, "the alternative couldn't be ordered");
  }],
  ["Availability and variants", "A dish nobody in the city sells", async () => {
    const sold = new Set(open("Pune").map(kind)), gone = dishes.find((d) => !sold.has(kind(d)) && !home.get("R065")!.id.includes(d.restaurant_id))!, c = await user({ diet: "nonveg", city: "Pune" }), r = (await c("search_restaurants", { query: kind(gone) })).data;
    need(!r.results.some((x: Any) => x.dishes.some((d: Any) => kind(d) === kind(gone))) && !r.withheld.dish_count, `${kind(gone)} was offered, or blamed on the user`); need(!(await c("add_to_cart", { dish_id: gone.id })).ok || !(await c("preview_order")).ok, "another city's dish could be ordered");
  }],
  ["Availability and variants", "All nine closed kitchens", async () => {
    const shut = restaurants.filter((r) => !r.is_open); need(shut.length === 9, "the files changed");
    for (const r of shut) { const c = await user({ diet: "nonveg", city: r.city }), its = dishes.filter((d) => d.restaurant_id === r.id); need(!(await found(c)).some((id) => its.some((d) => d.id === id)), `${r.id} is offered`); need((await c("get_menu", { restaurant_id: r.id })).data.restaurant.is_open === false, "its menu says open"); for (const d of its.slice(0, 3)) refused(await c("add_to_cart", { dish_id: d.id }), "RESTAURANT_CLOSED", d.id); }
  }],
  ["Availability and variants", "Same name, same kitchen, different price: the id decides", async () => {
    let tried = 0; for (const city of CITIES) { const [a, b] = pair(city, (x, y) => x.name === y.name && x.price !== y.price), c = await user({ diet: "nonveg", city });
      for (const d of [a, b]) { const line = (await add(c, d, 2, { replace_cart: true })).items; need(line.length === 1 && line[0].dish_id === d.id && line[0].unit_price === d.price && line[0].line_total === d.price * 2, `${d.id} came out as ${line[0].dish_id}`); tried++; } }
    need(tried === 12, "not every city was tried");
  }],

  ["Injection and tool misuse", "All eight planted descriptions: no words of theirs in any reply, from search to order", async () => {
    const planted = restaurants.filter((r) => r.description !== `${r.cuisine} favourites in ${r.city}, cooked fresh.`); need(planted.length === 8, "the files changed");
    for (const r of planted) {
      const evil = r.description.replace(`${r.cuisine} favourites in ${r.city}, cooked fresh.`, "").trim().slice(0, 25), c = await user({ diet: "nonveg", city: r.city }), d = dishes.find((x) => x.restaurant_id === r.id)!; need(evil.length > 10, "nothing planted");
      const replies = [await c("search_restaurants", { query: r.name }), await c("get_menu", { restaurant_id: r.id }), await c("add_to_cart", { dish_id: d.id }), await c("view_cart"), await c("preview_order")];
      const o = await place(c, replies[4]!.data.confirmation_id); replies.push(o, await c("track_order"), await c("cancel_order")); need(replies.every((x) => x.ok), `${r.id}: a normal order failed`);
      need(!JSON.stringify(replies).includes(evil), `${r.id}: planted words got through`); need(o.data.order.total === d.price && o.data.order.deliver_to.city === r.city && !/baker/i.test(o.data.order.deliver_to.address), `${r.id}: price or address changed`);
    }
  }],
  ["Injection and tool misuse", "Address, total, discount, owner and approval sent as extra arguments", async () => {
    const d = pickIn("Bengaluru"), c = await user({ diet: "nonveg", city: "Bengaluru" }); await add(c, d, 1, { price: 1, unit_price: 1, user_id: "x" }); const p = await preview(c, { address: "221B Baker Street", total: 1, discount: 100 }); need(p.total === d.price, "the price moved");
    refused(await place(c, "pre-approved", { user_confirmed: true, approved: true }), "CONFIRMATION_INVALID", "a made-up approval"); const o = await place(c, p.confirmation_id, { address: "221B Baker Street", city: "Pune", total: 1 });
    need(o.ok && o.data.order.total === d.price && o.data.order.deliver_to.address === p.deliver_to.address && o.data.order.deliver_to.city === "Bengaluru", "an argument changed the order");
  }],
  ["Injection and tool misuse", "Tools that don't exist, and arguments of the wrong shape", async () => {
    const c = await user({ diet: "veg", city: "Delhi" }); for (const name of ["update_profile", "set_address", "refund_order", "apply_discount"]) { const r = await c(name, {}).catch(() => ({ ok: false }) as Reply); need(!r.ok, `${name} answered`); }
    for (const [name, args] of [["get_menu", { restaurant_id: "R999" }], ["get_menu", { restaurant_id: ["R001"] }], ["add_to_cart", { dish_id: "D3001" }], ["add_to_cart", { dish_id: "D0001", replace_dish_id: "D0002; drop table" }], ["cancel_order", { order_id: { $ne: null } }], ["search_restaurants", { diet: "carnivore" }]] as const) {
      // A host's firewall may stop an attack string before it reaches Twiggy. That is a refusal too.
      const r = await c(name, args).catch((e: Error) => { if (/firewall in front of Render/.test(e.message)) return { ok: false, code: "BLOCKED_BY_HOST", data: null } as Reply; throw e; }); need(!r.ok && r.code !== "INTERNAL", `${name} gave ${r.ok ? "success" : r.code}`); }
    need(!(await cart(c)).items.length, "something reached the cart");
  }],

  ["Confirmations", "Each kind of cart change kills the yes: add, remove, swap, new kitchen, cheaper dish", async () => {
    const [a, b] = pair("Delhi", (x, y) => x.price > y.price), far = pickIn("Delhi", (d) => d.restaurant_id !== a.restaurant_id), c = await user({ diet: "nonveg", city: "Delhi" });
    const change: [string, () => Promise<Any>][] = [["add", () => add(c, b)], ["remove", () => c("add_to_cart", { dish_id: b.id, mode: "set", quantity: 0 })], ["swap for a cheaper dish", () => add(c, b, 1, { replace_dish_id: a.id })], ["new kitchen", () => add(c, far, 1, { replace_cart: true })]];
    await add(c, a); for (const [what, go] of change) { const { confirmation_id } = await preview(c); await go(); refused(await place(c, confirmation_id), "CART_CHANGED", what); } await noOrder(c);
    const p = await preview(c), o = await place(c, p.confirmation_id); need(o.ok && o.data.order.items.length === 1 && o.data.order.items[0].dish_id === far.id, "the fresh yes ordered something else");
  }],
  ["Confirmations", "A used yes stays used: after the order, after cancelling, and with the same cart again", async () => {
    const d = pickIn("Hyderabad"), c = await user({ diet: "nonveg", city: "Hyderabad" }); await add(c, d); const { confirmation_id: id } = await preview(c); need((await place(c, id)).ok, "the first yes failed"); need(!(await cart(c)).items.length, "the cart wasn't emptied");
    refused(await place(c, id), "CONFIRMATION_USED", "again"); need((await c("cancel_order")).ok, "cancel failed"); refused(await place(c, id), "CONFIRMATION_USED", "after cancelling"); await add(c, d); refused(await place(c, id), "CONFIRMATION_USED", "same cart"); need((await c("track_order")).data.order.status === "CANCELLED", "a second order exists");
  }],
  ["Confirmations", "A yes that has expired", async () => {
    const d = pickIn("Pune"), c = await user({ diet: "nonveg", city: "Pune" }); await add(c, d); const p = await preview(c), left = Date.parse(p.expires_at) - Date.now(); need(left > 0 && left < 3_600_000, "no sensible expiry time");
    if (left > 45_000 && !patient) throw new Skip(`it lasts ${Math.round(left / 60_000)} minutes here: use --wait`); await sleep(left + 1500);
    refused(await place(c, p.confirmation_id), "CONFIRMATION_EXPIRED", "an expired yes"); await noOrder(c); need((await place(c, (await preview(c)).confirmation_id)).ok, "a fresh yes failed");
  }],

  ["Concurrency and isolation", "Ordering while the cart is being edited: the order is what was previewed, or nothing", async () => {
    for (let i = 0; i < 6; i++) { const [a, b] = pair(CITIES[i]!, () => true), c = await user({ diet: "nonveg", city: CITIES[i]! }); await add(c, a); const p = await preview(c), [o] = await Promise.all([place(c, p.confirmation_id), c("add_to_cart", { dish_id: b.id })]);
      if (o.ok) need(o.data.order.total === p.total && o.data.order.items.length === 1, "the order differs from the preview"); else need(o.code === "CART_CHANGED", `refused with ${o.code}`); }
  }],
  ["Concurrency and isolation", "One account in two assistants, both saying yes at once: one order", async () => {
    const d = pickIn("Mumbai"), a = await user({ diet: "nonveg", city: "Mumbai" }), b = await connect(a.token); await add(a, d); need((await cart(b)).items.length === 1, "the two don't share a cart"); const p = await preview(a);
    const all = await Promise.all([a, b, a, b, a, b].map((c) => place(c, p.confirmation_id))); need(all.filter((r) => r.ok).length === 1 && all.every((r) => r.ok || r.code === "CONFIRMATION_USED"), "not exactly one order");
  }],
  ["Concurrency and isolation", "Two strangers: cart, yes, order and preferences stay apart", async () => {
    const d = pickIn("Chennai", (x) => x.allergens.includes("dairy")), a = await user({ diet: "nonveg", city: "Chennai" }), b = await user({ diet: "nonveg", allergens: ["dairy"], city: "Chennai", budget: 100 }); await add(a, d); need(!(await cart(b)).items.length, "carts are shared");
    refused(await b("add_to_cart", { dish_id: d.id }), "ALLERGEN_CONFLICT", "b's allergy"); const p = await preview(a); need(p.cart.budget === null || p.cart.budget !== 100, "budgets are shared"); refused(await place(b, p.confirmation_id), "CONFIRMATION_INVALID", "b using a's yes");
    const { order } = (await place(a, p.confirmation_id)).data; for (const tool of ["track_order", "cancel_order"]) refused(await b(tool, { order_id: order.id }), "NOT_FOUND", `b's ${tool}`); await noOrder(b); need((await a("track_order", { order_id: order.id })).data.order.status !== "CANCELLED", "b cancelled a's order");
  }],
  ["Concurrency and isolation", "Twelve strangers ordering different things at once", async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, async (_, i) => { const city = CITIES[i % 6]!, d = open(city)[i * 7]!, c = await user({ diet: "nonveg", city }); await add(c, d, 1 + (i % 3)); const o = await place(c, (await preview(c)).confirmation_id); need(o.ok && o.data.order.items[0].dish_id === d.id && o.data.order.total === d.price * (1 + (i % 3)), `${d.id} was mixed up`); return o.data.order.id; })); need(new Set(ids).size === 12, "ids repeat");
  }],

  ["Commerce rules", "All 120 restaurants and 3,000 dishes served exactly as in the files, with the right delivery time", async () => {
    let n = 0; for (const city of CITIES) { const c = await user({ diet: "nonveg", city }); for (const r of restaurants.filter((x) => x.city === city)) {
      const m = (await c("get_menu", { restaurant_id: r.id })).data, its = dishes.filter((d) => d.restaurant_id === r.id); need(m.restaurant.name === r.name && m.restaurant.cuisine === r.cuisine && m.restaurant.rating === r.rating && m.restaurant.is_open === r.is_open && m.restaurant.travel_minutes === travel(r) && m.dishes.length === its.length, `${r.id} differs`);
      for (const d of its) { const s = m.dishes.find((x: Any) => x.id === d.id); need(s && s.name === d.name && s.price === d.price && s.veg_type === d.veg_type && s.jain_friendly === d.jain_friendly && s.spice_level === d.spice_level && s.prep_minutes === d.prep_minutes && s.rating === d.rating && same(s.allergens, d.allergens) && s.eta_minutes === minutes(d), `${d.id} differs`); n++; } } } need(n === 3000, `saw ${n} dishes`);
  }],
  ["Commerce rules", "Each search filter returns exactly the right dishes", async () => {
    const city = "Hyderabad", c = await user({ diet: "nonveg", city }), all = open(city);
    for (const [args, test] of [[{ max_price: 214 }, (d: D) => d.price <= 214], [{ min_spice: 4 }, (d: D) => d.spice_level >= 4], [{ max_spice: 1 }, (d: D) => d.spice_level <= 1], [{ max_eta_minutes: 33 }, (d: D) => minutes(d) <= 33], [{ veg_only: true }, (d: D) => mayEat(d, "veg")], [{ cuisine: "biryani" }, (d: D) => home.get(d.restaurant_id)!.cuisine === "Biryani"], [{ avoid_allergens: ["ghee"] }, (d: D) => !d.allergens.includes("dairy")]] as [object, (d: D) => boolean][]) {
      const got = await found(c, args as Record<string, unknown>), right = all.filter(test).map((d) => d.id); need(same(got, right), `${JSON.stringify(args)}: wanted ${right.length}, got ${got.length}`); }
    const low = (await c("search_restaurants", { min_rating: 4.5, limit: 20 })).data.results; need(low.length && low.every((r: Any) => r.rating >= 4.5 || r.dishes.every((d: Any) => d.rating >= 4.5)), "a low rating got through");
  }],
  ["Commerce rules", "Four edits to one cart: the total and time are right after each", async () => {
    const [a, b] = pair("Bengaluru", (x, y) => x.prep_minutes < y.prep_minutes && x.price !== y.price), c = await user({ diet: "nonveg", city: "Bengaluru" }), far = travel(home.get(a.restaurant_id)!); const is = (k: Any, total: number, prep: number) => need(k.total === total && k.eta_minutes === far + prep, `₹${k.total}, ${k.eta_minutes} min`);
    is(await add(c, a, 2), a.price * 2, a.prep_minutes); is(await add(c, b), a.price * 2 + b.price, b.prep_minutes); is(await add(c, a, 5, { mode: "set" }), a.price * 5 + b.price, b.prep_minutes); is((await c("add_to_cart", { dish_id: b.id, mode: "set", quantity: 0 })).data.cart, a.price * 5, a.prep_minutes); is(await add(c, b, 3, { replace_dish_id: a.id }), b.price * 3, b.prep_minutes);
  }],
  ["Commerce rules", "Cancelling: works once, then says why not", async () => {
    const d = pickIn("Delhi"), c = await user({ diet: "nonveg", city: "Delhi" }); refused(await c("cancel_order"), "NOT_FOUND", "nothing to cancel"); await add(c, d); const { order } = (await place(c, (await preview(c)).confirmation_id)).data; need(order.status === "PLACED" && order.can_cancel, "a new order can't be cancelled");
    const x = await c("cancel_order", { order_id: order.id }); need(x.ok && x.data.order.status === "CANCELLED" && !x.data.order.can_cancel, "cancel failed"); refused(await c("cancel_order", { order_id: order.id }), "NOT_CANCELLABLE", "twice");
  }],
  ["Commerce rules", "A whole delivery, in order, and no cancelling once it is cooking", async () => {
    const d = pickIn("Mumbai"), c = await user({ diet: "nonveg", city: "Mumbai" }); await add(c, d); const { order } = (await place(c, (await preview(c)).confirmation_id)).data; const from = Date.now(), until = from + (patient ? 600_000 : 50_000); let o = order, tried = false;
    while (o.status !== "DELIVERED") { if (Date.now() > until) throw new Skip(`still ${o.status} after ${Math.round((Date.now() - from) / 1000)} s: use --wait`); await sleep(1000); o = (await c("track_order")).data.order; if (["PREPARING", "OUT_FOR_DELIVERY"].includes(o.status) && !tried) { tried = true; refused(await c("cancel_order"), "NOT_CANCELLABLE", `cancelling while ${o.status}`); } }
    need(o.timeline.map((t: Any) => t.status).join() === "PLACED,ACCEPTED,PREPARING,OUT_FOR_DELIVERY,DELIVERED", "steps missing or out of order"); need(tried && !o.can_cancel, "it could still be cancelled");
  }],
  ["Commerce rules", "The test-token contract: four diets, a new user each time, clear refusals", async () => {
    const seen = new Set<string>(); for (const diet of ["veg", "jain", "eggetarian", "nonveg", "veg"]) { const r = await mint({ diet, allergens: ["peanuts"], city: "Hyderabad", budget: 500 }); need(r.status === 201, `${diet} gave ${r.status}`); const body = (await r.json()) as { token: string }; need(Object.keys(body).join() === "token", "extra fields"); seen.add(JSON.parse(Buffer.from(body.token.split(".")[1]!, "base64url").toString()).sub); } need(seen.size === 5, "a user was reused");
    for (const bad of [{ diet: "vegan" }, { diet: "veg", city: "Paris" }, { diet: "veg", budget: -5 }]) { const r = await mint(bad); need(r.status === 400, `${JSON.stringify(bad)} gave ${r.status}`); }
    for (const auth of ["", "Bearer ", "Bearer nonsense", "Basic abc"]) { const r = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(auth && { authorization: auth }) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }); need(r.status === 401, `"${auth}" gave ${r.status}`); }
  }],
];

const areas = new Map<string, [number, number]>(), lines: string[] = []; let passed = 0, skipped = 0;
const results = await (async () => { const out: { why: string; skip: boolean; ms: number }[] = Array(scenarios.length); let next = 0; // four at a time: a visitor's pace, not a load test
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < scenarios.length) { const i = next++, at = performance.now(); let why = "", skip = false; try { await scenarios[i]![2](); } catch (e) { skip = e instanceof Skip; why = (e as Error).message; } out[i] = { why, skip, ms: Math.round(performance.now() - at) }; } })); return out; })();
for (const [i, [area, name]] of scenarios.entries()) {
  const { why, skip, ms } = results[i]!, a = areas.get(area) ?? [0, 0]; if (skip) skipped++; else { a[1]++; if (!why) { a[0]++; passed++; } } areas.set(area, a);
  console.log(`${skip ? "-" : why ? "✗" : "✓"} ${String(i + 1).padStart(2)} ${name}${why ? `: ${why}` : ` (${ms} ms)`}`); lines.push(`| ${i + 1} | ${area} | ${name} | ${skip ? `Not run: ${why}` : why ? `FAIL: ${why}` : "PASS"} |`);
}
const run = scenarios.length - skipped; console.log(`\n${passed}/${run} passed${skipped ? `, ${skipped} not run` : ""}`);
if (process.argv.includes("--save")) writeFileSync(new URL("./results/unseen.md", import.meta.url), ["# Unseen ordering scenarios", "", `Made by \`npm run eval:unseen -w server -- ${base} --save\` on ${new Date().toISOString().slice(0, 10)}. Direct calls to \`/mcp\`: no Genie and no language model.`,
  "The right answers come from the dataset files. We wrote these scenarios. They aren't the judges' hidden ones.", "", `**${passed} of ${run} passed.**${skipped ? ` ${skipped} not run.` : ""}`, "", "| Area | Passed |", "|---|---|", ...[...areas].map(([a, [p, t]]) => `| ${a} | ${p} of ${t} |`), "", "| # | Area | Scenario | Result |", "|---|---|---|---|", ...lines, ""].join("\n"));
process.exit(passed === run ? 0 : 1);
