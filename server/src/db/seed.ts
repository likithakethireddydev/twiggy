import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { pool, transaction } from "./pool.js";

const directory = new URL("../../../data/", import.meta.url);

const Restaurant = z.object({
  id: z.string().regex(/^R\d{3}$/), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
  lat: z.number(), lng: z.number(), rating: z.number(), open_hours: z.string().regex(/^\d\d:\d\d-\d\d:\d\d$/),
  is_open: z.boolean(), price_band: z.number().int(),
});
const Dish = z.object({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number().int(), allergens: z.array(z.string()), price: z.number().int(),
  prep_minutes: z.number().int(), rating: z.number(),
});
const load = async <T>(file: string, schema: z.ZodType<T>) =>
  z.array(schema).parse(JSON.parse(await readFile(new URL(file, directory), "utf8")));

/** Idempotent: re-running updates the catalogue in place and leaves users, carts and orders alone. */
export async function seed() {
  const restaurants = await load("restaurants.json", Restaurant);
  const dishes = await load("dishes.json", Dish);
  await transaction(async (db) => {
    await db.query("set local statement_timeout = 0");
    await db.query(
      `insert into restaurants select * from jsonb_populate_recordset(null::restaurants, $1::jsonb)
       on conflict (id) do update set name=excluded.name, city=excluded.city, cuisine=excluded.cuisine,
         description=excluded.description, lat=excluded.lat, lng=excluded.lng, rating=excluded.rating,
         open_hours=excluded.open_hours, is_open=excluded.is_open, price_band=excluded.price_band`,
      [JSON.stringify(restaurants)]);
    await db.query(
      `insert into dishes select * from jsonb_populate_recordset(null::dishes, $1::jsonb)
       on conflict (id) do update set restaurant_id=excluded.restaurant_id, name=excluded.name, veg_type=excluded.veg_type,
         jain_friendly=excluded.jain_friendly, spice_level=excluded.spice_level, allergens=excluded.allergens,
         price=excluded.price, prep_minutes=excluded.prep_minutes, rating=excluded.rating`,
      [JSON.stringify(dishes)]);
  });
  return { restaurants: restaurants.length, dishes: dishes.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log("[seed]", await seed());
  await pool.end();
}
