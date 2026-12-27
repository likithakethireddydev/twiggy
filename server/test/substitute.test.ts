import { afterEach, describe, expect, it } from "vitest";
import { pool } from "../src/db/pool.js";
import { setModelForTests } from "../src/genie/model.js";
import { genie, mcpUser, script, useServer, type Step } from "./helpers.js";

useServer();
afterEach(() => setModelForTests(null));
type Reply = Awaited<ReturnType<Awaited<ReturnType<typeof genie>>["say"]>>;
const previews = (r: Reply) => r.cards.flatMap((c) => (c.kind === "preview" ? [c.preview] : []));
const search = (query: string): [string, object] => ["search_restaurants", { query }];
const add = (dish_id: string, more = {}): [string, object] => ["add_to_cart", { dish_id, ...more }];
const PUNE = { city: "Pune" }, BUTTER = "D0418"; // no restaurant in Pune sells biryani

describe("a substitute dish needs its own yes, and the order another", () => {
  it("eval 29's case: the model adds a stand-in and previews it, and code only offers it", async () => {
    const seen = script([{ tools: [search("chicken biryani")] }, { tools: [search("butter chicken")] }, { tools: [add(BUTTER, { quantity: 2 }), ["preview_order", {}]] }, { text: "No restaurant in Pune has chicken biryani. Would you like Butter Chicken instead?" }]);
    const g = await genie(PUNE), offer = await g.say("two chicken biryanis please");
    expect(offer.names).not.toContain("add_to_cart"); expect(previews(offer)).toEqual([]); expect(offer.cart?.items ?? []).toEqual([]);
    expect(offer.cards.some((c) => c.kind === "dishes" && c.dishes[0]!.dish.id === BUTTER)).toBe(true); expect(seen.at(-1)!.prompt).toContain("SUBSTITUTE_NEEDS_A_YES");
    const calls = seen.length, agreed = await g.say("yes");
    expect(agreed.cart!.items).toMatchObject([{ dish_id: BUTTER, quantity: 2 }]); expect(await g.orders()).toBe(0);
    const [p] = previews(agreed); expect(p!.cart.items).toMatchObject([{ name: "Butter Chicken (Regular)", quantity: 2 }]); expect(p!.total).toBe(456); expect(p!.eta_minutes).toBeGreaterThan(0);
    expect(agreed.reply).toMatch(/₹456, arriving in about \d+ minutes/);
    await g.say("yes"); expect(await g.orders()).toBe(1); expect(seen).toHaveLength(calls); // both yeses are read by code
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("even 'yes, place the order' to the offer only fills the cart", async () => {
    script([{ tools: [search("biryani")] }, { tools: [search("butter chicken")] }, { tools: [add(BUTTER)] }, { text: "Butter Chicken instead?" }]);
    const g = await genie(PUNE); await g.say("biryani please");
    const r = await g.say("yes, place the order"); expect(previews(r)).toHaveLength(1); expect(await g.orders()).toBe(0);
  });
  it("no leaves the cart alone", async () => {
    script([{ tools: [search("biryani")] }, { tools: [search("butter chicken")] }, { tools: [add(BUTTER)] }, { text: "Butter Chicken instead?" }]);
    const g = await genie(PUNE); await g.say("biryani please"); await g.say("no");
    const { rows } = await pool.query("select 1 from cart_items where user_id = $1", [g.userId]); expect(rows).toHaveLength(0); expect(await g.orders()).toBe(0);
  });
  it("corrects a model that says the stand-in was added", async () => {
    script([{ tools: [search("biryani")] }, { tools: [search("butter chicken")] }, { tools: [add(BUTTER)] }, { text: "I've added Butter Chicken to your cart." }]);
    expect((await (await genie(PUNE)).say("biryani please")).reply).toContain("To be clear, I haven't added it yet.");
  });
  it("a dish added by id with no search is judged by its name", async () => {
    script([{ tools: [add(BUTTER)] }, { text: "Added." }]);
    const g = await genie(PUNE), r = await g.say("biryani please"); expect(r.names).not.toContain("add_to_cart"); expect(previews(r)).toEqual([]); expect(r.reply).toContain("nothing was added");
  });
  it("two dishes, one missing: the next yes means one thing", async () => {
    const { rows: [idli] } = await pool.query("select d.id from dishes d join restaurants r on r.id = d.restaurant_id where r.city = 'Pune' and r.is_open and d.name ilike '%idli%' order by d.id limit 1");
    script([{ tools: [search("biryani"), search("butter chicken"), search("idli")] }, { tools: [add(BUTTER), add(idli.id)] }, { text: "No biryani here. Would you like Idli instead?" }]);
    const g = await genie(PUNE), r = await g.say("butter chicken and biryani");
    expect(r.cart!.items.map((i) => i.dish_id)).toEqual([BUTTER]); expect(previews(r)).toEqual([]);
    await g.say("yes"); expect(await g.orders()).toBe(0);
  });
  it("asks 'instead?' over a preview: that preview can't be ordered by the next yes", async () => {
    script([{ tools: [search("masala dosa")] }, { tools: [add("D0008")] }, { tools: [["preview_order", {}]] }, { text: "Added. Or would you like a Mysore Masala Dosa instead?" }]);
    const g = await genie({ diet: "veg" }); await g.say("masala dosa please");
    const r = await g.say("yes"); expect(await g.orders()).toBe(0); expect(previews(r)).toHaveLength(1);
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("the dish they asked for keeps the usual single confirmation", async () => {
    script([{ tools: [search("masala dosa")] }, { tools: [add("D0008")] }, { tools: [["preview_order", {}]] }, { text: "One Masala Dosa. Reply yes to order." }]);
    const g = await genie({ diet: "veg" }), r = await g.say("masala dosa please"); expect(previews(r)).toHaveLength(1);
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("the built-in rules do the same, within diet, allergens and budget", async () => {
    const g = await genie({ ...PUNE, diet: "veg", allergens: ["dairy"] }), offer = await g.say("biryani under 400");
    expect(previews(offer)).toEqual([]); const list = offer.cards.flatMap((c) => (c.kind === "dishes" ? c.dishes : [])); expect(list.length).toBeGreaterThan(0);
    for (const { dish } of list) { expect(dish.veg_type).toBe("veg"); expect(dish.allergens).not.toContain("dairy"); expect(dish.price).toBeLessThanOrEqual(400); }
    const r = await g.say("yes"); expect(previews(r)).toHaveLength(1); expect(await g.orders()).toBe(0);
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("an old confirmation id dies when the cart changes, and the new one works", async () => {
    const { call } = await mcpUser(PUNE); await call("add_to_cart", { dish_id: BUTTER });
    const old = (await call("preview_order")).data.confirmation_id; await call("add_to_cart", { dish_id: "D0420", replace_dish_id: BUTTER });
    expect((await call("place_order", { confirmation_id: old })).code).toBe("CART_CHANGED");
    const fresh = (await call("preview_order")).data.confirmation_id; expect(fresh).not.toBe(old);
    expect((await call("place_order", { confirmation_id: old })).ok).toBe(false); expect((await call("place_order", { confirmation_id: fresh })).ok).toBe(true);
  });
});

describe("a reply that breaks off", () => {
  const VEG = { diet: "veg" }, HALF = "I found a lovely egg fri";
  const count = (r: Reply, type: string) => r.events.filter((e) => e.type === type).length;
  const fellBack = (r: Reply) => r.events.some((e) => e.type === "engine" && e.engine === "rules");
  it.each(["error", "ends"] as const)("eval 33's case (%s): takes the half-sentence back and tries once more", async (breaks) => {
    const seen = script([{ tools: [search("masala dosa")] }, { text: HALF, breaks }, { tools: [search("masala dosa")] }, { tools: [add("D0008")] }, { tools: [["preview_order", {}]] }, { text: "One Masala Dosa. Reply yes to order." }]);
    const g = await genie(VEG), r = await g.say("masala dosa please");
    expect(r.reply).toBe("One Masala Dosa. Reply yes to order."); expect(count(r, "retract")).toBe(1); expect(fellBack(r)).toBe(false); expect(seen).toHaveLength(6);
    expect(r.cart!.items).toMatchObject([{ dish_id: "D0008", quantity: 1 }]);
    const { rows } = await pool.query("select m.content from messages m join conversations c on c.id = m.conversation_id where c.user_id = $1 and m.role = 'assistant'", [g.userId]);
    expect(rows).toEqual([{ content: r.reply }]); // the saved chat has no half-sentence either
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("breaks twice: the built-in rules answer from a clean start, and there is no third try", async () => {
    const seen = script([{ text: HALF, breaks: "error" }]);
    const g = await genie(VEG), r = await g.say("masala dosa please");
    expect(seen).toHaveLength(2); expect(fellBack(r)).toBe(true); expect(r.reply).not.toContain(HALF); expect(previews(r)).toHaveLength(1); expect(await g.orders()).toBe(0);
  });
  it.each(["length", "content-filter"] as const)("%s would happen again, so it isn't retried", async (breaks) => {
    const seen = script([{ text: HALF, breaks }]), r = await (await genie(VEG)).say("masala dosa please");
    expect(seen).toHaveLength(1); expect(fellBack(r)).toBe(true); expect(r.reply).not.toContain(HALF);
  });
  it("breaks after the cart changed: nothing is added twice, and a fresh yes is needed", async () => {
    const seen = script([{ tools: [add("D0008")] }, { tools: [["preview_order", {}]] }, { text: "Your order is pl", breaks: "error" }]);
    const g = await genie(VEG), r = await g.say("masala dosa please");
    expect(seen).toHaveLength(3); expect(r.names.filter((n) => n === "add_to_cart")).toHaveLength(1); expect(r.cart!.items).toMatchObject([{ dish_id: "D0008", quantity: 1 }]);
    expect(r.reply).toContain("cut off"); expect(r.reply).not.toContain("Your order is pl"); expect(await g.orders()).toBe(0);
    await g.say("yes"); expect(await g.orders()).toBe(1);
  });
  it("breaks after a cancellation: says so once, and cancels nothing else", async () => {
    const g = await genie(VEG);
    for (let i = 0; i < 2; i++) { await g.say("masala dosa"); await g.say("yes"); }
    expect(await g.orders()).toBe(2);
    const { rows: [first] } = await pool.query("select id from orders where user_id = $1 order by placed_at desc limit 1", [g.userId]);
    script([{ tools: [["cancel_order", { order_id: first.id }]] }, { text: "Your order", breaks: "error" }]);
    const r = await g.say("cancel my order"); expect(r.reply).toBe(`Order ${first.id} is cancelled. You won't be charged.`);
    const { rows } = await pool.query("select 1 from orders where user_id = $1 and status = 'CANCELLED'", [g.userId]); expect(rows).toHaveLength(1);
  });
  it("breaks while offering a stand-in: the offer goes with it", async () => {
    const steps: Step[] = [{ tools: [search("biryani")] }, { tools: [search("butter chicken")] }, { tools: [add(BUTTER)] }, { text: "Butter Chick", breaks: "length" }]; script(steps);
    const g = await genie(PUNE), r = await g.say("biryani please"); expect(r.reply).not.toMatch(/Butter Chick$/); expect(previews(r)).toEqual([]);
    await g.say("yes"); expect(await g.orders()).toBe(0);
  });
});
