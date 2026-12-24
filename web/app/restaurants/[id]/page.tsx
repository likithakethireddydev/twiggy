"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DishImage, Rating, Spice, VegMark } from "@/components/food";
import { Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ApiError, changeCart, useApi, useCart, type MenuDish, type Restaurant } from "@/lib/api";
import { allergenName, baseName, cn, rupees, variant } from "@/lib/utils";

interface Menu { restaurant: Restaurant & { delivers_to_you: boolean }; dishes: MenuDish[] }

function Stepper({ dish, disabled }: { dish: MenuDish; disabled: boolean }) {
  const { data: cart } = useCart();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [swap, setSwap] = useState(false);
  const count = cart?.items.find((i) => i.dish_id === dish.id)?.quantity ?? 0;
  async function change(quantity: number, replace_cart = false) {
    setBusy(true);
    try { await changeCart({ dish_id: dish.id, quantity, mode: "set", replace_cart }); setSwap(false); }
    catch (e) { if (e instanceof ApiError && e.code === "DIFFERENT_RESTAURANT") setSwap(true); else toast((e as Error).message, "bad"); }
    finally { setBusy(false); }
  }
  return (
    <>
      {count ? (
        <div className="flex h-10 items-center rounded-[10px] bg-burnt text-malai"><button type="button" disabled={busy} onClick={() => change(count - 1)} aria-label={`One less ${dish.name}, ${rupees(dish.price)}`} className="grid size-10 place-items-center"><Minus size={17} /></button><span className="figure min-w-5 text-center text-lg" aria-live="polite">{count}</span><button type="button" disabled={busy || count >= 20} onClick={() => change(count + 1)} aria-label={`One more ${dish.name}, ${rupees(dish.price)}`} className="grid size-10 place-items-center"><Plus size={17} /></button></div>
      ) : <Button size="sm" variant="outline" className="h-10 w-20" disabled={busy || disabled} onClick={() => change(1)} aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}>Add</Button>}
      <Dialog open={swap} onOpenChange={setSwap}><DialogContent title="Start a new cart?" description={`Your cart has dishes from ${cart?.restaurant?.name}. One order comes from one restaurant.`}><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setSwap(false)}>Keep my cart</Button><Button onClick={() => change(1, true)}>Start new cart</Button></div></DialogContent></Dialog>
    </>
  );
}

function Details({ dish }: { dish: MenuDish }) {
  return (
    <DialogContent title={dish.name}>
      <div className="-mx-6 mt-4 bg-turmeric/35"><DishImage name={dish.name} size={600} className="mx-auto h-56" /></div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 [&_dd]:mt-0.5 [&_dd]:text-lg [&_dd]:font-semibold [&_dt]:text-smoke">
        <div><dt>Price</dt><dd className="figure">{rupees(dish.price)}</dd></div><div><dt>Arrives in about</dt><dd className="figure">{dish.eta_minutes} min</dd></div>
        <div><dt>Spice</dt><dd><Spice level={dish.spice_level} /></dd></div><div><dt>Cooking time</dt><dd className="figure">{dish.prep_minutes} min</dd></div>
        <div><dt>Type</dt><dd className="flex items-center gap-2"><VegMark type={dish.veg_type} />{dish.veg_type === "veg" ? "Vegetarian" : dish.veg_type === "egg" ? "Contains egg" : "Non-vegetarian"}</dd></div><div><dt>Jain-friendly</dt><dd>{dish.jain_friendly ? "Yes" : "No"}</dd></div>
        <div className="col-span-2"><dt>Allergens listed by the restaurant</dt><dd>{dish.allergens.length ? dish.allergens.map(allergenName).join(", ") : "None"}</dd></div>
      </dl>
      {dish.conflicts.length > 0 && <p className="mt-5 rounded-lg bg-chilliwash p-3 font-medium text-chilli">Not for you: {dish.conflicts.join(". ")}.</p>}
    </DialogContent>
  );
}

function MenuView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<Menu>(`/restaurants/${id}`);
  const { data: cart } = useCart();
  const [showAll, setShowAll] = useState(false);
  // Menus list the same dish in several sizes. Group them, so the page shows dishes rather than rows.
  const groups = useMemo(() => {
    const map = new Map<string, MenuDish[]>();
    for (const d of data?.dishes ?? []) if (showAll || d.safe_for_you) map.set(baseName(d.name), [...(map.get(baseName(d.name)) ?? []), d]);
    return [...map].map(([name, list]) => ({ name, list: list.sort((a, b) => Number(b.safe_for_you) - Number(a.safe_for_you) || b.rating - a.rating) })).sort((a, b) => Number(b.list[0]!.safe_for_you) - Number(a.list[0]!.safe_for_you));
  }, [data, showAll]);
  useEffect(() => { if (data && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "center" }); }, [data]);
  if (error) return <div className="py-20"><h1 className="heading text-3xl">{error.message}</h1><Button asChild className="mt-6"><Link href="/restaurants">Back to restaurants</Link></Button></div>;
  if (!data) return <div className="h-96 animate-pulse rounded-3xl bg-crust/50" aria-busy="true" />;
  const r = data.restaurant, hidden = data.dishes.filter((d) => !d.safe_for_you).length, blocked = !r.is_open || !r.delivers_to_you;
  return (
    <>
      <Link href="/restaurants" className="inline-flex items-center gap-1.5 font-semibold text-burnt"><ArrowLeft size={18} />All restaurants</Link>
      <header className="relative mt-4 overflow-hidden rounded-3xl bg-burnt p-7 text-malai max-sm:pb-44 sm:p-10">
        <h1 className="display relative z-10 text-[clamp(2.4rem,6vw,4.5rem)]">{r.name}</h1>
        <p className="relative z-10 mt-3 text-lg sm:max-w-[60%]">{r.description || r.cuisine}</p>
        <p className="relative z-10 mt-5 flex flex-wrap gap-x-5 gap-y-1 text-lg font-semibold"><Rating value={r.rating} /><span className="figure">{r.distance_km} km away</span><span className="figure">Open {r.open_hours.replace("-", " to ")}</span></p>
        {groups[0] && <DishImage name={groups[0].name} size={600} priority className="absolute -bottom-14 -right-6 h-60 w-auto sm:bottom-auto sm:right-2 sm:top-1/2 sm:h-[125%] sm:-translate-y-1/2" />}
      </header>
      {blocked && <p role="status" className="mt-5 rounded-xl bg-chilliwash p-4 font-semibold text-chilli">{!r.is_open ? `${r.name} is closed and can't take orders.` : `${r.name} is in ${r.city} and can't deliver to you.`}</p>}
      {hidden > 0 && <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-leafwash p-4 text-leaf"><p className="font-medium">{showAll ? "Dishes you can't have are marked and can't be added." : `${hidden} ${hidden === 1 ? "dish is" : "dishes are"} hidden because ${hidden === 1 ? "it doesn't" : "they don't"} fit your profile.`}</p><button type="button" onClick={() => setShowAll(!showAll)} className="font-bold underline underline-offset-4">{showAll ? "Hide them" : "Show them"}</button></div>}
      <div className="mt-4 divide-y divide-crust">
        {groups.map(({ name, list }) => (
          <section key={name} className="grid gap-x-10 gap-y-4 py-9 md:grid-cols-[15rem_1fr]" aria-label={name}>
            <div className="flex items-center gap-4 md:block"><DishImage name={name} size={480} className={cn("w-32 md:w-full", !list[0]!.safe_for_you && "opacity-50 grayscale")} /><h2 className="heading text-2xl md:mt-3">{name}</h2></div>
            <ul className="divide-y divide-crust/70 self-center">
              {list.map((d) => (
                <li key={d.id} id={d.id} className="flex scroll-mt-24 items-center gap-3 py-3 target:bg-turmeric/20 sm:gap-5">
                  <VegMark type={d.veg_type} />
                  <Dialog><DialogTrigger className="min-w-0 flex-1 text-left"><span className="block font-bold underline decoration-crust decoration-2 underline-offset-4 hover:decoration-burnt">{variant(d.name)}</span>{d.safe_for_you ? <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-smoke"><Rating value={d.rating} /><Spice level={d.spice_level} /><span className="figure">{d.eta_minutes} min</span></span> : <span className="block text-chilli">{d.conflicts.map((c) => c.replace(`${d.name} `, "").replace(/^./, (x) => x.toUpperCase())).join(". ")}</span>}</DialogTrigger><Details dish={d} /></Dialog>
                  <span className="figure text-xl">{rupees(d.price)}</span>
                  {d.safe_for_you ? <Stepper dish={d} disabled={blocked} /> : <span className="w-20 text-center font-semibold text-smoke">Not for you</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="py-16 text-center text-lg text-smoke">Nothing here fits your profile.</p>}
      </div>
      {!!cart?.item_count && cart.restaurant?.id === r.id && <div className="sticky bottom-16 z-30 flex justify-center pb-3 sm:bottom-4"><Button asChild size="lg" variant="dark" className="shadow-lift"><Link href="/cart">View cart<span className="figure">{rupees(cart.total)}</span></Link></Button></div>}
    </>
  );
}
export default function RestaurantPage() { return <Page className="max-w-5xl"><MenuView /></Page>; }
