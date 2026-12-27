import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Cart } from "../commerce/cart.js";
import type { DishView, RestaurantView, SearchResult } from "../commerce/catalog.js";
import type { OrderView, Preview } from "../commerce/orders.js";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { createMcpToken } from "../http/auth.js";
import type { Constraints } from "./nlu.js";

export interface ShownDish { dish: DishView; restaurant: { id: string; name: string } }
export type Card =
  | { kind: "dishes"; title: string; dishes: ShownDish[] }
  | { kind: "preview"; preview: Preview; extra: boolean }
  | { kind: "order"; order: OrderView }
  | { kind: "choices"; choices: string[] };
export type GenieEvent =
  | { type: "text"; delta: string }
  /** The reply so far broke off, so it is taken back. `cards` too, when nothing it showed still counts. */
  | { type: "retract"; cards: boolean }
  | { type: "tool"; id: number; name: string; args: Record<string, unknown>; status: "running" | "done" | "error"; summary?: string; ms?: number }
  | { type: "card"; card: Card }
  | { type: "cart"; cart: Cart }
  | { type: "engine"; engine: "model" | "rules"; model?: string; note?: string }
  | { type: "done"; conversation_id: string; usage: Usage };
export interface Usage { model_calls: number; tool_calls: number; input_tokens: number; output_tokens: number; cost_usd: number | null; latency_ms: number }

export interface State {
  constraints: Constraints;
  /** The preview the user is looking at. Only a "yes" typed after it was shown can use it. */
  pending: { confirmation_id: string; stage: "standard" | "extra"; total: number } | null;
  /** Something other than an order that a "yes" would mean. It can never place an order. */
  offer: { kind: "add"; dish_id: string; name: string; quantity: number; replace_cart: boolean } | { kind: "lift_limits" } | null;
  shown: ShownDish[];
  /** A question we asked about, so the answer can be joined to it. */
  asked: { text: string; quantity: number } | null;
  last_dish_id: string | null;
  /** The model asked "would you like that instead?" in its own words, so a yes goes back to the model and not to the cart. */
  suggested: boolean;
}
export const freshState = (): State => ({ constraints: { allergens: [] }, pending: null, offer: null, shown: [], asked: null, last_dish_id: null, suggested: false });

export interface ToolError { code: string; message: string; details?: Record<string, unknown> }
export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };
interface Results {
  search_restaurants: SearchResult; add_to_cart: { cart: Cart }; view_cart: { cart: Cart }; preview_order: Preview;
  get_menu: { restaurant: RestaurantView & { delivers_to_you: boolean }; dishes: (DishView & { safe_for_you: boolean; conflicts: string[] })[] };
  place_order: { order: OrderView }; track_order: { order: OrderView }; cancel_order: { order: OrderView };
}
export type ToolName = keyof Results;

/**
 * Genie's only door to commerce: a real MCP client talking Streamable HTTP to /mcp, exactly like Cursor would.
 * It adds the limits the user stated in this chat to every call, and records what changed.
 */
export class Toolbox {
  calls = 0;
  cart: Cart | null = null;
  cartChanged = false;
  previewed = false;
  /** An order cancelled in this turn. It can't be taken back, so a second try must not start over. */
  cancelled: OrderView | null = null;
  /** Tool calls the model has made in this turn, over every attempt. */
  modelCalls = 0;
  private constructor(private client: Client, private emit: (e: GenieEvent) => void, readonly state: State) {}

  static async open(userId: string, emit: (e: GenieEvent) => void, state: State) {
    await pool.query("delete from mcp_tokens where user_id = $1 and label = 'genie' and expires_at < now()", [userId]);
    const { token } = await createMcpToken(pool, userId, "genie", 600);
    const client = new Client({ name: "genie", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(config.mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }) as Parameters<typeof client.connect>[0]);
    return new Toolbox(client, emit, state);
  }
  close() { return this.client.close(); }
  async definitions() { return (await this.client.listTools()).tools; }

  private withLimits(name: ToolName, args: Record<string, unknown>): Record<string, unknown> {
    const c = this.state.constraints;
    const out = { ...args };
    if (["search_restaurants", "get_menu", "add_to_cart", "preview_order"].includes(name)) {
      const strict = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
      const asked = out.diet as keyof typeof strict | undefined;
      if (c.diet && (!asked || strict[c.diet] > strict[asked])) out.diet = c.diet;
      const avoid = [...new Set([...(Array.isArray(out.avoid_allergens) ? out.avoid_allergens as string[] : typeof out.avoid_allergens === "string" ? [out.avoid_allergens] : []), ...c.allergens])];
      if (avoid.length) out.avoid_allergens = avoid;
    }
    const cap = (key: string, limit?: number) => { if (limit !== undefined) out[key] = Math.min(Number(out[key] ?? Infinity), limit); };
    if (name === "search_restaurants") { cap("max_price", c.max_total); cap("max_eta_minutes", c.max_eta); }
    if (name === "preview_order") { cap("max_total", c.max_total); cap("max_eta_minutes", c.max_eta); }
    return out;
  }

  async call<N extends ToolName>(name: N, args: Record<string, unknown> = {}): Promise<ToolResult<Results[N]>> {
    const id = ++this.calls;
    const input = this.withLimits(name, args);
    const started = performance.now();
    this.emit({ type: "tool", id, name, args: input, status: "running" });
    const raw = await this.client.callTool({ name, arguments: input });
    const ms = Math.round(performance.now() - started);
    if (raw.isError) {
      const text = (raw.content as { text?: string }[])[0]?.text ?? "";
      let error: ToolError;
      try { error = JSON.parse(text).error; } catch { error = { code: "INVALID_INPUT", message: text }; }
      this.emit({ type: "tool", id, name, args: input, status: "error", summary: error.message, ms });
      return { ok: false, error };
    }
    const data = raw.structuredContent as unknown as Results[N];
    this.observe(name, data as Results[ToolName], input);
    this.emit({ type: "tool", id, name, args: input, status: "done", summary: summarise(name, data as Results[ToolName]), ms });
    return { ok: true, data };
  }

  private observe(name: ToolName, data: Results[ToolName], args: Record<string, unknown>) {
    if (name === "add_to_cart") {
      this.cart = (data as Results["add_to_cart"]).cart;
      this.cartChanged = true; this.previewed = false; this.state.pending = null;
      const dish = args.dish_id as string;
      this.state.last_dish_id = this.cart.items.some((i) => i.dish_id === dish) ? dish : this.cart.items.at(-1)?.dish_id ?? null;
      this.emit({ type: "cart", cart: this.cart });
    } else if (name === "view_cart") {
      this.cart = (data as Results["view_cart"]).cart; this.emit({ type: "cart", cart: this.cart });
    } else if (name === "preview_order") {
      const preview = data as Preview;
      this.cart = preview.cart; this.previewed = true;
      this.state.pending = { confirmation_id: preview.confirmation_id, stage: "standard", total: preview.total };
      this.emit({ type: "cart", cart: preview.cart });
      this.emit({ type: "card", card: { kind: "preview", preview, extra: false } });
    } else if (name === "place_order" || name === "track_order" || name === "cancel_order") {
      const { order } = data as Results["place_order"];
      if (name === "cancel_order") this.cancelled = order;
      if (name === "place_order") Object.assign(this.state, { pending: null, offer: null, shown: [], last_dish_id: null, constraints: { ...this.state.constraints, max_total: undefined, max_eta: undefined } });
      this.emit({ type: "card", card: { kind: "order", order } });
    }
  }
  /** Searches with the price and time limits off, only to explain a miss. The limits go straight back on. */
  async searchWithoutLimits(args: Record<string, unknown>): Promise<ShownDish[]> {
    const saved = this.state.constraints;
    this.state.constraints = { ...saved, max_total: undefined, max_eta: undefined };
    try { const r = await this.call("search_restaurants", args); return r.ok ? distinct(flatten(r.data)) : []; } finally { this.state.constraints = saved; }
  }
  show(title: string, dishes: ShownDish[]) {
    this.state.shown = dishes;
    this.emit({ type: "card", card: { kind: "dishes", title, dishes } });
  }
  choices(choices: string[]) { this.emit({ type: "card", card: { kind: "choices", choices } }); }
}

function summarise(name: ToolName, data: Results[ToolName]): string {
  switch (name) {
    case "search_restaurants": { const d = data as SearchResult; return `${d.total_restaurants} restaurant${d.total_restaurants === 1 ? "" : "s"} matched${d.withheld.dish_count ? `, ${d.withheld.dish_count} unsafe dishes held back` : ""}`; }
    case "get_menu": { const d = data as Results["get_menu"]; return `${d.dishes.length} dishes at ${d.restaurant.name}`; }
    case "add_to_cart": case "view_cart": { const { cart } = data as { cart: Cart }; return cart.items.length ? `${cart.item_count} item${cart.item_count === 1 ? "" : "s"}, ₹${cart.total}` : "Cart is empty"; }
    case "preview_order": return `₹${(data as Preview).total}, waiting for your yes`;
    default: { const { order } = data as { order: OrderView }; return `${order.id} is ${order.status.toLowerCase().replaceAll("_", " ")}`; }
  }
}
/** What each status means, in English and Hinglish. Both engines use it, so neither can call an order further along than it is. */
export const STATUS_TEXT = {
  PLACED: ["is placed. The restaurant hasn't accepted it yet.", "place ho gaya hai. Restaurant ne abhi accept nahi kiya."],
  ACCEPTED: ["is accepted. Cooking starts soon.", "accept ho gaya. Thodi der mein banna shuru hoga."],
  PREPARING: ["is being cooked now.", "ban raha hai."],
  OUT_FOR_DELIVERY: ["is on its way to you.", "raaste mein hai."],
  DELIVERED: ["has been delivered. Enjoy!", "deliver ho gaya. Enjoy!"],
  CANCELLED: ["was cancelled.", "cancel ho gaya tha."],
} as const;
/** A menu can list the same name several times. One of each is enough to choose from in a chat. */
export const distinct = (list: ShownDish[]) => list.filter((d, i) => list.findIndex((x) => x.dish.name === d.dish.name && x.restaurant.id === d.restaurant.id) === i);
export const flatten = (r: SearchResult): ShownDish[] => r.results.flatMap((x) => x.dishes.map((dish) => ({ dish, restaurant: { id: x.id, name: x.name } })));
