import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { firstChoice, groupMenu, splitName, type MenuRow } from "../../web/lib/menu.js";

type Raw = Omit<MenuRow, "eta_minutes"> & { restaurant_id: string };
const raw = JSON.parse(await readFile(new URL("../../data/dishes.json", import.meta.url), "utf8")) as Raw[];
const menus = Map.groupBy(raw.map((d) => ({ ...d, eta_minutes: d.prep_minutes + 15 })), (d) => d.restaurant_id);

/** How the website arranges menus, checked on every restaurant in the dataset. */
describe("menu grouping, all 120 restaurants", () => {
  it("shows each dish once per menu, and loses none of the 3,000 ids", () => {
    expect(menus.size).toBe(120);
    const seen: string[] = [];
    for (const rows of menus.values()) {
      const groups = groupMenu(rows);
      expect(new Set(groups.map((g) => g.name)).size).toBe(groups.length); expect(new Set(groups.map((g) => g.key)).size).toBe(groups.length);
      seen.push(...groups.flatMap((g) => g.options.flatMap((o) => o.ids)));
    }
    expect(seen.sort()).toEqual(raw.map((d) => d.id).sort());
  });
  it("gives every option its own row, unchanged, and a visible difference from its neighbours", () => {
    const byId = new Map(raw.map((d) => [d.id, d]));
    for (const rows of menus.values()) for (const g of groupMenu(rows)) {
      for (const o of g.options) { expect(byId.get(o.dish.id)).toMatchObject({ name: o.dish.name, price: o.dish.price, spice_level: o.dish.spice_level, rating: o.dish.rating }); expect(splitName(o.dish.name)).toEqual({ name: g.name, label: o.label }); }
      const looks = g.options.map((o) => [o.label, o.dish.price, o.dish.spice_level, o.dish.eta_minutes, o.dish.rating].join());
      expect(new Set(looks).size).toBe(looks.length);
      expect(g.sections.flatMap((s) => s.options)).toHaveLength(g.options.length);
      expect(firstChoice(g).dish.price).toBe(g.from);
    }
  });
  it("never groups dishes that differ in diet or allergens, since a card states them once", () => {
    for (const rows of menus.values()) for (const g of groupMenu(rows)) expect(new Set(g.options.map((o) => JSON.stringify([o.dish.veg_type, o.dish.jain_friendly, [...o.dish.allergens].sort()]))).size).toBe(1);
  });
  it("merges only the two exact repeats, and keeps the id that's in the cart", () => {
    const merged = [...menus.values()].flatMap((rows) => groupMenu(rows)).flatMap((g) => g.options).filter((o) => o.ids.length > 1).map((o) => o.ids);
    expect(merged).toEqual([["D0763", "D0774"], ["D2284", "D2286"]]);
    const rows = [...menus.values()].find((m) => m.some((d) => d.id === "D0774"))!;
    const option = (cart: string[]) => groupMenu(rows, cart).flatMap((g) => g.options).filter((o) => ["D0763", "D0774"].includes(o.dish.id)).map((o) => o.dish.id);
    expect(option([])).toEqual(["D0763"]); expect(option(["D0774"])).toEqual(["D0774"]); expect(option(["D0763", "D0774"])).toEqual(["D0763", "D0774"]);
  });
  it("turns the reported Prawn Curry menu into one dish with seven options", () => {
    const g = groupMenu(menus.get("R016")!).find((x) => x.name === "Prawn Curry")!;
    expect(g.options.map((o) => [o.dish.id, o.label])).toEqual([["D0378", ""], ["D0377", ""], ["D0390", "Regular"], ["D0381", "Special"], ["D0393", "Special"], ["D0394", "Special"], ["D0397", "Combo"]]);
    expect(g.from).toBe(395);
  });
});
