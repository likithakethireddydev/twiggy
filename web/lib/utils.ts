import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const slug = (dish: string) => dish.split(" (")[0]!.toLowerCase().replace(/[^a-z]+/g, "-");
export const baseName = (dish: string) => dish.split(" (")[0]!;
export const variant = (dish: string) => dish.match(/\(([^)]+)\)$/)?.[1] ?? "Classic";
export const allergenName = (a: string) => ({ tree_nut: "Tree nuts", peanut: "Peanuts", egg: "Egg" })[a] ?? a[0]!.toUpperCase() + a.slice(1).replaceAll("_", " ");
export const DIET_LABEL = { veg: "Vegetarian", jain: "Jain", eggetarian: "Eggetarian", nonveg: "Everything" } as const;
/** The dish that stands for each cuisine. */
export const CUISINE_DISH: Record<string, string> = { "South Indian": "masala-dosa", "North Indian": "paneer-butter-masala", Chinese: "veg-hakka-noodles", Biryani: "hyderabadi-chicken-biryani", "Street Food": "pani-puri", Healthy: "quinoa-salad", Seafood: "prawn-curry", Desserts: "gulab-jamun" };
export const CUISINES = Object.keys(CUISINE_DISH);
export const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
