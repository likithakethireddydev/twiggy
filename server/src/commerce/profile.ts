import { one, type Db } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { CITIES, distanceKm, MAX_DELIVERY_KM, parseCity, type City } from "./geo.js";
import { normaliseAllergens, type Diet } from "./guardrails.js";

export interface Profile {
  user_id: string; name: string; email: string; diet: Diet; allergens: string[]; city: City;
  address_line: string; lat: number; lng: number; budget: number | null; onboarded: boolean;
}

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const profile = await one<Profile>(db,
    `select p.user_id, u.name, u.email, p.diet, p.allergens, p.city, p.address_line, p.lat, p.lng, p.budget, p.onboarded
     from profiles p join users u on u.id = p.user_id where p.user_id = $1`, [userId]);
  if (!profile) throw new TwiggyError("UNAUTHENTICATED", "This account no longer exists");
  return { ...profile, allergens: normaliseAllergens(profile.allergens) }; // saved before a name was understood
}

export interface ProfileInput {
  diet?: Diet; allergens?: string[]; city?: string; address_line?: string; lat?: number; lng?: number; budget?: number | null;
}

export async function saveProfile(db: Db, userId: string, input: ProfileInput, onboarded = true): Promise<Profile> {
  const current = await one<Profile>(db, "select * from profiles where user_id = $1 for update", [userId]);
  const city = parseCity(input.city ?? current?.city ?? "Bengaluru");
  const centre = CITIES[city];
  const moved = city !== current?.city;
  const point = {
    lat: input.lat ?? (moved ? centre.lat : current!.lat),
    lng: input.lng ?? (moved ? centre.lng : current!.lng),
  };
  if (distanceKm(point, centre) > MAX_DELIVERY_KM)
    throw new TwiggyError("INVALID_INPUT", `That location is outside ${city}`);
  await db.query(
    `insert into profiles (user_id, diet, allergens, city, address_line, lat, lng, budget, onboarded)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     on conflict (user_id) do update set diet=$2, allergens=$3, city=$4, address_line=$5, lat=$6, lng=$7, budget=$8, onboarded=$9, updated_at=now()`,
    [userId, input.diet ?? current?.diet ?? "nonveg",
      input.allergens ? normaliseAllergens(input.allergens) : current?.allergens ?? [],
      city, input.address_line?.trim() || (moved ? `${centre.area}, ${city}` : current!.address_line),
      point.lat, point.lng, input.budget === undefined ? current?.budget ?? null : input.budget, onboarded]);
  // Diet, allergens, address and budget all feed the preview, so an open confirmation is now stale.
  await db.query("update confirmations set invalidated_at = now() where user_id = $1 and consumed_at is null and invalidated_at is null", [userId]);
  return getProfile(db, userId);
}
