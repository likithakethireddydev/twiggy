import { config } from "../config.js";
import { one, rows, type Db } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { distanceKm, travelMinutes } from "./geo.js";
import { findConflicts, sanitiseDescription, tighten, type Conflict, type Diet, type DietaryNeeds, type VegType } from "./guardrails.js";
import type { Profile } from "./profile.js";

export interface RestaurantRow {
  id: string; name: string; city: string; cuisine: string; description: string; lat: number; lng: number;
  rating: number; open_hours: string; is_open: boolean; price_band: number;
}
export interface DishRow {
  id: string; restaurant_id: string; name: string; veg_type: VegType; jain_friendly: boolean; spice_level: number;
  allergens: string[]; price: number; prep_minutes: number; rating: number;
}
export interface DishView extends Omit<DishRow, "restaurant_id"> { eta_minutes: number }
export interface RestaurantView extends Omit<RestaurantRow, "lat" | "lng"> { distance_km: number; travel_minutes: number }

/** Minutes past midnight in India, whatever timezone the server is in. */
export function istMinutes(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}
export function withinHours(hours: string, minute: number): boolean {
  const [from, to] = hours.split("-").map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) as [number, number];
  return from <= to ? minute >= from && minute < to : minute >= from || minute < to; // 18:00-02:00 crosses midnight
}
export const isOpen = (r: Pick<RestaurantRow, "is_open" | "open_hours">, now = new Date()) =>
  r.is_open && (!config.enforceOpenHours || withinHours(r.open_hours, istMinutes(now)));

export function viewRestaurant(r: RestaurantRow, at: { lat: number; lng: number }): RestaurantView {
  const { lat, lng, ...rest } = r;
  const km = distanceKm(at, { lat, lng });
  return { ...rest, is_open: isOpen(r), description: sanitiseDescription(r.description).text, distance_km: Math.round(km * 10) / 10, travel_minutes: travelMinutes(km) };
}
export function viewDish({ restaurant_id: _, ...dish }: DishRow, travel: number): DishView {
  return { ...dish, eta_minutes: dish.prep_minutes + travel };
}

export interface SearchInput {
  query?: string; cuisine?: string; veg_only?: boolean; diet?: Diet; avoid_allergens?: string[];
  max_price?: number; min_rating?: number; max_eta_minutes?: number; min_spice?: number; max_spice?: number;
  include_closed?: boolean; sort?: "relevance" | "rating" | "price" | "eta"; limit?: number; dishes_per_restaurant?: number;
}

const FILLER = new Set(("a an the some any something anything please me i want food dish dishes meal lunch dinner breakfast snack order get for with "
  + "of and in near nearby best good top nice spicy mild veg vegetarian vegan nonveg non jain friendly free restaurant restaurants place places under light options").split(" "));
const SPELLING: Record<string, string> = {
  biriyani: "biryani", briyani: "biryani", biriani: "biryani", chily: "chilli", chili: "chilli", dosai: "dosa", panner: "paneer", murgh: "chicken",
  sweet: "dessert", mithai: "dessert", noodle: "noodle", shrimp: "prawn", anda: "egg", chawal: "rice", salads: "salad", schezuan: "schezwan", szechuan: "schezwan",
};
const stem = (w: string) => { const s = w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w; return SPELLING[s] ?? SPELLING[w] ?? s; };
/** Names are matched as written: "Sweet Point" is a name, not a promise of dessert. */
const nameTokens = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
export const tokens = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(stem);
export const significant = (text: string) => tokens(text).filter((t) => !FILLER.has(t));

export interface SearchResult {
  results: (RestaurantView & { dishes: DishView[]; matching_dish_count: number })[];
  total_restaurants: number;
  /** Matches we held back, so the agent can explain a refusal instead of claiming nothing exists. */
  withheld: { dish_count: number; reasons: string[] };
  closed_matches: string[];
  applied: { city: string; diet: Diet; avoid_allergens: string[] };
}

let foods: Set<string> | null = null;
/** Whether every word names something on a menu, in any city. The catalogue doesn't change while the server runs. */
async function areFoods(db: Db, words: string[]) {
  foods ??= new Set((await rows<{ name: string }>(db, "select distinct split_part(name, ' (', 1) as name from dishes union select distinct cuisine from restaurants")).flatMap((r) => tokens(r.name)));
  return words.every((w) => foods!.has(w));
}

export async function searchRestaurants(db: Db, profile: Profile, input: SearchInput): Promise<SearchResult> {
  const needs = tighten(profile, { diet: input.diet ?? (input.veg_only ? "veg" : undefined), allergens: input.avoid_allergens });
  const restaurants = await rows<RestaurantRow>(db,
    `select * from restaurants where city = $1 and ($2::text is null or cuisine ilike $2) and rating >= $3::numeric`,
    [profile.city, input.cuisine?.trim() || null, input.min_rating ?? 0]);
  const dishes = await rows<DishRow>(db,
    `select d.* from dishes d where d.restaurant_id = any($1) and d.price <= $2::numeric and d.spice_level between $3::numeric and $4::numeric`,
    [restaurants.map((r) => r.id), input.max_price ?? 1e6, input.min_spice ?? 0, input.max_spice ?? 5]);
  const byRestaurant = Map.groupBy(dishes, (d) => d.restaurant_id);

  const words = significant(input.query ?? "");
  const literal = nameTokens(input.query ?? "").filter((t) => !FILLER.has(t));
  const named = literal.length ? restaurants.filter((r) => { const n = nameTokens(r.name); return literal.every((w) => n.includes(w)); }) : [];
  // "Dosa Cafe 8" sells street food, so a dish or cuisine match outranks a name match unless the name is spelled out.
  const isExactName = named.length > 0 && (literal.some((w) => /^\d+$/.test(w)) || named.some((r) => nameTokens(r.name).filter((t) => !/^\d+$/.test(t)).length === literal.length && literal.length > 1));
  const dishMatches = (r: RestaurantRow, d: DishRow) => {
    if (!words.length) return true;
    const text = new Set([...tokens(d.name), ...tokens(r.cuisine)]);
    return words.every((w) => text.has(w));
  };
  const matched = new Map<string, DishRow[]>();
  if (!isExactName)
    for (const r of restaurants) {
      const hits = (byRestaurant.get(r.id) ?? []).filter((d) => dishMatches(r, d));
      if (hits.length) matched.set(r.id, hits);
    }
  // A city can have no biryani and still have "Biryani Express". Someone asking for biryani wants the food, so say there is none.
  if (!matched.size && !(words.length && !isExactName && await areFoods(db, words))) for (const r of named) matched.set(r.id, byRestaurant.get(r.id) ?? []);

  const reasons = new Set<string>();
  const closed: string[] = [];
  let withheld = 0;
  const results: SearchResult["results"] = [];
  for (const r of restaurants) {
    const hits = matched.get(r.id);
    if (!hits) continue;
    const view = viewRestaurant(r, profile);
    if (!view.is_open) { closed.push(r.name); if (!input.include_closed) continue; }
    const safe: DishView[] = [];
    for (const d of hits) {
      const conflicts = findConflicts(d, needs);
      if (conflicts.length) { withheld++; for (const c of conflicts) reasons.add(reasonOf(c, needs)); continue; }
      const dish = viewDish(d, view.travel_minutes);
      if (input.max_eta_minutes === undefined || dish.eta_minutes <= input.max_eta_minutes) safe.push(dish);
    }
    if (!safe.length) continue;
    safe.sort(DISH_ORDER[input.sort ?? "relevance"]);
    results.push({ ...view, dishes: safe.slice(0, input.dishes_per_restaurant ?? 3), matching_dish_count: safe.length });
  }
  const order = DISH_ORDER[input.sort ?? "relevance"];
  results.sort((a, b) => input.sort === "rating" ? b.rating - a.rating
    : input.sort ? order(a.dishes[0]!, b.dishes[0]!)
    : score(b) - score(a) || a.id.localeCompare(b.id));
  return {
    results: results.slice(0, input.limit ?? 6), total_restaurants: results.length,
    withheld: { dish_count: withheld, reasons: [...reasons] }, closed_matches: closed,
    applied: { city: profile.city, diet: needs.diet, avoid_allergens: needs.allergens },
  };
}
const reasonOf = (c: Conflict, needs: DietaryNeeds) => c.allergen ? `contains ${c.allergen.replaceAll("_", " ")}` : { veg: "isn't vegetarian", eggetarian: "isn't vegetarian", jain: "isn't Jain-friendly", nonveg: "" }[needs.diet];
const DISH_ORDER: Record<NonNullable<SearchInput["sort"]>, (a: DishView, b: DishView) => number> = {
  relevance: (a, b) => b.rating - a.rating || a.price - b.price,
  rating: (a, b) => b.rating - a.rating || a.price - b.price,
  price: (a, b) => a.price - b.price || b.rating - a.rating,
  eta: (a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating,
};
const score = (r: SearchResult["results"][number]) => r.rating + r.dishes[0]!.rating - r.dishes[0]!.eta_minutes / 30;

export async function getRestaurant(db: Db, id: string): Promise<RestaurantRow> {
  const row = await one<RestaurantRow>(db, "select * from restaurants where id = $1", [id]);
  if (!row) throw new TwiggyError("NOT_FOUND", `There is no restaurant ${id}`);
  return row;
}
export async function getDish(db: Db, id: string): Promise<DishRow> {
  const row = await one<DishRow>(db, "select * from dishes where id = $1", [id]);
  if (!row) throw new TwiggyError("NOT_FOUND", `There is no dish ${id}`);
  return row;
}

export interface MenuInput { restaurant_id: string; diet?: Diet; avoid_allergens?: string[]; only_safe?: boolean }
export async function getMenu(db: Db, profile: Profile, input: MenuInput) {
  const row = await getRestaurant(db, input.restaurant_id);
  const needs = tighten(profile, { diet: input.diet, allergens: input.avoid_allergens });
  const restaurant = viewRestaurant(row, profile);
  const all = await rows<DishRow>(db, "select * from dishes where restaurant_id = $1 order by id", [row.id]);
  const dishes = all.map((d) => {
    const conflicts = findConflicts(d, needs).map((c) => c.message);
    return { ...viewDish(d, restaurant.travel_minutes), safe_for_you: conflicts.length === 0, conflicts };
  });
  return { restaurant: { ...restaurant, delivers_to_you: row.city === profile.city }, dishes: input.only_safe ? dishes.filter((d) => d.safe_for_you) : dishes };
}
