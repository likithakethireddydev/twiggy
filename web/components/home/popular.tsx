"use client";
import Link from "next/link";
import { useApi, useMe, type Suggestions } from "@/lib/api";
import { hasPhoto, rupees } from "@/lib/utils";
import { DragRow } from "../drag-row";
import { DishPhoto, Rating, VegMark } from "../food";
import { Tilt } from "../tilt";

interface Window { id: string; name: string; city: string; cuisine: string; rating: number; dish: string; price: number; veg_type: string }
/** Real restaurants from the database. Signed in, it becomes picks that fit your diet, budget and the hour. */
export function Popular() {
  const { data: me } = useMe();
  const { data: shop } = useApi<Window[]>("/showcase");
  const { data: mine } = useApi<Suggestions>(me?.onboarded ? "/suggestions" : null);
  const cards: Window[] = mine?.picks.length ? mine.picks.map(({ dish, restaurant }) => ({ id: restaurant.id, name: restaurant.name, city: me!.city, cuisine: "", rating: dish.rating, dish: dish.name, price: dish.price, veg_type: dish.veg_type })) : [...(shop ?? [])].sort((a, b) => Number(hasPhoto(b.dish)) - Number(hasPhoto(a.dish)));
  if (!cards.length) return null;
  return (
    <section aria-labelledby="popular" className="relative overflow-hidden bg-coal py-24 lg:py-32">
      <div className="mx-auto max-w-[88rem] px-4 sm:px-8"><h2 id="popular" className="display max-w-[16ch] text-[clamp(2.4rem,4.6vw,4.2rem)]">{mine?.picks.length ? mine.reason : "Open now, and well liked"}</h2><p className="mt-4 max-w-[48ch] text-lg text-muted">{mine?.picks.length ? `Picked for you in ${me!.city}, inside your diet and budget.` : "The best rated open kitchens in each city, with the dish people score highest."}</p></div>
      <div className="mx-auto mt-10 max-w-[88rem] sm:px-8"><DragRow label="Restaurants" className="gap-5 px-4 pb-4 pt-2 sm:px-0">
        {cards.map((r) => <li key={r.id + r.dish} className="w-[17.5rem] shrink-0 sm:w-[20rem]"><Tilt className="overflow-hidden rounded-xl bg-surface"><Link href={`/restaurants/${r.id}`} draggable={false} className="block"><DishPhoto name={r.dish} frame="card" className="aspect-[4/3] w-full" /><span className="block p-5"><span className="flex items-center justify-between text-muted"><span>{r.city}</span><Rating value={r.rating} className="text-ink" /></span><span className="heading mt-1 block truncate text-[1.6rem]">{r.name}</span><span className="mt-2 flex items-center gap-2"><VegMark type={r.veg_type} /><span className="truncate">{r.dish}</span><span className="figure ml-auto">{rupees(r.price)}</span></span></span></Link></Tilt></li>)}
      </DragRow></div>
    </section>
  );
}
