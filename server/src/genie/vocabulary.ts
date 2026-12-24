import { tokens } from "../commerce/catalog.js";
import { pool, rows } from "../db/pool.js";

/** Words that mean something on our menus, read from the catalogue, so Genie can tell "pizza" from "please". */
export interface Vocabulary { food: Set<string>; names: Set<string>; cuisineOf: Map<string, string>; cuisines: string[]; restaurants: { id: string; name: string; city: string }[] }
let cached: Promise<Vocabulary> | null = null;

export function vocabulary(): Promise<Vocabulary> {
  return (cached ??= (async () => {
    const dishes = await rows<{ name: string; cuisine: string; n: number }>(pool,
      "select split_part(d.name, ' (', 1) as name, r.cuisine, count(*) n from dishes d join restaurants r on r.id = d.restaurant_id group by 1,2 order by n desc");
    const restaurants = await rows<{ id: string; name: string; city: string }>(pool, "select id, name, city from restaurants order by id");
    const food = new Set<string>(), cuisineOf = new Map<string, string>();
    const cuisines = [...new Set(dishes.map((d) => d.cuisine))];
    for (const c of cuisines) for (const t of tokens(c)) { food.add(t); cuisineOf.set(t, c); }
    for (const d of dishes) for (const t of tokens(d.name)) { food.add(t); if (!cuisineOf.has(t)) cuisineOf.set(t, d.cuisine); }
    for (const generic of ["veg", "food", "street", "special", "large", "regular", "combo"]) food.delete(generic);
    return { food, names: new Set(restaurants.flatMap((r) => tokens(r.name))), cuisineOf, cuisines, restaurants };
  })().catch((e) => { cached = null; throw e; }));
}
