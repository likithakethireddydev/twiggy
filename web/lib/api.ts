"use client";
import useSWR, { mutate } from "swr";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export interface Profile { user_id: string; name: string; email: string; diet: Diet; allergens: string[]; city: string; address_line: string; lat: number; lng: number; budget: number | null; onboarded: boolean }
export interface Dish { id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number; eta_minutes: number }
export interface MenuDish extends Dish { safe_for_you: boolean; conflicts: string[] }
export interface Restaurant { id: string; name: string; city: string; cuisine: string; description: string; rating: number; open_hours: string; is_open: boolean; price_band: number; distance_km: number; travel_minutes: number }
export interface Search { results: (Restaurant & { dishes: Dish[]; matching_dish_count: number })[]; total_restaurants: number; withheld: { dish_count: number; reasons: string[] }; closed_matches: string[] }
export interface CartItem { dish_id: string; name: string; veg_type: Dish["veg_type"]; spice_level: number; allergens: string[]; unit_price: number; quantity: number; line_total: number; contributors: Record<string, number>; conflicts: string[] }
export interface Cart { restaurant: { id: string; name: string; cuisine: string; is_open: boolean } | null; items: CartItem[]; item_count: number; total: number; eta_minutes: number | null; delivers_to_you: boolean; budget: number | null; over_budget: boolean; warnings: string[] }
export interface Preview { confirmation_id: string; expires_at: string; cart: Cart; total: number; eta_minutes: number; deliver_to: { address: string; city: string }; extra_confirmation_required: boolean; extra_reasons: string[] }
export type Status = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export interface Order { id: string; status: Status; restaurant: { id: string; name: string }; items: { dish_id: string; name: string; unit_price: number; quantity: number; contributors: Record<string, number> }[]; total: number; deliver_to: { address: string; city: string }; eta_minutes: number; placed_at: string; can_cancel: boolean; timeline: { status: Status; at: string }[]; progress: number }
export interface Shown { dish: Dish; restaurant: { id: string; name: string } }
export interface Suggestions { reason: string; meal: string; weather: { temperature_c: number; raining: boolean } | null; usuals: { restaurant_id: string; restaurant_name: string; dish_id: string; dish_name: string; times: number }[]; picks: Shown[] }

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: Record<string, unknown>) { super(message); }
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try { res = await fetch(`/api${path}`, { method, ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }); }
  catch { throw new ApiError(0, "OFFLINE", "Can't reach Twiggy. Check your connection and try again."); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? "INTERNAL", data?.error?.message ?? "Twiggy isn't responding. Try again in a moment.", data?.error?.details);
  return data as T;
}
const get = <T,>(path: string) => api<T>(path);
const quiet = { shouldRetryOnError: false, revalidateOnFocus: false } as const;

export const useMe = () => useSWR<Profile, ApiError>("/me", get, quiet);
export const useCart = () => useSWR<Cart, ApiError>("/cart", get, { ...quiet, revalidateOnFocus: true });
export const useApi = <T,>(path: string | null, options = {}) => useSWR<T, ApiError>(path, get, { ...quiet, keepPreviousData: true, ...options });
export const setCart = (cart: Cart) => mutate("/cart", cart, { revalidate: false });
export async function changeCart(body: { dish_id: string; quantity?: number; mode?: "add" | "set"; replace_cart?: boolean }) { const cart = await api<Cart>("/cart", "POST", body); void setCart(cart); return cart; }
/** Forget everything about the last person before another one signs in on this browser. */
export const forgetAll = () => mutate(() => true, undefined, { revalidate: false });
