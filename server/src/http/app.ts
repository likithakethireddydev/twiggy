import { createHmac, randomUUID } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { addToCart, clearCart, loadCart, MAX_QUANTITY } from "../commerce/cart.js";
import { getMenu, searchRestaurants } from "../commerce/catalog.js";
import { CITIES } from "../commerce/geo.js";
import { addAsGuest, closeGroupLink, createGroupLink, viewGroup } from "../commerce/group.js";
import { DIETS, KNOWN_ALLERGENS } from "../commerce/guardrails.js";
import { cancelOrder, getOrder, listOrders, placeOrder, previewOrder, reorder } from "../commerce/orders.js";
import { getProfile, saveProfile } from "../commerce/profile.js";
import { getShowcase, getSuggestions } from "../commerce/suggestions.js";
import { config } from "../config.js";
import { pool, rows, transaction } from "../db/pool.js";
import { asRefusal, TwiggyError } from "../errors.js";
import { audit, log, reason } from "../log.js";
import { chat } from "../genie/agent.js";
import { emailReady } from "../email.js";
import { getModel, modelName, modelResting } from "../genie/model.js";
import { handleMcp } from "../mcp/route.js";
import { deleteAccount, ownPassword, resetPassword, sendResetLink } from "./account.js";
import { createEvalUser, createMcpToken, createSession, endSession, logIn, SESSION_SECONDS, signUp, verifyToken } from "./auth.js";
import { address, Counter, DAY, rateLimit, tooMany } from "./rate-limit.js";

type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (handler: Handler) => async (req: Request, res: Response, next: NextFunction) => {
  try { const body = await handler(req, res); if (body !== undefined && !res.headersSent) res.json(body); } catch (error) { next(error); }
};
const COOKIE = "twiggy_session";
const cookie = (req: Request, name: string) => req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const user = (req: Request) => verifyToken(cookie(req, COOKIE), "twiggy-web");
const me = async (req: Request) => getProfile(pool, await user(req));
/** Tells repeat callers apart in the logs without storing anyone's address. */
const who = (req: Request) => createHmac("sha256", config.jwtSecret).update(address(req)).digest("hex").slice(0, 10);
const param = (req: Request, name: string) => String(req.params[name]);

const allergens = z.array(z.string().trim().min(1).max(40)).max(20);
const budget = z.number().int().positive().max(100_000).nullable();
const Credentials = z.object({ email: z.email().max(200), password: z.string().min(8, "Use at least 8 characters").max(200) });
const ProfileBody = z.object({
  diet: z.enum(DIETS).optional(), allergens: allergens.optional(), city: z.string().max(40).optional(), address_line: z.string().trim().min(3).max(200).optional(),
  lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), budget: budget.optional(),
});
const EvalBody = z.object({
  diet: z.preprocess((v) => (typeof v === "string" ? ({ "non-veg": "nonveg", non_veg: "nonveg", vegetarian: "veg" } as Record<string, string>)[v.toLowerCase()] ?? v.toLowerCase() : v), z.enum(DIETS)).default("nonveg"),
  allergens: allergens.default([]), city: z.string().max(40).default("Bengaluru"), budget: budget.optional(),
});
const flag = z.enum(["true", "false"]).transform((v) => v === "true").optional();
const number = z.coerce.number().optional();
const SearchQuery = z.object({
  query: z.string().max(120).optional(), cuisine: z.string().max(40).optional(), veg_only: flag, diet: z.enum(DIETS).optional(),
  avoid_allergens: z.string().max(200).transform((s) => s.split(",").filter(Boolean)).optional(), max_price: number, min_rating: number, max_eta_minutes: number,
  min_spice: number, max_spice: number, include_closed: flag, sort: z.enum(["relevance", "rating", "price", "eta"]).optional(), limit: z.coerce.number().int().min(1).max(50).optional(),
});
const CartBody = z.object({ dish_id: z.string().max(20), quantity: z.number().int().min(0).max(MAX_QUANTITY).optional(), mode: z.enum(["add", "set"]).optional(), replace_cart: z.boolean().optional(), replace_dish_id: z.string().max(20).optional() });

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use((_req, res, next) => { res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Cache-Control": "no-store", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'", ...(config.production && { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }) }); next(); });
  // One line per request. A group link's address is a secret, so it's cut, and query strings are left out.
  app.use((req, res, next) => {
    const started = performance.now(), id = randomUUID().slice(0, 8), path = req.path.replace(/^(\/api\/group\/).+?(\/|$)/i, "$1…$2");
    res.locals.id = id; res.set("X-Request-Id", id);
    res.on("close", () => {
      if (path === "/api/health" && res.statusCode < 400) return;
      const call = path === "/mcp" ? (req.body as { method?: unknown; params?: { name?: unknown } } | undefined) : undefined;
      log("info", "request", { id, method: req.method, path, status: res.statusCode, ms: Math.round(performance.now() - started), ...(typeof call?.method === "string" && { rpc: call.method.slice(0, 40) }), ...(typeof call?.params?.name === "string" && { tool: call.params.name.slice(0, 40) }) });
    });
    next();
  });
  app.use(express.json({ limit: "200kb" }));

  app.get("/api/health", route(async (_req, res) => {
    const about = { genie: getModel() ? modelName() : "rules", answering: getModel() && !modelResting() ? "model" : "rules", commit: config.commit, uptime_s: Math.round(process.uptime()) };
    try { await pool.query("select 1"); } catch (error) { log("error", "database_down", reason(error)); res.status(503); return { ok: false, database: "down", ...about }; }
    return { ok: true, database: "up", ...about };
  }));

  /* ---------- MCP ---------- */
  app.all("/mcp", route(async (req, res) => { await handleMcp(req, res); }));

  app.use("/api", rateLimit(1200)); // a ceiling for everything; the routes that cost more have their own
  // Browsers send Origin on every state-changing request. With SameSite=Lax cookies, this closes off CSRF.
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(req.method) && cookie(req, COOKIE) && !config.webOrigins.includes(origin)) { audit("csrf_refused", { id: res.locals.id, who: who(req) }, "warn"); return next(new TwiggyError("FORBIDDEN", "Requests from this site aren't allowed")); }
    next();
  });

  /* ---------- accounts ---------- */
  app.post("/api/eval/token", rateLimit(600), rateLimit(10_000, DAY), route(async (req, res) => {
    if (!config.evalTokenEnabled) throw new TwiggyError("NOT_FOUND", "Eval tokens are turned off here");
    const { token } = await createEvalUser(EvalBody.parse(req.body ?? {}));
    res.status(201).json({ token });
  }));
  const startSession = async (res: Response, userId: string, version?: number) => {
    res.cookie(COOKIE, await createSession(userId, version), { httpOnly: true, sameSite: "lax", secure: config.production, maxAge: SESSION_SECONDS * 1000, path: "/" });
    return getProfile(pool, userId);
  };
  app.post("/api/auth/signup", rateLimit(20), rateLimit(500, DAY), route(async (req, res) => {
    const id = await signUp(Credentials.extend({ name: z.string().trim().min(1).max(80) }).parse(req.body));
    audit("signed_up", { user: id, who: who(req) });
    return startSession(res, id);
  }));
  // Wrong passwords are counted for the account as well as the address, so many addresses can't share one guessing run.
  const wrongHere = new Counter(10, 15 * 60_000), wrongAnywhere = new Counter(100, 15 * 60_000);
  app.post("/api/auth/login", rateLimit(20), route(async (req, res) => { const b = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body); 
    const account = b.email.toLowerCase(), here = `${account}|${address(req)}`;
    if (wrongHere.full(here) || wrongAnywhere.full(account)) { audit("login_blocked", { who: who(req) }, "warn"); throw tooMany(res, wrongHere.full(here) ? wrongHere.retryAfter(here) : wrongAnywhere.retryAfter(account), "Too many wrong passwords. Wait 15 minutes and try again."); }
    try {
      const { id, version } = await logIn(b.email, b.password);
      wrongHere.clear(here); audit("logged_in", { user: id, who: who(req) });
      return await startSession(res, id, version);
    } catch (error) {
      if (error instanceof TwiggyError && error.code === "UNAUTHENTICATED") { wrongHere.take(here); wrongAnywhere.take(account); audit("login_failed", { who: who(req) }, "warn"); }
      throw error;
    }
  }));
  app.post("/api/auth/logout", route(async (req, res) => { await endSession(cookie(req, COOKIE)); res.clearCookie(COOKIE, { path: "/" }); return { ok: true }; }));
  // The same answer whether or not the account exists, sent before we look. The caps protect inboxes, and the email service's free daily allowance.
  const asked = new Counter(3, 60 * 60_000), sentToday = new Counter(200, DAY);
  app.post("/api/auth/forgot", rateLimit(5), rateLimit(30, DAY), route(async (req, res) => {
    const { email } = z.object({ email: Credentials.shape.email }).parse(req.body);
    if (!emailReady()) throw new TwiggyError("UNAVAILABLE", "Twiggy can't send email yet, so passwords can't be reset here.");
    audit("reset_requested", { who: who(req) });
    res.status(202).json({ ok: true });
    if (!asked.take(email.toLowerCase())) return audit("reset_withheld", { who: who(req) }, "warn");
    if (!sentToday.take("all")) return log("error", "reset_daily_limit");
    await sendResetLink(email);
  }));
  app.post("/api/auth/reset", rateLimit(10), route(async (req, res) => {
    const { token, password } = z.object({ token: z.string().max(100), password: Credentials.shape.password }).parse(req.body);
    const { email } = await resetPassword(token, password);
    wrongHere.clear(`${email}|${address(req)}`); wrongAnywhere.clear(email); // the owner is back, with a password nobody has been guessing at
    res.clearCookie(COOKIE, { path: "/" });
    return { ok: true };
  }));
  // Whose account goes is decided by the session alone. The password proves it isn't someone at an unlocked computer, and the word that it isn't a slip.
  app.post("/api/me/delete", rateLimit(10), route(async (req, res) => {
    const id = await user(req), { password } = z.object({ password: z.string().min(1, "Enter your password").max(200), confirm: z.literal("DELETE", "Type DELETE to confirm") }).parse(req.body);
    const account = (await getProfile(pool, id)).email, here = `${account}|${address(req)}`;
    if (wrongHere.full(here) || wrongAnywhere.full(account)) throw tooMany(res, Math.max(wrongHere.retryAfter(here), wrongAnywhere.retryAfter(account)), "Too many wrong passwords. Wait 15 minutes and try again.");
    if (!await ownPassword(id, password)) { wrongHere.take(here); wrongAnywhere.take(account); audit("delete_refused", { user: id, who: who(req) }, "warn"); throw new TwiggyError("FORBIDDEN", "That isn't your password, so nothing was deleted."); }
    const result = await deleteAccount(id);
    res.clearCookie(COOKIE, { path: "/" });
    return { ok: true, ...result };
  }));
  app.get("/api/me", route(me));
  app.put("/api/me", route(async (req) => { const id = await user(req); const body = ProfileBody.parse(req.body); return transaction((db) => saveProfile(db, id, body)); }));
  app.get("/api/options", route(async () => ({ cities: Object.entries(CITIES).map(([name, c]) => ({ name, ...c })), allergens: KNOWN_ALLERGENS, diets: DIETS })));

  app.get("/api/mcp-tokens", route(async (req) => rows(pool, "select id, label, expires_at, created_at from mcp_tokens where user_id = $1 and revoked_at is null and expires_at > now() and (label <> 'genie' or expires_at > created_at + interval '1 hour') order by created_at desc", [await user(req)])));
  app.post("/api/mcp-tokens", rateLimit(20), route(async (req) => {
    const id = await user(req), { label } = z.object({ label: z.string().trim().min(1).max(40).refine((l) => l.toLowerCase() !== "genie", "Genie uses that name itself. Pick another") }).parse(req.body);
    const [active] = await rows<{ n: number }>(pool, "select count(*) n from mcp_tokens where user_id = $1 and revoked_at is null and expires_at > now() and label <> 'genie'", [id]);
    if (active!.n >= 20) throw new TwiggyError("CONFLICT", "You already have 20 tokens. Remove one you don't use first.");
    const made = await createMcpToken(pool, id, label, 30 * 24 * 3600);
    audit("mcp_token_created", { user: id, token: made.id });
    return made;
  }));
  app.delete("/api/mcp-tokens/:id", route(async (req) => { const id = await user(req), token = z.uuid().parse(req.params.id); if ((await pool.query("update mcp_tokens set revoked_at = now() where id = $1 and user_id = $2", [token, id])).rowCount) audit("mcp_token_revoked", { user: id, token }); return { ok: true }; }));

  /* ---------- catalogue ---------- */
  app.get("/api/showcase", rateLimit(120), route(getShowcase));
  app.get("/api/restaurants", route(async (req) => searchRestaurants(pool, await me(req), SearchQuery.parse(req.query))));
  app.get("/api/restaurants/:id", route(async (req) => getMenu(pool, await me(req), { restaurant_id: param(req, "id") })));
  app.get("/api/suggestions", route(async (req) => getSuggestions(await me(req))));

  /* ---------- cart and orders ---------- */
  app.get("/api/cart", route(async (req) => (await loadCart(pool, await me(req))).view));
  app.post("/api/cart", route(async (req) => { const profile = await me(req); const body = CartBody.parse(req.body); return transaction((db) => addToCart(db, profile, body)); }));
  app.delete("/api/cart", route(async (req) => { const profile = await me(req); await transaction((db) => clearCart(db, profile.user_id)); return (await loadCart(pool, profile)).view; }));
  app.post("/api/orders/preview", route(async (req) => { const profile = await me(req); return transaction((db) => previewOrder(db, profile)); }));
  app.post("/api/orders", route(async (req, res) => { res.status(201); return placeOrder(await me(req), z.object({ confirmation_id: z.string().max(80), confirm_extra: z.boolean().optional() }).parse(req.body)); }));
  app.get("/api/orders", route(async (req) => listOrders(pool, await user(req))));
  app.get("/api/orders/:id", route(async (req) => getOrder(pool, await user(req), param(req, "id"))));
  app.post("/api/orders/:id/cancel", route(async (req) => cancelOrder(await user(req), param(req, "id"))));
  app.post("/api/orders/:id/reorder", route(async (req) => reorder(await me(req), param(req, "id"))));
  // The stream reads the database, not this process's memory, so it works whichever instance runs the simulator.
  const streams = new Map<string, number>();
  app.get("/api/orders/:id/stream", route(async (req, res) => {
    const userId = await user(req);
    const open = streams.get(userId) ?? 0;
    if (open >= 12) throw tooMany(res, 5, "Too many live trackers are open. Close a tab and try again."); // each one asks the database every second
    streams.set(userId, open + 1);
    res.once("close", () => { const left = streams.get(userId)! - 1; if (left) streams.set(userId, left); else streams.delete(userId); });
    let order = await getOrder(pool, userId, param(req, "id"));
    const write = openStream(req, res);
    write(order);
    let last: string = order.status, beats = 0;
    while (!res.writableEnded && !req.destroyed && order.status !== "DELIVERED" && order.status !== "CANCELLED") {
      await new Promise((r) => setTimeout(r, 1000));
      if (res.closed) return;
      if (++beats % 15 === 0) await user(req); // a session that was ended stops here too
      order = await getOrder(pool, userId, order.id);
      if (order.status !== last) { last = order.status; write(order); } else res.write(": still here\n\n");
    }
    res.end();
  }));

  /* ---------- group orders ---------- */
  app.post("/api/group", rateLimit(30), route(async (req) => createGroupLink(await user(req))));
  app.delete("/api/group", route(async (req) => { await closeGroupLink(await user(req)); return { ok: true }; }));
  app.get("/api/group/:token", rateLimit(240), route(async (req) => viewGroup(param(req, "token"), String(req.query.avoid ?? "").split(",").filter(Boolean).slice(0, 20))));
  app.post("/api/group/:token/items", rateLimit(60), route(async (req) => {
    const body = z.object({ name: z.string().trim().min(1).max(30).regex(/^[\p{L}\p{M}\p{N} .'-]+$/u, "Use letters and numbers in your name"), dish_id: z.string().max(10), quantity: z.number().int().min(1).max(10).default(1), avoid_allergens: allergens.optional() }).parse(req.body);
    await addAsGuest(param(req, "token"), body);
    return { ok: true };
  }));

  /* ---------- Genie ---------- */
  app.get("/api/genie/conversations", route(async (req) => rows(pool, "select id, title, updated_at from conversations where user_id = $1 order by updated_at desc limit 30", [await user(req)])));
  app.get("/api/genie/conversations/:id", route(async (req) => rows(pool,
    "select m.role, m.content, m.parts, m.created_at from messages m join conversations c on c.id = m.conversation_id where c.id = $1 and c.user_id = $2 order by m.id", [z.uuid().parse(req.params.id), await user(req)])));
  app.delete("/api/genie/conversations/:id", route(async (req) => { await pool.query("delete from conversations where id = $1 and user_id = $2", [z.uuid().parse(req.params.id), await user(req)]); return { ok: true }; }));
  const chats = new Counter(40), chatsToday = new Counter(1000, DAY);
  app.post("/api/genie/chat", route(async (req, res) => {
    const userId = await user(req);
    if (!chats.take(userId)) throw tooMany(res, chats.retryAfter(userId));
    if (!chatsToday.take(userId)) throw tooMany(res, chatsToday.retryAfter(userId), "That's a lot of messages for one day. You can still order from the menus.");
    const body = z.object({ conversation_id: z.uuid().optional(), message: z.string().trim().min(1).max(1000), dish_id: z.string().max(10).optional() }).parse(req.body);
    let write: ReturnType<typeof openStream> | undefined;
    try { await chat(userId, body, (event) => { (write ??= openStream(req, res))(event); }); } catch (error) {
      if (!write) throw error;
      if (!(error instanceof TwiggyError)) log("error", "genie_failed", { id: res.locals.id, ...reason(error) });
      write({ type: "error", message: error instanceof TwiggyError ? error.message : "Something went wrong, and nothing was ordered. Try again." });
    }
    res.end();
  }));

  app.use((_req, _res, next) => next(new TwiggyError("NOT_FOUND", "There's nothing at this address")));
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return void res.end();
    if (error instanceof TwiggyError && error.code === "RATE_LIMITED") audit("rate_limited", { id: res.locals.id, who: who(req) }, "warn");
    if (req.path === "/mcp") { // an MCP client reads JSON-RPC errors, not ours
      const refusal = asRefusal(error), status = refusal?.status ?? (error as { status?: number }).status ?? 500;
      if (status >= 500) log("error", "mcp_failed", { id: res.locals.id, ...reason(error) });
      const [code, message] = refusal ? [-32000, refusal.message] : status === 413 ? [-32600, "That request is too large"] : status < 500 ? [-32700, "That request isn't valid JSON"] : [-32603, "Something went wrong on Twiggy's side"];
      return void res.status(status).json({ jsonrpc: "2.0", error: { code, message }, id: null });
    }
    const refusal = asRefusal(error);
    if (refusal) return void res.status(refusal.status).json(refusal);
    if (error instanceof z.ZodError) return void res.status(400).json({ error: { code: "INVALID_INPUT", message: error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") } });
    const status = (error as { status?: number }).status;
    if (status && status < 500) return void res.status(status).json({ error: { code: "INVALID_INPUT", message: "That request couldn't be read" } });
    log("error", "http_failed", { id: res.locals.id, ...reason(error) });
    res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong on Twiggy's side" } });
  });
  return app;
}

function openStream(_req: Request, res: Response) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  return (data: unknown) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(data)}\n\n`); };
}
