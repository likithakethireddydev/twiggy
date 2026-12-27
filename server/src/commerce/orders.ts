import { randomBytes, randomInt } from "node:crypto";
import { config } from "../config.js";
import { one, pool, rows, transaction, type Db } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { audit, log, reason } from "../log.js";
import { addToCart, loadCart, type Cart, type LoadedCart } from "./cart.js";
import { isOpen } from "./catalog.js";
import { tighten, type Diet, type DietaryNeeds } from "./guardrails.js";
import type { Profile } from "./profile.js";

export const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof STATUSES)[number] | "CANCELLED";
/** Seconds an order spends in each state at SIMULATOR_SPEED=1. */
const STAGE_SECONDS: Partial<Record<OrderStatus, number>> = { PLACED: 20, ACCEPTED: 70, PREPARING: 90, OUT_FOR_DELIVERY: 120 };
export const CANCELLABLE: OrderStatus[] = ["PLACED", "ACCEPTED"];

type ExtraReason = "HIGH_VALUE" | "OVER_BUDGET";
export interface Preview {
  confirmation_id: string; expires_at: string; cart: Cart; total: number; eta_minutes: number;
  deliver_to: { address: string; city: string };
  extra_confirmation_required: boolean; extra_reasons: ExtraReason[]; next_step: string;
}

/** Every rule that must hold for a cart to become an order. Runs at preview and again, under lock, at placement. */
function assertOrderable(cart: LoadedCart) {
  const { view, restaurant } = cart;
  if (!restaurant || !view.items.length) throw new TwiggyError("CART_EMPTY", "The cart is empty. Add a dish first.");
  if (!isOpen(restaurant)) throw new TwiggyError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders`, { restaurant_id: restaurant.id });
  if (!view.delivers_to_you) throw new TwiggyError("OUT_OF_DELIVERY_AREA", view.warnings.find((w) => w.includes("deliver"))!);
  const bad = view.items.filter((i) => i.conflicts.length);
  if (cart.conflictCode)
    throw new TwiggyError(cart.conflictCode, `This cart breaks your dietary rules: ${bad.flatMap((i) => i.conflicts).join("; ")}. Remove these first.`, { dish_ids: bad.map((i) => i.dish_id) });
}
function extraReasons(view: Cart): ExtraReason[] {
  const reasons: ExtraReason[] = [];
  if (view.total > config.extraConfirmationAbove) reasons.push("HIGH_VALUE");
  if (view.over_budget) reasons.push("OVER_BUDGET");
  return reasons;
}
const explain = (reasons: ExtraReason[], view: Cart) => reasons.map((r) =>
  r === "HIGH_VALUE" ? `the total of ₹${view.total} is above ₹${config.extraConfirmationAbove}` : `₹${view.total} is over the ₹${view.budget} budget`).join(" and ");

async function issue(db: Db, userId: string, cart: LoadedCart, stage: "standard" | "extra", reasons: ExtraReason[]) {
  // Only the newest confirmation works, so an old one can't be picked up later.
  await db.query("update confirmations set invalidated_at = now() where user_id = $1 and consumed_at is null and invalidated_at is null", [userId]);
  const id = `cnf_${randomBytes(18).toString("base64url")}`;
  const row = await one<{ expires_at: Date }>(db,
    `insert into confirmations (id, user_id, cart_version, cart_hash, total, stage, extra_reasons, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7, now() + make_interval(secs => $8)) returning expires_at`,
    [id, userId, cart.version, cart.hash, cart.view.total, stage, reasons, config.confirmationTtlSeconds]);
  return { id, expires_at: row!.expires_at.toISOString() };
}

export interface PreviewInput { max_total?: number; max_eta_minutes?: number; diet?: Diet; avoid_allergens?: string[] }
export async function previewOrder(db: Db, profile: Profile, input: PreviewInput = {}): Promise<Preview> {
  const needs: DietaryNeeds = tighten(profile, { diet: input.diet, allergens: input.avoid_allergens });
  const cart = await loadCart(db, profile, needs, true);
  assertOrderable(cart);
  const { view } = cart;
  if (input.max_total !== undefined && view.total > input.max_total)
    throw new TwiggyError("OVER_MAX_TOTAL", `The total is ₹${view.total}, over the ₹${input.max_total} limit you set`, { total: view.total, max_total: input.max_total });
  if (input.max_eta_minutes !== undefined && view.eta_minutes! > input.max_eta_minutes)
    throw new TwiggyError("OVER_MAX_ETA", `Delivery takes about ${view.eta_minutes} minutes, over the ${input.max_eta_minutes} you asked for`, { eta_minutes: view.eta_minutes });
  const reasons = extraReasons(view);
  const confirmation = await issue(db, profile.user_id, cart, "standard", reasons);
  return {
    confirmation_id: confirmation.id, expires_at: confirmation.expires_at, cart: view, total: view.total, eta_minutes: view.eta_minutes!,
    deliver_to: { address: profile.address_line, city: profile.city },
    extra_confirmation_required: reasons.length > 0, extra_reasons: reasons,
    next_step: reasons.length
      ? `Show this to the user and wait for a yes. Then place_order will ask once more, because ${explain(reasons, view)}.`
      : "Show this to the user and wait for an explicit yes before calling place_order.",
  };
}

export interface OrderView {
  id: string; status: OrderStatus; restaurant: { id: string; name: string };
  items: { dish_id: string; name: string; unit_price: number; quantity: number; contributors: Record<string, number> }[];
  total: number; deliver_to: { address: string; city: string }; eta_minutes: number; placed_at: string;
  can_cancel: boolean; timeline: { status: OrderStatus; at: string }[]; progress: number;
}

export async function placeOrder(profile: Profile, input: { confirmation_id: string; confirm_extra?: boolean }): Promise<OrderView> {
  // The refusal for a large order must commit (it issues the second id), so it is returned, not thrown.
  const outcome = await transaction(async (db): Promise<string | TwiggyError> => {
    // Same lock order as every cart change, so "edit" and "place" can't interleave.
    const cart = await loadCart(db, profile, profile, true);
    const c = await one<{
      cart_version: number; cart_hash: string; stage: string; expired: boolean; consumed_at: Date | null; invalidated_at: Date | null;
    }>(db, "select *, expires_at <= now() as expired from confirmations where id = $1 and user_id = $2 for update", [input.confirmation_id, profile.user_id]);
    // Someone else's id and a made-up id get the same answer.
    if (!c) throw new TwiggyError("CONFIRMATION_INVALID", "That confirmation id isn't valid. Call preview_order to get one.");
    if (c.consumed_at) {
      const order = await one<{ id: string }>(db, "select id from orders where confirmation_id = $1", [input.confirmation_id]);
      throw new TwiggyError("CONFIRMATION_USED", order ? `That confirmation was already used for order ${order.id}. No second order was placed.` : "That confirmation was already used.", order && { order_id: order.id });
    }
    if (c.expired) throw new TwiggyError("CONFIRMATION_EXPIRED", "That confirmation has expired. Preview the order again.");
    if (c.invalidated_at || c.cart_version !== cart.version || c.cart_hash !== cart.hash)
      throw new TwiggyError("CART_CHANGED", "The cart or profile changed after that preview. Preview the order again.");
    assertOrderable(cart);

    const reasons = extraReasons(cart.view);
    if (reasons.length && !(c.stage === "extra" && input.confirm_extra === true)) {
      const second = await issue(db, profile.user_id, cart, "extra", reasons);
      return new TwiggyError("EXTRA_CONFIRMATION_REQUIRED",
        `Not placed yet: ${explain(reasons, cart.view)}. Ask the user again. If they still say yes, call place_order with the new confirmation_id and confirm_extra set to true.`,
        { confirmation_id: second.id, expires_at: second.expires_at, reasons, total: cart.view.total });
    }

    const id = `TWG-${Array.from({ length: 8 }, () => "23456789ABCDEFGHJKMNPQRSTUVWXYZ"[randomInt(31)]).join("")}`;
    await db.query("update confirmations set consumed_at = now() where id = $1", [input.confirmation_id]);
    await db.query(
      `insert into orders (id, user_id, restaurant_id, confirmation_id, total, address_line, city, lat, lng, eta_minutes, next_status_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + make_interval(secs => $11))`,
      [id, profile.user_id, cart.restaurant!.id, input.confirmation_id, cart.view.total, profile.address_line, profile.city, profile.lat, profile.lng,
        cart.view.eta_minutes, STAGE_SECONDS.PLACED! / config.simulatorSpeed]);
    for (const i of cart.view.items)
      await db.query("insert into order_items values ($1,$2,$3,$4,$5,$6)", [id, i.dish_id, i.name, i.unit_price, i.quantity, JSON.stringify(i.contributors)]);
    await db.query("insert into order_events (order_id, status) values ($1, 'PLACED')", [id]);
    await db.query("delete from cart_items where user_id = $1", [profile.user_id]);
    await db.query("update carts set version = version + 1, restaurant_id = null, updated_at = now() where user_id = $1", [profile.user_id]);
    await db.query("update group_links set closed_at = now() where user_id = $1 and closed_at is null", [profile.user_id]);
    return id;
  }).catch((error) => { if (error instanceof TwiggyError) audit("order_refused", { user: profile.user_id, code: error.code }, "warn"); throw error; });
  if (outcome instanceof TwiggyError) { audit("order_needs_second_yes", { user: profile.user_id }); throw outcome; }
  audit("order_placed", { user: profile.user_id, order: outcome });
  return getOrder(pool, profile.user_id, outcome);
}

interface OrderRow {
  id: string; status: OrderStatus; restaurant_id: string; restaurant_name: string; total: number; address_line: string; city: string;
  eta_minutes: number; placed_at: Date; items: OrderView["items"]; timeline: OrderView["timeline"];
}
const ORDER_SQL = `
  select o.*, r.name as restaurant_name,
    (select json_agg(json_build_object('dish_id', i.dish_id, 'name', i.name, 'unit_price', i.unit_price, 'quantity', i.quantity, 'contributors', i.contributors) order by i.dish_id)
       from order_items i where i.order_id = o.id) as items,
    (select json_agg(json_build_object('status', e.status, 'at', e.at) order by e.id) from order_events e where e.order_id = o.id) as timeline
  from orders o join restaurants r on r.id = o.restaurant_id`;
const viewOrder = (o: OrderRow): OrderView => ({
  id: o.id, status: o.status, restaurant: { id: o.restaurant_id, name: o.restaurant_name }, items: o.items, total: o.total,
  deliver_to: { address: o.address_line, city: o.city }, eta_minutes: o.eta_minutes, placed_at: o.placed_at.toISOString(),
  can_cancel: CANCELLABLE.includes(o.status), timeline: o.timeline,
  progress: o.status === "CANCELLED" ? 0 : (STATUSES as readonly string[]).indexOf(o.status) / (STATUSES.length - 1),
});

/** `orderId` omitted means the newest order. Ownership is part of the query, so another user's id is simply not found. */
export async function getOrder(db: Db, userId: string, orderId?: string): Promise<OrderView> {
  await advanceDueOrders(db, userId);
  const row = await one<OrderRow>(db, `${ORDER_SQL} where o.user_id = $1 and ($2::text is null or o.id = $2) order by o.placed_at desc limit 1`, [userId, orderId ?? null]);
  if (!row) throw new TwiggyError("NOT_FOUND", orderId ? `You have no order ${orderId}` : "You haven't placed an order yet");
  return viewOrder(row);
}
export async function listOrders(db: Db, userId: string, limit = 30): Promise<OrderView[]> {
  await advanceDueOrders(db, userId);
  return (await rows<OrderRow>(db, `${ORDER_SQL} where o.user_id = $1 order by o.placed_at desc limit $2`, [userId, limit])).map(viewOrder);
}

export async function cancelOrder(userId: string, orderId?: string): Promise<OrderView> {
  const current = await getOrder(pool, userId, orderId);
  const done = await one(pool,
    `with moved as (update orders set status = 'CANCELLED', next_status_at = null where id = $1 and user_id = $2 and status = any($3) returning id)
     insert into order_events (order_id, status) select id, 'CANCELLED' from moved returning order_id`,
    [current.id, userId, CANCELLABLE]);
  if (!done) {
    const now = await getOrder(pool, userId, current.id);
    throw new TwiggyError("NOT_CANCELLABLE", now.status === "CANCELLED" ? `Order ${now.id} is already cancelled`
      : `Order ${now.id} is ${now.status.toLowerCase().replaceAll("_", " ")}, so it can't be cancelled any more`, { status: now.status });
  }
  audit("order_cancelled", { user: userId, order: current.id });
  return getOrder(pool, userId, current.id);
}

/**
 * The status simulator. Each order carries the time of its next step, so progress is a function of the clock:
 * it survives restarts, catches up after a host sleeps, and SKIP LOCKED lets several instances share the work.
 */
export async function advanceDueOrders(db: Db, userId?: string): Promise<number> {
  let moved = 0;
  for (;;) {
    const params: unknown[] = [STAGE_SECONDS.ACCEPTED! / config.simulatorSpeed, STAGE_SECONDS.PREPARING! / config.simulatorSpeed, STAGE_SECONDS.OUT_FOR_DELIVERY! / config.simulatorSpeed, userId ?? null];
    const result = await db.query(
      `with due as (
         select id, status, next_status_at from orders
         where next_status_at <= now() and ($4::uuid is null or user_id = $4) order by next_status_at limit 200 for update skip locked
       ), moved as (
         update orders o set
           status = case due.status when 'PLACED' then 'ACCEPTED' when 'ACCEPTED' then 'PREPARING' when 'PREPARING' then 'OUT_FOR_DELIVERY' else 'DELIVERED' end,
           next_status_at = case due.status
             when 'PLACED' then due.next_status_at + make_interval(secs => $1)
             when 'ACCEPTED' then due.next_status_at + make_interval(secs => $2)
             when 'PREPARING' then due.next_status_at + make_interval(secs => $3) else null end
         from due where o.id = due.id returning o.id, o.status, due.next_status_at as at
       ) insert into order_events (order_id, status, at) select id, status, at from moved`, params);
    if (!result.rowCount) return moved;
    moved += result.rowCount;
  }
}
export function startSimulator() {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await advanceDueOrders(pool); } catch (error) { log("error", "simulator_failed", reason(error)); } finally { busy = false; }
  }, 1000);
  timer.unref();
  return () => clearInterval(timer);
}

/** Puts a past order back in the cart. Every dish goes through the same checks as a new one. */
export async function reorder(profile: Profile, orderId: string) {
  const order = await getOrder(pool, profile.user_id, orderId);
  return transaction(async (db) => {
    const skipped: string[] = [];
    let cart: Cart | undefined;
    for (const item of order.items) {
      try {
        cart = await addToCart(db, profile, { dish_id: item.dish_id, quantity: item.quantity, replace_cart: !cart });
      } catch (error) {
        if (!(error instanceof TwiggyError) || error.code === "RESTAURANT_CLOSED") throw error;
        skipped.push(error.message);
      }
    }
    if (!cart) throw new TwiggyError("DIET_CONFLICT", `Nothing from that order fits your profile now. ${skipped.join(" ")}`);
    return { cart, skipped };
  });
}

export interface Usual { restaurant_id: string; restaurant_name: string; dish_id: string; dish_name: string; times: number }
export async function getUsuals(db: Db, userId: string, limit = 5): Promise<Usual[]> {
  return rows<Usual>(db,
    `select o.restaurant_id, r.name as restaurant_name, i.dish_id, i.name as dish_name, count(*) as times
     from orders o join order_items i on i.order_id = o.id join restaurants r on r.id = o.restaurant_id
     where o.user_id = $1 and o.status <> 'CANCELLED' group by 1,2,3,4 order by times desc, max(o.placed_at) desc limit $2`, [userId, limit]);
}
