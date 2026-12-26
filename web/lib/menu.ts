/**
 * Menu presentation. The dataset lists one dish many times ("Prawn Curry (Special)" three times on one menu), so a menu
 * is shown as dishes with options. This only arranges rows for the screen: every option keeps its own dish id and values,
 * and nothing is said about a label ("Combo", "Special") that the data doesn't say.
 */
export interface MenuRow { id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number; eta_minutes: number; rating: number; safe_for_you?: boolean; conflicts?: string[] }
/** One thing a customer can pick. `ids` has more than one entry only when the dataset repeats a row exactly. */
export interface Option<T extends MenuRow = MenuRow> { dish: T; label: string; ids: string[]; notes: string[] }
export interface MenuGroup<T extends MenuRow = MenuRow> { key: string; name: string; safe: boolean; options: Option<T>[]; sections: { label: string; options: Option<T>[] }[]; from: number; labels: string[] }

const LABELS = ["", "Regular", "Large", "Special", "Combo"];
/** "Veg Thali (Coastal) (Combo)" is the dish "Veg Thali (Coastal)" with the label "Combo". */
export function splitName(name: string): { name: string; label: string } {
  const m = name.match(/^(.*) \(([^()]+)\)$/);
  return m && LABELS.includes(m[2]!) ? { name: m[1]!, label: m[2]! } : { name, label: "" };
}
/** Everything the dataset says about a row, apart from its id. */
const facts = (d: MenuRow) => JSON.stringify([d.name, d.veg_type, d.jain_friendly, d.spice_level, [...d.allergens].sort(), d.price, d.prep_minutes, d.rating]);
const isSafe = (d: MenuRow) => d.safe_for_you !== false;

/** `inCart` keeps an exact repeat selectable if that is the id already in the cart, so its quantity can still be changed. */
export function groupMenu<T extends MenuRow>(dishes: T[], inCart: string[] = []): MenuGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const d of dishes) { const { name } = splitName(d.name); groups.set(name, [...(groups.get(name) ?? []), d]); }
  return [...groups].map(([name, rows]) => {
    const same = new Map<string, T[]>();
    for (const d of rows) same.set(facts(d), [...(same.get(facts(d)) ?? []), d]);
    const options = [...same.values()].flatMap((list): Option<T>[] => {
      const ids = list.map((d) => d.id), label = splitName(list[0]!.name).label, held = list.filter((d) => inCart.includes(d.id));
      return held.length > 1 ? held.map((dish) => ({ dish, label, ids: [dish.id], notes: [] })) : [{ dish: held[0] ?? list[0]!, label, ids, notes: [] }];
    }).sort((a, b) => LABELS.indexOf(a.label) - LABELS.indexOf(b.label) || a.dish.price - b.dish.price || a.dish.eta_minutes - b.dish.eta_minutes || b.dish.rating - a.dish.rating);
    const safe = options.filter((o) => isSafe(o.dish));
    // Point out a difference only when exactly one option holds it.
    const mark = (note: string, pick: (d: T) => number, best: (...n: number[]) => number) => {
      if (safe.length < 2) return;
      const top = best(...safe.map((o) => pick(o.dish))), hits = safe.filter((o) => pick(o.dish) === top);
      if (hits.length === 1) hits[0]!.notes.push(note);
    };
    mark("Lowest price", (d) => d.price, Math.min); mark("Best rated", (d) => d.rating, Math.max); mark("Fastest", (d) => d.eta_minutes, Math.min); mark("Mildest", (d) => d.spice_level, Math.min);
    const labels = LABELS.filter((l) => options.some((o) => o.label === l));
    return { key: name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, ""), name, safe: safe.length > 0, options, sections: labels.map((label) => ({ label, options: options.filter((o) => o.label === label) })), from: Math.min(...(safe.length ? safe : options).map((o) => o.dish.price)), labels: labels.filter(Boolean) };
  }).sort((a, b) => Number(b.safe) - Number(a.safe) || Math.max(...b.options.map((o) => o.dish.rating)) - Math.max(...a.options.map((o) => o.dish.rating)) || a.name.localeCompare(b.name));
}
/** The option that opens selected: the one whose price the card shows. */
export const firstChoice = <T extends MenuRow>(g: MenuGroup<T>): Option<T> => g.options.find((o) => isSafe(o.dish) && o.dish.price === g.from) ?? g.options[0]!;
export const span = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)];
