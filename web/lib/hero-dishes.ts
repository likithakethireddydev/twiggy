/** Tags are the ones these dishes carry in Twiggy's menus, so the scene obeys the same rules as the cart. */
export const HERO_DISHES = [
  { id: "hyderabadi-chicken-biryani", name: "Hyderabadi Chicken Biryani", veg: false, jain: false, allergens: [] as string[], wide: [2.1, 0, .2, .96], tall: [0, -.25, .3, .9], tilt: .78 },
  { id: "masala-dosa", name: "Masala Dosa", veg: true, jain: false, allergens: [], wide: [3.35, 1.42, -.9, .72], tall: [1.42, .82, -.6, .6], tilt: .85 },
  { id: "paneer-butter-masala", name: "Paneer Butter Masala", veg: true, jain: true, allergens: ["dairy"], wide: [.98, 1.5, -.6, .56], tall: [-1.42, .78, -.4, .6], tilt: .7 },
  { id: "veg-hakka-noodles", name: "Veg Hakka Noodles", veg: true, jain: false, allergens: ["gluten", "soy"], wide: [3.62, -.62, .1, .68], tall: [1.55, -.95, .2, .58], tilt: .72 },
  { id: "gulab-jamun", name: "Gulab Jamun", veg: true, jain: false, allergens: ["dairy", "gluten"], wide: [.92, -1.42, .6, .5], tall: [-1.55, -1, .6, .5], tilt: .66 },
  { id: "vada-pav", name: "Vada Pav", veg: true, jain: false, allergens: ["gluten", "peanut"], wide: [2.62, -1.72, .3, .54], tall: [-.35, -1.5, .8, .36], tilt: .62 },
  { id: "idli-sambar", name: "Idli Sambar", veg: true, jain: true, allergens: [], wide: [2.18, 1.78, -1.2, .56], tall: [0, 1.18, -.9, .52], tilt: .82 },
] as const;
export type HeroDish = (typeof HERO_DISHES)[number];
