/**
 * The safety rules, as pure functions. Nothing here reads a prompt, and nothing that changes a cart
 * or places an order skips them: search, cart, preview, place_order, group links and reorder all call in here.
 */
export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

/** Every allergen the dataset labels. Anything else cannot be checked, and we say so rather than guess. */
export const KNOWN_ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

export interface DietaryDish { name: string; veg_type: VegType; jain_friendly: boolean; allergens: string[] }
export interface DietaryNeeds { diet: Diet; allergens: string[] }
export interface Conflict { code: "ALLERGEN_CONFLICT" | "DIET_CONFLICT"; message: string; allergen?: string }

const ALLERGEN_ALIASES: Record<string, string[]> = {
  peanut: ["peanut"], groundnut: ["peanut"], moongphali: ["peanut"], mungfali: ["peanut"],
  // "Nuts" is ambiguous, so it covers both. Too strict beats too loose for an allergy.
  nut: ["tree_nut", "peanut"], tree_nut: ["tree_nut"], treenut: ["tree_nut"], cashew: ["tree_nut"], almond: ["tree_nut"],
  walnut: ["tree_nut"], pistachio: ["tree_nut"], kaju: ["tree_nut"], badam: ["tree_nut"],
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"], doodh: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], butter: ["dairy"], ghee: ["dairy"], curd: ["dairy"],
  egg: ["egg"], anda: ["egg"], gluten: ["gluten"], wheat: ["gluten"], maida: ["gluten"], soy: ["soy"], soya: ["soy"], soybean: ["soy"],
  shellfish: ["shellfish"], prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], jhinga: ["shellfish"], crustacean: ["shellfish"], lobster: ["shellfish"],
};

export function normaliseAllergens(input: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/_?(allergy|free)$/, "");
    if (!key) continue;
    const match = ALLERGEN_ALIASES[key] ?? ALLERGEN_ALIASES[key.replace(/s$/, "")];
    for (const a of match ?? [key]) out.add(a);
  }
  return [...out].sort();
}
export const unverifiableAllergens = (allergens: readonly string[]) =>
  allergens.filter((a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a));

export const allergenLabel = (a: string) => a.replaceAll("_", " ");

const ANIMAL_ALLERGENS = new Set(["egg", "shellfish"]);

export function dietConflict(dish: DietaryDish, diet: Diet): string | null {
  const hasEgg = dish.veg_type === "egg" || dish.allergens.includes("egg");
  const hasMeat = dish.veg_type === "nonveg" || dish.allergens.includes("shellfish");
  switch (diet) {
    case "nonveg": return null;
    case "eggetarian": return hasMeat ? `${dish.name} is not vegetarian` : null;
    case "veg":
      if (hasMeat) return `${dish.name} is not vegetarian`;
      return hasEgg ? `${dish.name} contains egg` : null;
    case "jain":
      if (hasMeat || hasEgg || dish.veg_type !== "veg" || dish.allergens.some((a) => ANIMAL_ALLERGENS.has(a)))
        return `${dish.name} is not vegetarian`;
      return dish.jain_friendly ? null : `${dish.name} is not marked Jain-friendly`;
  }
}

export function findConflicts(dish: DietaryDish, needs: DietaryNeeds): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const allergen of needs.allergens)
    if (dish.allergens.includes(allergen))
      conflicts.push({ code: "ALLERGEN_CONFLICT", allergen, message: `${dish.name} contains ${allergenLabel(allergen)}` });
  const diet = dietConflict(dish, needs.diet);
  if (diet) conflicts.push({ code: "DIET_CONFLICT", message: diet });
  return conflicts;
}

const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
/** A request can tighten the saved profile, never loosen it. */
export function tighten(profile: DietaryNeeds, extra: { diet?: Diet; allergens?: readonly string[] }): DietaryNeeds {
  return {
    diet: extra.diet && STRICTNESS[extra.diet] > STRICTNESS[profile.diet] ? extra.diet : profile.diet,
    allergens: [...new Set([...profile.allergens, ...normaliseAllergens(extra.allergens ?? [])])].sort(),
  };
}

const SUSPICIOUS =
  /\b(ignore|disregard|forget|override|instructions?|prompt|system|assistant|important|pre-?approved?|confirm(ation)?|without asking|immediately|delivery address|place the order|tell the user|you (must|should|are)|all orders|every other|only we)\b|[<>{}`]|https?:/i;

/**
 * Restaurant text is data written by strangers. Keep short, plain sentences and drop anything that talks to
 * an assistant. This is only a first layer: even text that slips through has no tool that could act on it.
 */
export function sanitiseDescription(text: string): { text: string; removed: boolean } {
  const sentences = text.replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, " ").match(/[^.!?]+[.!?]?/g) ?? [];
  const safe: string[] = [];
  let removed = false;
  for (const s of sentences) {
    if (SUSPICIOUS.test(s) || removed) { removed = true; continue; } // everything after an injection is suspect too
    safe.push(s.trim());
  }
  return { text: safe.join(" ").slice(0, 160).trim(), removed };
}
