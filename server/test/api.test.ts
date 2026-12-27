import { config } from "../src/config.js";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { forgetWeather, mealFor } from "../src/commerce/suggestions.js";
import { pool } from "../src/db/pool.js";
import { createSession } from "../src/http/auth.js";
import { base, evalUser, useServer } from "./helpers.js";

useServer();
async function account(profile: object = {}) {
  const email = `${randomUUID()}@example.com`;
  const signup = await fetch(`${base}/api/auth/signup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct horse", name: "Asha Rao" }) });
  const cookie = signup.headers.get("set-cookie")!;
  const req = async (method: string, path: string, body?: object, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}${path}`, { method, headers: { ...(body && { "content-type": "application/json" }), cookie: cookie.split(";")[0]!, ...headers }, ...(body && { body: JSON.stringify(body) }) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (await res.json()) as any };
  };
  await req("PUT", "/api/me", profile);
  return { email, cookie, req };
}

describe("accounts", () => {
  it("signs up, logs in, and stores no plain password", async () => {
    const { email, cookie } = await account();
    expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/SameSite=Lax/);
    expect((await pool.query("select password_hash from users where email = $1", [email])).rows[0].password_hash).not.toContain("correct horse");
    const login = (password: string, e = email) => fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: e, password }) });
    expect((await login("correct horse")).status).toBe(200);
    const wrong = await login("nope"), nobody = await login("nope", "nobody@example.com");
    expect([wrong.status, nobody.status]).toEqual([401, 401]); expect(await wrong.text()).toBe(await nobody.text());
  });
  it("needs a session everywhere", async () => {
    for (const p of ["/api/me", "/api/cart", "/api/orders", "/api/restaurants", "/api/genie/conversations", "/api/mcp-tokens"]) expect((await fetch(base + p)).status).toBe(401);
  });
  it("refuses changes from another site", async () => {
    const { req } = await account();
    expect((await req("POST", "/api/cart", { dish_id: "D0001" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await req("POST", "/api/cart", { dish_id: "D0001" }, { origin: "http://localhost:3000" })).status).toBe(200);
  });
  it("changing the profile cancels an open preview", async () => {
    const { req } = await account({ diet: "nonveg" });
    await req("POST", "/api/cart", { dish_id: "D0001" });
    const { body } = await req("POST", "/api/orders/preview", {});
    await req("PUT", "/api/me", { address_line: "12 Residency Road" });
    expect((await req("POST", "/api/orders", { confirmation_id: body.confirmation_id })).body.error.code).toBe("CART_CHANGED");
  });
});

describe("showcase", () => {
  it("shows open kitchens to visitors, without any restaurant-written text", async () => {
    const list = (await (await fetch(`${base}/api/showcase`)).json()) as { id: string; city: string }[];
    expect(new Set(list.map((r) => r.city)).size).toBe(6); expect(list.length).toBeLessThanOrEqual(12);
    const closed = (await pool.query("select id from restaurants where not is_open")).rows.map((r) => r.id);
    expect(list.some((r) => closed.includes(r.id))).toBe(false); expect(JSON.stringify(list)).not.toMatch(/description|ignore/i);
  });
});

describe("orders over REST", () => {
  it("reorders through the same checks", async () => {
    const { req } = await account({ diet: "nonveg" });
    await req("POST", "/api/cart", { dish_id: "D0010", quantity: 2 }); await req("POST", "/api/cart", { dish_id: "D0001" });
    const { body: p } = await req("POST", "/api/orders/preview", {});
    const { body: o } = await req("POST", "/api/orders", { confirmation_id: p.confirmation_id });
    await req("PUT", "/api/me", { allergens: ["peanut"] });
    const { body } = await req("POST", `/api/orders/${o.id}/reorder`);
    expect(body.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual(["D0001"]); expect(body.skipped.join()).toMatch(/peanut/);
  });
  it("hides other people's orders and chats", async () => {
    const a = await account(), b = await account();
    await a.req("POST", "/api/cart", { dish_id: "D0001" });
    const { body: p } = await a.req("POST", "/api/orders/preview", {});
    const { body: o } = await a.req("POST", "/api/orders", { confirmation_id: p.confirmation_id });
    expect((await b.req("GET", `/api/orders/${o.id}`)).status).toBe(404);
    expect((await b.req("GET", `/api/orders/${o.id}/stream`)).status).toBe(404);
    const c = await fetch(`${base}/api/genie/chat`, { method: "POST", headers: { "content-type": "application/json", cookie: a.cookie.split(";")[0]! }, body: JSON.stringify({ message: "hi" }) });
    const id = (await c.text()).match(/"conversation_id":"([^"]+)"/)![1]!;
    expect((await b.req("GET", `/api/genie/conversations/${id}`)).body).toEqual([]);
    expect((await b.req("POST", "/api/genie/chat", { conversation_id: id, message: "yes" })).status).toBe(404);
  });
});

describe("running it", () => {
  it("reports health, and says so when the database is down", async () => {
    const up = await fetch(`${base}/api/health`); expect(await up.json()).toMatchObject({ ok: true, database: "up", answering: "rules" }); expect(up.headers.get("x-request-id")).toMatch(/^[0-9a-f]{8}$/);
    const query = vi.spyOn(pool, "query").mockRejectedValueOnce(new Error("connect ECONNREFUSED") as never), quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const down = await fetch(`${base}/api/health`); expect(down.status).toBe(503); expect(await down.json()).toMatchObject({ ok: false, database: "down" });
    query.mockRestore(); quiet.mockRestore();
  });
  it("recovers when every database connection is cut", async () => {
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {}), noisy = vi.spyOn(console, "error").mockImplementation(() => {});
    await pool.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()");
    await new Promise((r) => setTimeout(r, 200));
    expect((await fetch(`${base}/api/health`)).status).toBe(200); expect((await evalUser()).token).toBeTruthy();
    quiet.mockRestore(); noisy.mockRestore();
  });
});

describe("reorder suggestions", () => {
  it("remembers favourites, and drops one the profile no longer allows", async () => {
    const u = await evalUser({ diet: "nonveg" }), cookie = `twiggy_session=${await createSession(u.userId)}`;
    const call = async (path: string, method = "GET", body?: unknown) => (await fetch(`${base}${path}`, { method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    await call("/api/cart", "POST", { dish_id: "D0001", quantity: 1 });
    await call("/api/orders", "POST", { confirmation_id: (await call("/api/orders/preview", "POST", {})).confirmation_id });
    expect((await call("/api/suggestions")).usuals).toMatchObject([{ dish_id: "D0001", times: 1 }]);
    await call("/api/me", "PUT", { diet: "jain" });
    expect((await call("/api/suggestions")).usuals).toEqual([]);
  });
});

describe("time and weather suggestions", () => {
  it("follows the clock in India", () => expect([8, 13, 17, 20, 1].map((h) => mealFor(h * 60).meal)).toEqual(["breakfast", "lunch", "an evening snack", "dinner", "a late-night bite"]));
  // Stand-in weather replies. Everything else is real.
  it.each([
    ["rain", "Mumbai", { temperature_2m: 26.2, precipitation: 1.4 }, /^It's raining in Mumbai/, (spice: number) => spice >= 3],
    ["heat", "Chennai", { temperature_2m: 36.4, precipitation: 0 }, /^It's 36°C in Chennai/, (spice: number) => spice <= 1],
    ["the airport, when the first source is full", "Hyderabad", null, /^It's raining in Hyderabad/, (spice: number) => spice >= 3, { temp: 24, wxString: "-TSRA BR", obsTime: Date.now() / 1000 }],
    ["rain near the airport isn't rain here", "Bengaluru", null, /^Good for /, () => true, { temp: 24, wxString: "VCSH HZ", obsTime: Date.now() / 1000 }],
    ["MET Norway for Pune, which has no airport reports", "Pune", null, /^It's raining in Pune/, (spice: number) => spice >= 3, undefined, { properties: { timeseries: [{ data: { instant: { details: { air_temperature: 24.4 } }, next_1_hours: { details: { precipitation_amount: 1.2 } } } }] } }],
    ["no weather service", "Delhi", null, /^Good for /, () => true],
    ["no contact given, so MET Norway isn't asked", "Pune", null, /^Good for /, () => true],
  ] as [string, string, object | null, RegExp, (spice: number) => boolean, object?, object?][])("%s", async (_, city, current, reason, spiceFits, airport, norway) => {
    config.weatherContact = norway && "https://example.com"; let asked = false;
    forgetWeather(); const real = globalThis.fetch, quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).startsWith("https://api.met.no/")) { asked = true; expect(new Headers(init?.headers).get("user-agent")).toBe("Twiggy/1.0 https://example.com"); return Response.json(norway); }
      if (String(url).startsWith("https://aviationweather.gov/")) return airport ? Response.json([airport]) : new Response("", { status: 503 });
      if (!String(url).startsWith("https://api.open-meteo.com/")) return real(url, init);
      if (!current) return Response.json({ reason: "Daily API request limit exceeded" }, { status: 429 });
      return Response.json({ current });
    });
    try {
      const u = await evalUser({ diet: "veg", allergens: ["peanut"], city });
      const s = (await (await fetch(`${base}/api/suggestions`, { headers: { cookie: `twiggy_session=${await createSession(u.userId)}` } })).json()) as { reason: string; picks: { dish: { spice_level: number; veg_type: string; allergens: string[] } }[] };
      expect(asked).toBe(Boolean(norway)); expect(s.reason).toMatch(reason); expect(s.picks.length).toBeGreaterThan(0);
      for (const { dish } of s.picks) { expect(spiceFits(dish.spice_level)).toBe(true); expect(dish.veg_type).toBe("veg"); expect(dish.allergens).not.toContain("peanut"); }
    } finally { vi.unstubAllGlobals(); quiet.mockRestore(); forgetWeather(); config.weatherContact = undefined; }
  });
});

describe("group orders", () => {
  it("lets a guest add safely, credits them, and cancels the open preview", async () => {
    const { req } = await account({ diet: "veg", allergens: ["peanut"] });
    await req("POST", "/api/cart", { dish_id: "D0001" });
    const { body: p } = await req("POST", "/api/orders/preview", {});
    const { body: g } = await req("POST", "/api/group", {});
    const guest = (body: object) => fetch(`${base}/api/group/${g.token}/items`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await guest({ name: "Ravi", dish_id: "D0005", quantity: 2 })).status).toBe(200);
    expect((await guest({ name: "Ravi", dish_id: "D0010" })).status).toBe(422); // peanut: the host's rule
    expect((await guest({ name: "Ravi", dish_id: "D0002" })).status).toBe(422); // chicken: the host is vegetarian
    expect((await guest({ name: "Ravi", dish_id: "D0003", avoid_allergens: ["gluten"] })).status).toBe(422); // the guest's own allergy
    expect((await req("GET", "/api/cart")).body.items[1].contributors).toEqual({ Ravi: 2 });
    expect((await req("POST", "/api/orders", { confirmation_id: p.confirmation_id })).body.error.code).toBe("CART_CHANGED");
    const view = JSON.stringify(await (await fetch(`${base}/api/group/${g.token}`)).json());
    expect(view).not.toMatch(/@example|MG Road|allergens":\["peanut/);
    await req("DELETE", "/api/group");
    expect((await guest({ name: "Ravi", dish_id: "D0005" })).status).toBe(404);
  });
});
