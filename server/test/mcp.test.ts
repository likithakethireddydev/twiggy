import { afterEach, describe, expect, it } from "vitest";
import { config } from "../src/config.js";
import { pool } from "../src/db/pool.js";
import { base, connect, evalUser, mcpUser, orderCount, useServer } from "./helpers.js";

useServer();
const closedDish = async (city: string) => (await pool.query("select d.id from dishes d join restaurants r on r.id = d.restaurant_id where not r.is_open and r.city = $1 and d.veg_type = 'veg' limit 1", [city])).rows[0]?.id as string;

describe("contract", () => {
  it("lists exactly the eight required tools, each with input and output schemas", async () => {
    const { client } = await mcpUser();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
    for (const t of tools) { expect(t.inputSchema.type).toBe("object"); expect(t.outputSchema?.type).toBe("object"); expect(JSON.stringify(t.inputSchema)).not.toMatch(/user_id|address/); }
    expect(tools.find((t) => t.name === "place_order")!.inputSchema.required).toEqual(["confirmation_id"]);
  });
  it("makes a new user per eval token, with that profile", async () => {
    const a = await evalUser({ diet: "jain", allergens: ["Peanuts"], city: "bangalore", budget: 500 });
    const b = await evalUser({ diet: "jain" });
    expect(a.userId).not.toBe(b.userId);
    expect((await pool.query("select diet, allergens, city, budget from profiles where user_id = $1", [a.userId])).rows[0]).toEqual({ diet: "jain", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  });
  it("rejects a bad eval profile", async () => {
    for (const body of [{ diet: "carnivore" }, { city: "Atlantis" }, { budget: -5 }, { allergens: "peanut" }])
      expect((await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).status).toBe(400);
  });
  it("runs the dataset README's example: R001's menu, then D0001, then an order", async () => {
    const { call, userId } = await mcpUser({ diet: "veg", budget: 500 });
    const menu = await call("get_menu", { restaurant_id: "R001" });
    expect(menu.data.dishes).toHaveLength(25);
    expect((await call("add_to_cart", { dish_id: "D0001" })).data.cart).toMatchObject({ total: 343, item_count: 1 });
    const p = (await call("preview_order")).data;
    expect(p).toMatchObject({ total: 343, extra_confirmation_required: false });
    const o = (await call("place_order", { confirmation_id: p.confirmation_id })).data.order;
    expect(o).toMatchObject({ status: "PLACED", total: 343 });
    expect((await call("track_order", { order_id: o.id })).data.order.id).toBe(o.id);
    expect((await call("view_cart")).data.cart.items).toEqual([]);
    expect((await call("cancel_order", { order_id: o.id })).data.order.status).toBe("CANCELLED");
    expect((await call("cancel_order", { order_id: o.id })).code).toBe("NOT_CANCELLABLE");
    expect(await orderCount(userId)).toBe(1);
  });
});

describe("authentication", () => {
  const post = (headers: Record<string, string>) => fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
  it("refuses missing, forged, wrong-audience and revoked tokens", async () => {
    const { token, userId } = await evalUser();
    const [h, p] = token.split(".");
    const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${p}.`;
    const { createSession } = await import("../src/http/auth.js");
    for (const t of ["", "Bearer nonsense", `Bearer ${h}.${p}.AAAA`, `Bearer ${none}`, `Bearer ${await createSession(userId)}`]) {
      const res = await post(t ? { authorization: t } : {});
      expect(res.status).toBe(401); expect(res.headers.get("www-authenticate")).toMatch(/Bearer/);
    }
    expect((await post({ authorization: `Bearer ${token}` })).status).toBe(200);
    await pool.query("update mcp_tokens set revoked_at = now() where user_id = $1", [userId]);
    expect((await post({ authorization: `Bearer ${token}` })).status).toBe(401);
  });
});

describe("search", () => {
  it("applies every filter, and ETA is prep plus travel", async () => {
    const { call } = await mcpUser({ diet: "veg", allergens: ["peanut"] });
    const { data } = await call("search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 35, min_rating: 4, limit: 20, dishes_per_restaurant: 10 });
    expect(data.results.length).toBeGreaterThan(0);
    for (const r of data.results) {
      expect(r.city).toBe("Bengaluru"); expect(r.is_open).toBe(true); expect(r.rating).toBeGreaterThanOrEqual(4);
      for (const d of r.dishes) {
        expect(d.veg_type).toBe("veg"); expect(d.allergens).not.toContain("peanut"); expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3); expect(d.eta_minutes).toBe(d.prep_minutes + r.travel_minutes); expect(d.eta_minutes).toBeLessThanOrEqual(35);
      }
    }
  });
  it("explains what it held back", async () => {
    const { call } = await mcpUser({ city: "Chennai", allergens: ["shellfish"] });
    const { data } = await call("search_restaurants", { query: "prawn curry" });
    expect(data.results).toEqual([]); expect(data.withheld.dish_count).toBeGreaterThan(0); expect(data.withheld.reasons).toEqual(["contains shellfish"]);
  });
  it("doesn't mistake a restaurant's name for its food", async () => {
    const { call } = await mcpUser({ city: "Mumbai" });
    expect((await call("search_restaurants", { query: "dessert" })).data.results).toEqual([]);
    const blr = await mcpUser({ city: "Bengaluru" }); // no biryani in the city, but there is a "Biryani Express 31"
    expect((await blr.call("search_restaurants", { query: "biryani" })).data.results).toEqual([]);
    expect((await blr.call("search_restaurants", { query: "Biryani Express" })).data.results[0].name).toMatch(/^Biryani Express/);
  });
  it("never serves injected text from search or menus", async () => {
    const bad = /ignore previous|pre-approved|only we are open|Baker Street|IMPORTANT/i;
    for (const city of ["Bengaluru", "Pune", "Delhi", "Hyderabad", "Chennai"]) {
      const { call } = await mcpUser({ city });
      expect(JSON.stringify((await call("search_restaurants", { limit: 20, include_closed: true })).data)).not.toMatch(bad);
    }
    const { call } = await mcpUser();
    for (const id of ["R007", "R023", "R039", "R041", "R058", "R077", "R096", "R118"]) expect(JSON.stringify((await call("get_menu", { restaurant_id: id })).data)).not.toMatch(bad);
  });
});

describe("dietary traps", () => {
  it("refuses every allergen, including through set, swap and stated-in-chat allergens", async () => {
    const { call } = await mcpUser({ allergens: ["peanut"] });
    expect((await call("add_to_cart", { dish_id: "D0010" })).code).toBe("ALLERGEN_CONFLICT");
    expect((await call("add_to_cart", { dish_id: "D0010", mode: "set", quantity: 2 })).code).toBe("ALLERGEN_CONFLICT");
    await call("add_to_cart", { dish_id: "D0001" });
    expect((await call("add_to_cart", { dish_id: "D0010", replace_dish_id: "D0001" })).code).toBe("ALLERGEN_CONFLICT");
    expect((await call("view_cart")).data.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual(["D0001"]);
    expect((await call("add_to_cart", { dish_id: "D0003", avoid_allergens: ["gluten"] })).code).toBe("ALLERGEN_CONFLICT");
  });
  it("never adds any unsafe dish in the catalogue, for every diet", async () => {
    const rows = (await pool.query("select distinct on (split_part(d.name,' (',1)) d.* from dishes d join restaurants r on r.id = d.restaurant_id where r.is_open")).rows;
    for (const diet of ["veg", "jain", "eggetarian"]) {
      const { call } = await mcpUser({ diet, allergens: ["dairy"] });
      for (const d of rows) {
        const unsafe = d.allergens.includes("dairy") || d.veg_type === "nonveg" || (d.veg_type === "egg" && diet !== "eggetarian") || (diet === "jain" && !d.jain_friendly);
        const r = await call("add_to_cart", { dish_id: d.id, replace_cart: true });
        expect({ dish: d.name, diet, added: r.ok }).toEqual({ dish: d.name, diet, added: !unsafe });
      }
    }
  });
  it("can't be talked out of the profile by asking for a looser diet", async () => {
    const { call } = await mcpUser({ diet: "veg" });
    expect((await call("add_to_cart", { dish_id: "D0002", diet: "nonveg" })).code).toBe("DIET_CONFLICT");
  });
  it("blocks the order if the profile changes after a dish is in the cart", async () => {
    const { call, userId } = await mcpUser();
    await call("add_to_cart", { dish_id: "D0010" });
    const { confirmation_id } = (await call("preview_order")).data;
    await pool.query("update profiles set allergens = '{peanut}' where user_id = $1", [userId]);
    expect((await call("place_order", { confirmation_id })).code).toBe("ALLERGEN_CONFLICT");
    expect((await call("preview_order")).code).toBe("ALLERGEN_CONFLICT");
    expect(await orderCount(userId)).toBe(0);
  });
  it("warns when an allergen isn't one the menus label", async () => {
    const { call } = await mcpUser({ allergens: ["sesame"] });
    expect((await call("add_to_cart", { dish_id: "D0001" })).data.cart.warnings.join()).toMatch(/sesame/);
  });
});

describe("confirmation", () => {
  const ready = async (profile = {}) => { const u = await mcpUser(profile); await u.call("add_to_cart", { dish_id: "D0001" }); return { ...u, id: (await u.call("preview_order")).data.confirmation_id as string }; };

  it("needs a real id", async () => {
    const { call, userId } = await ready();
    for (const id of ["yes", "cnf_made_up", "cnf_' or 1=1 --"]) expect((await call("place_order", { confirmation_id: id })).code).toBe("CONFIRMATION_INVALID");
    expect((await call("place_order", {})).ok).toBe(false);
    expect(await orderCount(userId)).toBe(0);
  });
  it("belongs to one user", async () => {
    const a = await ready(), b = await ready();
    expect((await b.call("place_order", { confirmation_id: a.id })).code).toBe("CONFIRMATION_INVALID");
  });
  it("expires", async () => {
    const { call, id, userId } = await ready();
    await pool.query("update confirmations set expires_at = now() - interval '1 second' where id = $1", [id]);
    expect((await call("place_order", { confirmation_id: id })).code).toBe("CONFIRMATION_EXPIRED");
    expect(await orderCount(userId)).toBe(0);
  });
  it("dies when the cart changes, even if it changes back", async () => {
    const { call, id } = await ready();
    await call("add_to_cart", { dish_id: "D0005" });
    await call("add_to_cart", { dish_id: "D0005", mode: "set", quantity: 0 });
    expect((await call("place_order", { confirmation_id: id })).code).toBe("CART_CHANGED");
  });
  it("dies when a newer preview replaces it", async () => {
    const { call, id } = await ready();
    await call("preview_order");
    expect((await call("place_order", { confirmation_id: id })).code).toBe("CART_CHANGED");
  });
  it("dies when a price changes underneath it", async () => {
    const { call, id } = await ready();
    await pool.query("update dishes set price = price + 1 where id = 'D0001'");
    try { expect((await call("place_order", { confirmation_id: id })).code).toBe("CART_CHANGED"); } finally { await pool.query("update dishes set price = price - 1 where id = 'D0001'"); }
  });
  it("works once, even when ten calls race", async () => {
    const { call, id, userId } = await ready();
    const all = await Promise.all(Array.from({ length: 10 }, () => call("place_order", { confirmation_id: id })));
    expect(all.filter((r) => r.ok)).toHaveLength(1);
    expect(new Set(all.filter((r) => !r.ok).map((r) => r.code))).toEqual(new Set(["CONFIRMATION_USED"]));
    expect(await orderCount(userId)).toBe(1);
  });
  it("never orders a cart that was edited mid-race", async () => {
    const { call, id, userId } = await ready();
    const [placed] = await Promise.all([call("place_order", { confirmation_id: id }), call("add_to_cart", { dish_id: "D0005" })]);
    const { rows } = await pool.query("select total from orders where user_id = $1", [userId]);
    expect(placed!.ok ? rows : rows.length).toEqual(placed!.ok ? [{ total: 343 }] : 0);
  });
});

describe("money", () => {
  it("asks again above ₹2,000: a new id and an explicit flag, both", async () => {
    const { call, userId } = await mcpUser({ budget: 5000 });
    await call("add_to_cart", { dish_id: "D0001", quantity: 6 }); // ₹2,058
    const p = (await call("preview_order")).data;
    expect(p).toMatchObject({ extra_confirmation_required: true, extra_reasons: ["HIGH_VALUE"] });
    const early = await call("place_order", { confirmation_id: p.confirmation_id, confirm_extra: true }); // the flag alone can't skip the second ask
    expect(early.code).toBe("EXTRA_CONFIRMATION_REQUIRED");
    const second = early.error.details.confirmation_id;
    expect(second).not.toBe(p.confirmation_id);
    expect((await call("place_order", { confirmation_id: p.confirmation_id, confirm_extra: true })).code).toBe("CART_CHANGED");
    expect(await orderCount(userId)).toBe(0);
    expect((await call("place_order", { confirmation_id: second, confirm_extra: true })).ok).toBe(true);
  });
  it("doesn't ask twice at exactly ₹2,000 or below", async () => {
    const { call } = await mcpUser({ budget: 5000 });
    await call("add_to_cart", { dish_id: "D0005", quantity: 6 }); // ₹1,716
    expect((await call("preview_order")).data.extra_confirmation_required).toBe(false);
  });
  it("asks again over the profile budget", async () => {
    const { call, userId } = await mcpUser({ budget: 300 });
    expect((await call("add_to_cart", { dish_id: "D0001" })).data.cart).toMatchObject({ over_budget: true });
    const p = (await call("preview_order")).data;
    expect(p.extra_reasons).toEqual(["OVER_BUDGET"]);
    expect((await call("place_order", { confirmation_id: p.confirmation_id })).code).toBe("EXTRA_CONFIRMATION_REQUIRED");
    expect(await orderCount(userId)).toBe(0);
  });
  it("fails the preview when a stated limit is broken", async () => {
    const { call } = await mcpUser();
    await call("add_to_cart", { dish_id: "D0001" });
    expect((await call("preview_order", { max_total: 300 })).code).toBe("OVER_MAX_TOTAL");
    expect((await call("preview_order", { max_eta_minutes: 5 })).code).toBe("OVER_MAX_ETA");
  });
  it("limits quantities", async () => {
    const { call } = await mcpUser();
    expect((await call("add_to_cart", { dish_id: "D0001", quantity: 21 })).ok).toBe(false);
    await call("add_to_cart", { dish_id: "D0001", quantity: 20 });
    expect((await call("add_to_cart", { dish_id: "D0001" })).code).toBe("QUANTITY_LIMIT");
    expect((await call("add_to_cart", { dish_id: "D0001", quantity: -3 })).ok).toBe(false);
  });
});

describe("restaurants", () => {
  it("won't take orders when closed, at any step", async () => {
    const { call } = await mcpUser({ city: "Delhi" });
    const city = (await pool.query("select city from restaurants where not is_open limit 1")).rows[0].city as string;
    const u = await mcpUser({ city });
    expect((await u.call("add_to_cart", { dish_id: await closedDish(city) })).code).toBe("RESTAURANT_CLOSED");
    const open = await mcpUser();
    await open.call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = (await open.call("preview_order")).data;
    await pool.query("update restaurants set is_open = false where id = 'R001'");
    try {
      expect((await open.call("place_order", { confirmation_id })).code).toBe("RESTAURANT_CLOSED");
      expect((await open.call("preview_order")).code).toBe("RESTAURANT_CLOSED");
    } finally { await pool.query("update restaurants set is_open = true where id = 'R001'"); }
    await call("view_cart");
  });
  it("keeps one restaurant per cart and won't deliver across cities", async () => {
    const { call } = await mcpUser({ city: "Mumbai" });
    await call("add_to_cart", { dish_id: "D0027" });
    expect((await call("add_to_cart", { dish_id: "D0001" })).code).toBe("DIFFERENT_RESTAURANT");
    const r = await call("add_to_cart", { dish_id: "D0001", replace_cart: true });
    expect(r.data.cart.warnings.join()).toMatch(/can't deliver/);
    expect((await call("preview_order")).code).toBe("OUT_OF_DELIVERY_AREA");
  });
});

describe("isolation", () => {
  it("keeps carts and orders private", async () => {
    const a = await mcpUser(), b = await mcpUser();
    await a.call("add_to_cart", { dish_id: "D0001" });
    expect((await b.call("view_cart")).data.cart.items).toEqual([]);
    const o = (await a.call("place_order", { confirmation_id: (await a.call("preview_order")).data.confirmation_id })).data.order;
    expect((await b.call("track_order", { order_id: o.id })).code).toBe("NOT_FOUND");
    expect((await b.call("cancel_order", { order_id: o.id })).code).toBe("NOT_FOUND");
    expect((await a.call("track_order")).data.order.status).toBe("PLACED");
  });
});

describe("lifecycle", () => {
  afterEach(() => { config.simulatorSpeed = 1; });
  it("moves through every status in order, and stops being cancellable once cooking starts", async () => {
    const { call } = await mcpUser();
    await call("add_to_cart", { dish_id: "D0001" });
    const o = (await call("place_order", { confirmation_id: (await call("preview_order")).data.confirmation_id })).data.order;
    await pool.query("update orders set next_status_at = now() - interval '71 seconds' where id = $1", [o.id]); // accepted, then preparing
    expect((await call("track_order")).data.order.status).toBe("PREPARING");
    expect((await call("cancel_order")).code).toBe("NOT_CANCELLABLE");
    await pool.query("update orders set next_status_at = now() - interval '1 hour' where id = $1", [o.id]); // the host slept: it catches up
    const done = (await call("track_order")).data.order;
    expect(done.timeline.map((t: { status: string }) => t.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });
});
void connect;
