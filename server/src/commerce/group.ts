import { createHash, randomBytes } from "node:crypto";
import { one, pool, transaction } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { addToCart, loadCart } from "./cart.js";
import { getMenu } from "./catalog.js";
import { findConflicts, tighten } from "./guardrails.js";
import { getProfile } from "./profile.js";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new link closes the old one, so a host can cut off a link that got shared too widely. */
export async function createGroupLink(userId: string) {
  const token = randomBytes(24).toString("base64url");
  return transaction(async (db) => {
    await db.query("update group_links set closed_at = now() where user_id = $1 and closed_at is null", [userId]);
    const row = await one<{ expires_at: Date }>(db, "insert into group_links (token_hash, user_id, expires_at) values ($1,$2, now() + interval '3 hours') returning expires_at", [hash(token), userId]);
    return { token, expires_at: row!.expires_at.toISOString() };
  });
}
export const closeGroupLink = (userId: string) => pool.query("update group_links set closed_at = now() where user_id = $1 and closed_at is null", [userId]);

async function host(token: string) {
  const link = await one<{ user_id: string; expires_at: Date }>(pool, "select user_id, expires_at from group_links where token_hash = $1 and closed_at is null and expires_at > now()", [hash(token)]);
  if (!link) throw new TwiggyError("NOT_FOUND", "This group order has ended. Ask your friend for a new link.");
  return { profile: await getProfile(pool, link.user_id), expires_at: link.expires_at };
}

/** What a guest may see: the menu and the shared cart. Not the host's email, address or allergens. */
export async function viewGroup(token: string, avoid: string[]) {
  const { profile, expires_at } = await host(token);
  const { view } = await loadCart(pool, profile);
  const menu = view.restaurant ? await getMenu(pool, profile, { restaurant_id: view.restaurant.id, only_safe: true }) : null;
  const needs = tighten({ diet: "nonveg", allergens: [] }, { allergens: avoid });
  return {
    host: profile.name.split(" ")[0], expires_at: expires_at.toISOString(), restaurant: view.restaurant, total: view.total,
    items: view.items.map(({ dish_id, name, quantity, line_total, contributors }) => ({ dish_id, name, quantity, line_total, contributors })),
    menu: menu?.dishes.filter((d) => !findConflicts(d, needs).length).map(({ conflicts: _, safe_for_you: __, ...d }) => d) ?? [],
  };
}

/** Guests can only add, only from the host's restaurant, and the host's own diet and allergen rules still apply. */
export async function addAsGuest(token: string, input: { name: string; dish_id: string; quantity: number; avoid_allergens?: string[] }) {
  const { profile } = await host(token);
  await transaction(async (db) => {
    const { restaurant } = await loadCart(db, profile, profile, true);
    if (!restaurant) throw new TwiggyError("CART_EMPTY", "Your friend hasn't picked a restaurant yet");
    await addToCart(db, profile, { dish_id: input.dish_id, quantity: input.quantity, avoid_allergens: input.avoid_allergens, contributor: input.name });
  });
}
