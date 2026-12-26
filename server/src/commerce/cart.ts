import { createHash } from "node:crypto";
import { one, rows, type Db } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { getDish, getRestaurant, isOpen, viewRestaurant, type DishRow, type RestaurantRow } from "./catalog.js";
import { allergenLabel, findConflicts, tighten, unverifiableAllergens, type Conflict, type Diet, type DietaryNeeds } from "./guardrails.js";
import type { Profile } from "./profile.js";

export const MAX_QUANTITY = 20;

export interface CartItem {
  dish_id: string; name: string; veg_type: string; spice_level: number; allergens: string[]; unit_price: number;
  quantity: number; line_total: number; prep_minutes: number; contributors: Record<string, number>; conflicts: string[];
}
export interface Cart {
  restaurant: { id: string; name: string; cuisine: string; is_open: boolean } | null;
  items: CartItem[]; item_count: number;
  /** Menu prices already include taxes and delivery, so the sum of the lines is what the user pays. */
  total: number; eta_minutes: number | null; delivers_to_you: boolean;
  budget: number | null; over_budget: boolean; warnings: string[];
}
interface Line extends DishRow { quantity: number; contributors: Record<string, number> }
export interface LoadedCart { version: number; hash: string; restaurant: RestaurantRow | null; view: Cart; conflictCode: Conflict["code"] | null }

async function lockCart(db: Db, userId: string): Promise<{ version: number; restaurant_id: string | null }> {
  await db.query("insert into carts (user_id) values ($1) on conflict do nothing", [userId]);
  return (await one(db, "select version, restaurant_id from carts where user_id = $1 for update", [userId]))!;
}

export async function loadCart(db: Db, profile: Profile, needs: DietaryNeeds = profile, lock = false): Promise<LoadedCart> {
  const head = lock ? await lockCart(db, profile.user_id)
    : await one<{ version: number; restaurant_id: string | null }>(db, "select version, restaurant_id from carts where user_id = $1", [profile.user_id]) ?? { version: 0, restaurant_id: null };
  const lines = await rows<Line>(db,
    `select d.*, i.quantity, i.contributors from cart_items i join dishes d on d.id = i.dish_id where i.user_id = $1 order by i.added_at`, [profile.user_id]);
  const restaurant = head.restaurant_id && lines.length ? await getRestaurant(db, head.restaurant_id) : null;
  const travel = restaurant ? viewRestaurant(restaurant, profile).travel_minutes : 0;
  const items = lines.map((d): CartItem => ({
    dish_id: d.id, name: d.name, veg_type: d.veg_type, spice_level: d.spice_level, allergens: d.allergens, unit_price: d.price,
    quantity: d.quantity, line_total: d.price * d.quantity, prep_minutes: d.prep_minutes, contributors: d.contributors,
    conflicts: findConflicts(d, needs).map((c) => c.message),
  }));
  const total = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivers = !restaurant || restaurant.city === profile.city;
  const overBudget = profile.budget !== null && total > profile.budget;
  const warnings = items.flatMap((i) => i.conflicts);
  if (!delivers) warnings.push(`${restaurant!.name} is in ${restaurant!.city} and can't deliver to ${profile.city}`);
  if (restaurant && !isOpen(restaurant)) warnings.push(`${restaurant.name} is closed right now`);
  if (overBudget) warnings.push(`₹${total} is over the usual budget of ₹${profile.budget}`);
  const unknown = unverifiableAllergens(needs.allergens);
  if (unknown.length && items.length)
    warnings.push(`Menus don't label ${unknown.map(allergenLabel).join(", ")}, so Twiggy can't check for it. Ask the restaurant first.`);
  const hash = createHash("sha256").update(JSON.stringify([profile.user_id, head.restaurant_id, items.map((i) => [i.dish_id, i.quantity, i.unit_price]).sort()])).digest("hex");
  const codes = lines.flatMap((d) => findConflicts(d, needs).map((c) => c.code));
  return {
    version: head.version, hash, restaurant, conflictCode: codes.includes("ALLERGEN_CONFLICT") ? "ALLERGEN_CONFLICT" : codes[0] ?? null,
    view: {
      restaurant: restaurant && { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, is_open: isOpen(restaurant) },
      items, item_count: items.reduce((n, i) => n + i.quantity, 0), total,
      eta_minutes: restaurant ? travel + Math.max(...items.map((i) => i.prep_minutes)) : null, // one kitchen, so dishes cook side by side
      delivers_to_you: delivers, budget: profile.budget, over_budget: overBudget, warnings,
    },
  };
}

async function touch(db: Db, userId: string, restaurantId: string | null) {
  await db.query("update carts set version = version + 1, restaurant_id = $2, updated_at = now() where user_id = $1", [userId, restaurantId]);
  await db.query("update confirmations set invalidated_at = now() where user_id = $1 and consumed_at is null and invalidated_at is null", [userId]);
}

export interface AddInput {
  dish_id: string; quantity?: number; mode?: "add" | "set"; replace_dish_id?: string; replace_cart?: boolean;
  diet?: Diet; avoid_allergens?: string[]; contributor?: string;
}

/**
 * The only way a dish gets into a cart, for every client: MCP, web, Genie, reorder and group links.
 * Must run inside a transaction.
 */
export async function addToCart(db: Db, profile: Profile, input: AddInput): Promise<Cart> {
  const { version: _, restaurant_id: current } = await lockCart(db, profile.user_id);
  const needs = tighten(profile, { diet: input.diet, allergens: input.avoid_allergens });
  const mode = input.mode ?? "add";
  const quantity = input.quantity ?? 1;
  const dish = await getDish(db, input.dish_id);
  const existing = await one<{ quantity: number; contributors: Record<string, number> }>(db,
    "select quantity, contributors from cart_items where user_id = $1 and dish_id = $2", [profile.user_id, dish.id]);

  if (mode === "set" && quantity === 0) { // removing is always allowed, whatever the state of the restaurant
    await db.query("delete from cart_items where user_id = $1 and dish_id = $2", [profile.user_id, dish.id]);
    const left = await one<{ n: number }>(db, "select count(*) n from cart_items where user_id = $1", [profile.user_id]);
    await touch(db, profile.user_id, left!.n ? current : null);
    return (await loadCart(db, profile, needs)).view;
  }
  if (quantity < 1) throw new TwiggyError("INVALID_INPUT", "Quantity must be at least 1. To remove a dish, use mode \"set\" with quantity 0");

  const conflicts = findConflicts(dish, needs);
  if (conflicts[0]) {
    throw new TwiggyError(conflicts[0].code, `Not added. ${conflicts.map((c) => c.message).join(". ")}.`,
      { dish_id: dish.id, dish: dish.name, conflicts: conflicts.map((c) => c.message) });
  }
  const restaurant = await getRestaurant(db, dish.restaurant_id);
  if (!isOpen(restaurant)) throw new TwiggyError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders`, { restaurant_id: restaurant.id });

  if (input.replace_dish_id && input.replace_dish_id !== dish.id) {
    const removed = await db.query("delete from cart_items where user_id = $1 and dish_id = $2", [profile.user_id, input.replace_dish_id]);
    if (!removed.rowCount) throw new TwiggyError("NOT_FOUND", `${input.replace_dish_id} is not in the cart, so there is nothing to swap`);
  }
  if (input.replace_cart) await db.query("delete from cart_items where user_id = $1", [profile.user_id]);
  const others = await one<{ n: number }>(db, "select count(*) n from cart_items where user_id = $1", [profile.user_id]);
  if (others!.n && current && current !== restaurant.id) {
    const now = await getRestaurant(db, current);
    throw new TwiggyError("DIFFERENT_RESTAURANT", `The cart has dishes from ${now.name}. One order comes from one restaurant. Set replace_cart to true to start again with ${restaurant.name}.`,
      { current_restaurant_id: current, new_restaurant_id: restaurant.id });
  }
  const before = input.replace_cart ? 0 : existing?.quantity ?? 0;
  const next = mode === "set" ? quantity : before + quantity;
  if (next > MAX_QUANTITY) throw new TwiggyError("QUANTITY_LIMIT", `You can order up to ${MAX_QUANTITY} of one dish`, { quantity: next });
  const contributors = mode === "set" || input.replace_cart ? {} : { ...existing?.contributors };
  // hasOwn: a guest called "constructor" would otherwise pick up a function that every object carries, and break the host's cart.
  if (input.contributor) contributors[input.contributor] = (Object.hasOwn(contributors, input.contributor) ? contributors[input.contributor]! : 0) + quantity;
  await db.query(
    `insert into cart_items (user_id, dish_id, quantity, contributors) values ($1,$2,$3,$4)
     on conflict (user_id, dish_id) do update set quantity = $3, contributors = $4`,
    [profile.user_id, dish.id, next, JSON.stringify(contributors)]);
  await touch(db, profile.user_id, restaurant.id);
  return (await loadCart(db, profile, needs)).view;
}

export async function clearCart(db: Db, userId: string) {
  await lockCart(db, userId);
  await db.query("delete from cart_items where user_id = $1", [userId]);
  await touch(db, userId, null);
}
