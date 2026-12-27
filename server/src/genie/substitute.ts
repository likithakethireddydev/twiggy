import type { Cart } from "../commerce/cart.js";
import { significant, tokens } from "../commerce/catalog.js";
import { extractConstraints } from "./nlu.js";
import type { ShownDish } from "./toolbox.js";
import { vocabulary } from "./vocabulary.js";

export interface Request {
  heard: string;
  /** What the user said before this message, newest last. */
  earlier: string[];
  /** The message is a plain yes to something Genie offered. */
  agreed: boolean;
  /** Dishes on screen when the message was sent. */
  shown: ShownDish[];
  cart: Cart | null;
}

const NOT_WANTED = /\b(?:not|no|except|other than|anything but|instead of|without)\s+(?:the |a |an |any )?\w+/g;
const BETWEEN = /\s*(?:[,;.?!&+]|\b(?:and|or|with|for|to|aur|ya|ki jagah|ke badle)\b)\s*/;

/**
 * Is this dish something other than what the person asked for? Then they must agree to it before it goes in the cart.
 * `failed` holds this message's searches that found nothing. When in doubt the answer is yes: that costs one more question, not a wrong order.
 */
export async function isSubstitute({ dish, restaurant }: { dish: { id: string; name: string }; restaurant: { name: string } }, { heard, earlier, agreed, shown, cart }: Request, failed: string[]): Promise<boolean> {
  if (agreed || cart?.items.some((i) => i.dish_id === dish.id)) return false;
  const said = tokens(heard), here = tokens(restaurant.name);
  if (here.length && here.every((t) => said.includes(t))) return false; // they named the restaurant, and this is from there
  const { food, cuisineOf } = await vocabulary();
  const isIt = (words: string[], name: string) => { const own = new Set([...tokens(name), ...tokens(name).flatMap((t) => tokens(cuisineOf.get(t) ?? ""))]); return words.every((w) => own.has(w)); };
  // "Two chicken biryanis and a dosa" asks for two things. Any one of them is what they asked for.
  const wanted = extractConstraints(heard).rest.replace(NOT_WANTED, " ").split(BETWEEN).map((p) => tokens(p).filter((t) => food.has(t))).filter((p) => p.length);
  // "Make the dosa less spicy" is about a dish they already have.
  const open = wanted.filter((p) => !cart?.items.some((i) => isIt(p, i.name)));
  if (open.length) return !open.some((p) => isIt(p, dish.name));
  if (wanted.length || shown.some((s) => s.dish.id === dish.id)) return false;
  // No dish we know was named. If they asked for something and the search for it found nothing, this is a stand-in.
  const asked = new Set([heard, ...earlier].flatMap(tokens));
  return failed.some((q) => { const words = significant(q); return words.some((w) => asked.has(w)) && !isIt(words, dish.name); });
}
