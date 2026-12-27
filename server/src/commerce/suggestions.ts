import { pool, rows } from "../db/pool.js";
import { config } from "../config.js";
import { log } from "../log.js";
import { getDish, getRestaurant, isOpen, istMinutes, searchRestaurants, type SearchInput } from "./catalog.js";
import { CITIES, type City } from "./geo.js";
import { findConflicts } from "./guardrails.js";
import { getUsuals } from "./orders.js";
import type { Profile } from "./profile.js";

interface Weather { temperature_c: number; raining: boolean }
const cache = new Map<string, { at: number; value: Weather | null }>();
/** For tests. */
export const forgetWeather = () => cache.clear();

async function read(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 120)}`);
  return res.json();
}
async function fromOpenMeteo(city: City): Promise<Weather> {
  const { lat, lng } = CITIES[city];
  const { current } = (await read(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`)) as { current?: { temperature_2m?: unknown; precipitation?: unknown } };
  if (typeof current?.temperature_2m !== "number") throw new Error("no temperature in the reply");
  return { temperature_c: Math.round(current.temperature_2m), raining: Number(current.precipitation) > 0 };
}
/** Each city's airport. Pune's doesn't publish reports. */
const AIRPORTS: Partial<Record<City, string>> = { Bengaluru: "VOBL", Mumbai: "VABB", Delhi: "VIDP", Hyderabad: "VOHS", Chennai: "VOMM" };
async function fromAirport(city: City): Promise<Weather> {
  const id = AIRPORTS[city];
  if (!id) throw new Error("no airport reports for this city");
  const [report] = (await read(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`)) as { temp?: unknown; wxString?: string; obsTime?: number }[];
  if (typeof report?.temp !== "number" || Date.now() / 1000 - (report.obsTime ?? 0) > 2 * 3600) throw new Error("no recent airport report");
  // "-RA", "TSRA" and "DZ" are rain here. "VCSH" is rain somewhere nearby, so it doesn't count.
  return { temperature_c: Math.round(report.temp), raining: (report.wxString ?? "").split(" ").some((w) => !w.startsWith("VC") && /RA|DZ/.test(w)) };
}
/** MET Norway covers every city, Pune included. Its terms ask each app to name itself with a contact link, so it is off until the owner gives one. */
async function fromMetNorway(city: City): Promise<Weather> {
  if (!config.weatherContact) throw new Error("WEATHER_CONTACT isn't set");
  const { lat, lng } = CITIES[city];
  const reply = (await read(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lng}`, { "user-agent": `Twiggy/1.0 ${config.weatherContact}` })) as { properties?: { timeseries?: { data?: { instant?: { details?: { air_temperature?: unknown } }; next_1_hours?: { details?: { precipitation_amount?: unknown } } } }[] } };
  const now = reply.properties?.timeseries?.[0]?.data, temp = now?.instant?.details?.air_temperature;
  if (typeof temp !== "number") throw new Error("no temperature in the reply");
  return { temperature_c: Math.round(temp), raining: Number(now?.next_1_hours?.details?.precipitation_amount) > 0 };
}
/**
 * No source needs a key. Open-Meteo counts requests by address, and free hosts share theirs, so its daily limit can be
 * used up by strangers. Then we read the city's airport, and then MET Norway. When all fail we say nothing about the weather instead of guessing.
 */
async function getWeather(city: City): Promise<Weather | null> {
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < (hit.value ? 30 : 5) * 60_000) return hit.value; // try again sooner after a failure
  let value: Weather | null = null;
  for (const [source, get] of [["open-meteo", fromOpenMeteo], ["airport", fromAirport], ["met-norway", fromMetNorway]] as const) {
    try { value = await get(city); break; } catch (error) { log("warn", "weather_failed", { source, city, error: (error as Error).message }); }
  }
  cache.set(city, { at: Date.now(), value });
  return value;
}

export function mealFor(minute: number): { meal: string; cuisines: string[] } {
  const h = minute / 60;
  if (h >= 5 && h < 11) return { meal: "breakfast", cuisines: ["South Indian", "Healthy", "North Indian"] };
  if (h >= 11 && h < 16) return { meal: "lunch", cuisines: ["Biryani", "North Indian", "Healthy", "South Indian"] };
  if (h >= 16 && h < 19) return { meal: "an evening snack", cuisines: ["Street Food", "Desserts", "South Indian"] };
  if (h >= 19 && h < 23) return { meal: "dinner", cuisines: ["North Indian", "Biryani", "Chinese", "Seafood"] };
  return { meal: "a late-night bite", cuisines: ["Desserts", "Street Food", "Chinese"] };
}

/** Past favourites they could order right now: still safe for them, open, and in their city. */
async function safeUsuals(profile: Profile) {
  const usuals = await getUsuals(pool, profile.user_id, 12), fits: typeof usuals = [];
  for (const u of usuals) {
    const [r, d] = await Promise.all([getRestaurant(pool, u.restaurant_id), getDish(pool, u.dish_id)]);
    if (r.city === profile.city && isOpen(r) && !findConflicts(d, profile).length && fits.push(u) === 3) break;
  }
  return fits;
}

export async function getSuggestions(profile: Profile) {
  const { meal, cuisines } = mealFor(istMinutes());
  const [weather, usuals] = await Promise.all([getWeather(profile.city), safeUsuals(profile)]);
  let filters: SearchInput = {}, reason = `Good for ${meal}`, order = cuisines;
  if (weather?.raining) { filters = { min_spice: 3 }; order = ["Street Food", ...cuisines]; reason = `It's raining in ${profile.city}, so something hot and spicy`; }
  else if (weather && weather.temperature_c >= 33) { filters = { max_spice: 1 }; order = ["Healthy", "Desserts", ...cuisines]; reason = `It's ${weather.temperature_c}°C in ${profile.city}, so something light`; }
  type Found = Awaited<ReturnType<typeof searchRestaurants>>["results"];
  const picks: { dish: Found[number]["dishes"][number]; restaurant: { id: string; name: string } }[] = [], kinds = new Set<string>();
  // Four different dishes, not four sizes of one.
  const take = (results: Found) => { for (const r of results) { const dish = r.dishes.find((d) => !kinds.has(d.name.split(" (")[0]!)); if (dish) { kinds.add(dish.name.split(" (")[0]!); picks.push({ dish, restaurant: { id: r.id, name: r.name } }); } } };
  for (const cuisine of new Set(order)) {
    const { results } = await searchRestaurants(pool, profile, { ...filters, cuisine, limit: 2, dishes_per_restaurant: 5, ...(profile.budget && { max_price: profile.budget }) });
    take(results);
    if (picks.length >= 4) break;
  }
  // Some cities have none of these cuisines at this hour. Then anything that suits the weather, and after that anything good.
  for (const f of [filters, {}]) {
    if (picks.length) break;
    if (!Object.keys(f).length) reason = "Well rated near you";
    take((await searchRestaurants(pool, profile, { ...f, limit: 4, dishes_per_restaurant: 5 })).results);
  }
  return { reason, meal, weather, usuals, picks: picks.slice(0, 4) };
}

/** The homepage's shop window, for visitors who haven't signed in: two well-rated open kitchens per city. No free text from restaurants. */
export async function getShowcase() {
  const list = await rows<{ id: string; name: string; city: string; cuisine: string; rating: number; is_open: boolean; open_hours: string; dish: string; price: number; veg_type: string }>(pool,
    `select r.id, r.name, r.city, r.cuisine, r.rating, r.is_open, r.open_hours, d.name as dish, d.price, d.veg_type
     from (select *, row_number() over (partition by city, cuisine order by rating desc, id) c, row_number() over (partition by city order by rating desc, id) n from restaurants where is_open) r
     cross join lateral (select name, price, veg_type from dishes where restaurant_id = r.id order by rating desc, id limit 1) d
     where r.c = 1 order by r.n, r.city`);
  const perCity = new Map<string, number>();
  return list.filter((r) => isOpen(r) && (perCity.set(r.city, (perCity.get(r.city) ?? 0) + 1), perCity.get(r.city)! <= 2)).map(({ is_open: _, open_hours: __, ...r }) => r);
}
