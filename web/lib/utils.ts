import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import credits from "./photo-credits.json";
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const slug = (dish: string) => dish.split(" (")[0]!.toLowerCase().replace(/[^a-z]+/g, "-");
/** Dishes with a verified, licensed photograph. Add one in art/photos.json and it appears everywhere. */
const PHOTOS = new Set(credits.map((c) => c.slug));
export const hasPhoto = (dish: string) => PHOTOS.has(slug(dish));
export const baseName = (dish: string) => dish.split(" (")[0]!;
export const variant = (dish: string) => dish.match(/\(([^)]+)\)$/)?.[1] ?? "Classic";
export const allergenName = (a: string) => ({ tree_nut: "Tree nuts", peanut: "Peanuts", egg: "Egg" })[a] ?? a[0]!.toUpperCase() + a.slice(1).replaceAll("_", " ");
export const DIET_LABEL = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Everything" } as const;
/** The dish that stands for each cuisine, and a line about it. */
export const CUISINE: Record<string, { dish: string; line: string }> = {
  Biryani: { dish: "mutton-biryani", line: "Sealed, slow, and opened at the table" }, "South Indian": { dish: "medu-vada", line: "Dosa, idli, vada and a lot of chutney" }, "North Indian": { dish: "dal-makhani", line: "Tandoor, tomato and cream" },
  "Street Food": { dish: "pani-puri", line: "Best eaten standing up" }, Chinese: { dish: "chilli-paneer", line: "The Indian kind, with green chilli" }, Seafood: { dish: "prawn-curry", line: "From the coast, in gravy or fried" },
  Healthy: { dish: "millet-khichdi", line: "Light, and still dinner" }, Desserts: { dish: "rasmalai", line: "You have room" },
};
export const CUISINES = Object.keys(CUISINE);
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
