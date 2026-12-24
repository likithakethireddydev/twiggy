"use client";
import { LocateFixed } from "lucide-react";
import { useState } from "react";
import { api, useApi, type Diet, type Profile } from "@/lib/api";
import { allergenName, cn } from "@/lib/utils";
import { useToast } from "./toast";
import { Button } from "./ui/button";

export interface Draft { diet: Diet; allergens: string[]; city: string; address_line: string; budget: number | null; lat?: number; lng?: number }
export const draftOf = (p: Profile): Draft => ({ diet: p.diet, allergens: p.allergens, city: p.city, address_line: p.address_line, budget: p.budget });
export const saveDraft = (d: Draft) => api<Profile>("/me", "PUT", { ...d, address_line: d.address_line.trim() || undefined });
interface Props { draft: Draft; set: (d: Draft) => void }

const DIETS: [Diet, string, string][] = [["veg", "Vegetarian", "No meat, fish or egg"], ["eggetarian", "Eggetarian", "Vegetarian, and egg is fine"], ["jain", "Jain", "Only dishes marked Jain-friendly"], ["nonveg", "Everything", "No limits"]];
export function DietField({ draft, set }: Props) {
  return (
    <fieldset><legend className="heading mb-4 text-2xl">What do you eat?</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {DIETS.map(([id, name, note]) => <label key={id} className={cn("cursor-pointer rounded-xl border-[1.5px] p-4 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-turmeric", draft.diet === id ? "border-leaf bg-leafwash" : "border-crust bg-paper hover:border-leaf")}><input type="radio" name="diet" checked={draft.diet === id} onChange={() => set({ ...draft, diet: id })} className="sr-only" /><span className="block text-lg font-bold">{name}</span><span className="text-smoke">{note}</span></label>)}
      </div>
    </fieldset>
  );
}
export function AllergenField({ draft, set }: Props) {
  const { data } = useApi<{ allergens: string[] }>("/options");
  const [other, setOther] = useState("");
  const known = data?.allergens ?? [];
  const extra = draft.allergens.filter((a) => known.length && !known.includes(a));
  const toggle = (a: string) => set({ ...draft, allergens: draft.allergens.includes(a) ? draft.allergens.filter((x) => x !== a) : [...draft.allergens, a] });
  const add = () => { const a = other.trim().toLowerCase(); if (a && !draft.allergens.includes(a)) toggle(a); setOther(""); };
  return (
    <fieldset><legend className="heading mb-2 text-2xl">Any allergies?</legend>
      <p className="mb-4 text-smoke">Dishes that list these can never be added to your cart.</p>
      <div className="flex flex-wrap gap-2">{[...known, ...extra].map((a) => <button key={a} type="button" aria-pressed={draft.allergens.includes(a)} onClick={() => toggle(a)} className={cn("rounded-full border-[1.5px] px-4 py-2 font-semibold transition-colors", draft.allergens.includes(a) ? "border-chilli bg-chilli text-white" : "border-crust bg-paper hover:border-chilli")}>{allergenName(a)}</button>)}</div>
      <div className="mt-4 flex max-w-sm gap-2"><label className="sr-only" htmlFor="other">Another allergy</label><input id="other" value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} maxLength={40} placeholder="Something else" className="field" /><Button variant="outline" onClick={add} disabled={!other.trim()}>Add</Button></div>
      {extra.length > 0 && <p className="mt-3 max-w-prose rounded-lg bg-chilliwash p-3 text-chilli">Menus don't label {extra.map(allergenName).join(", ").toLowerCase()}, so Twiggy can't check for it. You'll see a reminder before each order.</p>}
    </fieldset>
  );
}
export function AddressField({ draft, set }: Props) {
  const { data } = useApi<{ cities: { name: string; lat: number; lng: number; area: string }[] }>("/options");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const locate = () => {
    if (!navigator.geolocation) return toast("This browser can't share a location. Type your address instead.", "bad");
    setBusy(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setBusy(false);
      const near = data?.cities.map((c) => ({ c, d: Math.hypot(c.lat - coords.latitude, (c.lng - coords.longitude) * Math.cos((c.lat * Math.PI) / 180)) * 111 })).sort((a, b) => a.d - b.d)[0];
      if (!near || near.d > 25) return toast("You're outside the six cities Twiggy delivers in. Pick one to look around.", "bad");
      set({ ...draft, city: near.c.name, lat: coords.latitude, lng: coords.longitude }); toast(`Using your location in ${near.c.name}. Add your door number too.`);
    }, () => { setBusy(false); toast("Location is blocked. Type your address instead.", "bad"); }, { timeout: 10_000 });
  };
  return (
    <fieldset><legend className="heading mb-4 text-2xl">Where should it go?</legend>
      <div className="grid gap-4 sm:grid-cols-[13rem_1fr]">
        <label className="font-semibold">City<select value={draft.city} onChange={(e) => { const { lat: _, lng: __, ...rest } = draft; set({ ...rest, city: e.target.value, address_line: "" }); }} className="field mt-1.5 font-normal">{(data?.cities ?? [{ name: draft.city }]).map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
        <label className="font-semibold">Address<input value={draft.address_line} onChange={(e) => set({ ...draft, address_line: e.target.value })} maxLength={200} placeholder={data?.cities.find((c) => c.name === draft.city)?.area} autoComplete="street-address" className="field mt-1.5 font-normal" /></label>
      </div>
      <Button variant="outline" onClick={locate} disabled={busy} className="mt-4"><LocateFixed size={18} />{busy ? "Finding you" : "Use my location"}</Button>
      <p className="mt-3 text-smoke">Delivery times are measured from {draft.lat ? "your location" : "the centre of the city unless you share your location"}.</p>
    </fieldset>
  );
}
export function BudgetField({ draft, set }: Props) {
  return (
    <fieldset><legend className="heading mb-2 text-2xl">Your usual budget</legend><p className="mb-4 text-smoke">Genie asks a second time before it goes over.</p>
      <div className="flex flex-wrap items-center gap-2">{[300, 500, 1000].map((b) => <button key={b} type="button" aria-pressed={draft.budget === b} onClick={() => set({ ...draft, budget: b })} className={cn("figure rounded-full border-[1.5px] px-4 py-2 text-lg", draft.budget === b ? "border-burnt bg-burnt text-malai" : "border-crust bg-paper hover:border-burnt")}>₹{b}</button>)}
        <label className="flex items-center gap-2"><span className="sr-only">Budget in rupees</span><span aria-hidden>₹</span><input type="number" min={50} max={100000} value={draft.budget ?? ""} onChange={(e) => set({ ...draft, budget: e.target.value ? Math.max(1, Math.round(+e.target.value)) : null })} placeholder="Any" className="field w-28" /></label>
      </div>
    </fieldset>
  );
}
