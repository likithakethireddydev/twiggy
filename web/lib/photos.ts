import registry from "./food-registry.json";

/**
 * The food image registry. art/photos.json maps each of the dataset's 46 dish types to one photograph, and
 * art/build_photos.py turns that into this file. `v` changes whenever a picture does, so browsers never show an old one.
 */
interface Entry { v: string; wide?: boolean; kind: string; edit: string; license: string; by: string; source: string; from: string }
const dishes = registry.dishes as Record<string, Entry>, scenes = registry.scenes as Record<string, Entry>;
export const slug = (dish: string) => dish.split(" (")[0]!.toLowerCase().replace(/[^a-z]+/g, "-");
export const hasPhoto = (dish: string) => slug(dish) in dishes;
/** Sharp enough to fill the top of a page. */
export const isWide = (dish: string) => !!dishes[slug(dish)]?.wide;
/** l = 1600 px, m = 960, s = 480, p = upright 4:5 */
export const dishUrl = (dish: string, size: "l" | "m" | "s" | "p") => `/photos/${slug(dish)}-${size}.webp?v=${dishes[slug(dish)]?.v}`;
export const sceneUrl = (name: string, size: "l" | "s" = "l") => `/photos/${name}-${size}.webp?v=${scenes[name]?.v}`;
export const photoUrl = (name: string) => (name in scenes ? sceneUrl(name) : dishUrl(name, "l"));
export const CREDITS = [...Object.entries(dishes).map(([name, e]) => ({ name, thumb: dishUrl(name, "s"), ...e })), ...Object.entries(scenes).map(([name, e]) => ({ name, thumb: sceneUrl(name, "s"), ...e }))];
export const WITHOUT_PHOTO = registry.text as Record<string, string>;
