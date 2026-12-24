import { TwiggyError } from "../errors.js";

/** Default delivery points: each city's centre. A user can move theirs within the city. */
export const CITIES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, area: "MG Road" },
  Mumbai: { lat: 19.0728, lng: 72.8826, area: "Kurla" },
  Delhi: { lat: 28.6139, lng: 77.209, area: "Connaught Place" },
  Hyderabad: { lat: 17.385, lng: 78.4867, area: "Koti" },
  Chennai: { lat: 13.0827, lng: 80.2707, area: "Park Town" },
  Pune: { lat: 18.5204, lng: 73.8567, area: "Shivajinagar" },
} as const;
export type City = keyof typeof CITIES;
export const CITY_NAMES = Object.keys(CITIES) as City[];

const ALIASES: Record<string, City> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune" };

export function parseCity(input: string): City {
  const key = input.trim().toLowerCase();
  const city = CITY_NAMES.find((c) => c.toLowerCase() === key) ?? ALIASES[key];
  if (!city) throw new TwiggyError("INVALID_INPUT", `Twiggy delivers in ${CITY_NAMES.join(", ")}`, { city: input });
  return city;
}

interface Point { lat: number; lng: number }
const ROAD_FACTOR = 1.3; // streets are longer than straight lines
const RIDER_KMH = 24;
export const MAX_DELIVERY_KM = 25;

export function distanceKm(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
export const travelMinutes = (km: number) => Math.ceil(((km * ROAD_FACTOR) / RIDER_KMH) * 60);
