"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DishPhoto, Rating, Spice, VegMark } from "@/components/food";
import { DragRow } from "@/components/drag-row";
import { Reveal } from "@/components/reveal";
import { Tilt } from "@/components/tilt";
import { Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { ApiError, changeCart, useApi, useCart, type MenuDish, type Restaurant } from "@/lib/api";
import { allergenName, baseName, cn, hasPhoto, rupees, slug, variant } from "@/lib/utils";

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
        <div className="flex h-10 items-center rounded-full bg-ember text-ivory"><button type="button" disabled={busy} onClick={() => change(count - 1)} aria-label={`One less ${dish.name}, ${rupees(dish.price)}`} className="grid size-10 place-items-center"><Minus size={17} /></button><span className="figure min-w-5 text-center text-lg" aria-live="polite">{count}</span><button type="button" disabled={busy || count >= 20} onClick={() => change(count + 1)} aria-label={`One more ${dish.name}, ${rupees(dish.price)}`} className="grid size-10 place-items-center"><Plus size={17} /></button></div>
      ) : <Button size="sm" variant="outline" className="h-10 w-20" disabled={busy || disabled} onClick={() => change(1)} aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}>Add</Button>}
      <Dialog open={swap} onOpenChange={setSwap}><DialogContent title="Start a new cart?" description={`Your cart has dishes from ${cart?.restaurant?.name}. One order comes from one restaurant.`}><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setSwap(false)}>Keep my cart</Button><Button onClick={() => change(1, true)}>Start new cart</Button></div></DialogContent></Dialog>
    </>
  );
}

function Details({ dish }: { dish: MenuDish }) {
  return (
    <DialogContent title={dish.name}>
      <div className="-order-1 -mx-6 -mt-6 mb-5 sm:-mx-7 sm:-mt-7"><DishPhoto name={dish.name} large className="h-64 w-full" /></div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 [&_dd]:mt-0.5 [&_dd]:text-lg [&_dd]:font-medium [&_dt]:text-muted">
        <div><dt>Price</dt><dd className="figure">{rupees(dish.price)}</dd></div><div><dt>Arrives in about</dt><dd className="figure">{dish.eta_minutes} min</dd></div>
        <div><dt>Spice</dt><dd><Spice level={dish.spice_level} /></dd></div><div><dt>Cooking time</dt><dd className="figure">{dish.prep_minutes} min</dd></div>
        <div><dt>Type</dt><dd className="flex items-center gap-2"><VegMark type={dish.veg_type} />{dish.veg_type === "veg" ? "Vegetarian" : dish.veg_type === "egg" ? "Contains egg" : "Non-vegetarian"}</dd></div><div><dt>Jain-friendly</dt><dd>{dish.jain_friendly ? "Yes" : "No"}</dd></div>
        <div className="col-span-2"><dt>Allergens listed by the restaurant</dt><dd>{dish.allergens.length ? dish.allergens.map(allergenName).join(", ") : "None"}</dd></div>
      </dl>
      {dish.conflicts.length > 0 && <p className="mt-5 rounded-lg bg-chilliwash p-3 font-medium text-chilli">Not for you: {dish.conflicts.join(". ")}.</p>}
    </DialogContent>
  );
}

/** The kitchen's best dish, drifting more slowly than the page. */
function Backdrop({ name }: { name: string }) {
  const { scrollY } = useScroll(), still = useReducedMotion();
  const y = useTransform(scrollY, [0, 700], [0, 190]), scale = useTransform(scrollY, [0, 700], [1.03, 1.14]);
  return <motion.div aria-hidden className="absolute inset-0" style={still ? undefined : { y, scale }}><DishPhoto name={name} large eager className="size-full" /></motion.div>;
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
  const shot = groups.filter((g) => hasPhoto(g.name)), face = (shot[1] ?? shot[0] ?? groups[0])?.name ?? ""; // not the dish right below it
  const [at, setAt] = useState("");
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) setAt(e.target.id); }, { rootMargin: "-25% 0px -60% 0px" });
    document.querySelectorAll("[data-dish]").forEach((el) => watch.observe(el)); return () => watch.disconnect();
  }, [groups]);
  if (error) return <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8"><h1 className="heading text-3xl">{error.message}</h1><Button asChild className="mt-6"><Link href="/restaurants">Back to restaurants</Link></Button></div>;
  if (!data) return <div className="h-[34rem] animate-pulse bg-raised" aria-busy="true" />;
  const r = data.restaurant, hidden = data.dishes.filter((d) => !d.safe_for_you).length, blocked = !r.is_open || !r.delivers_to_you;
  return (
    <>
      <header className="grain relative flex min-h-[min(34rem,72svh)] flex-col justify-end overflow-hidden">
        <Backdrop name={face} />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ground via-ground/45 to-ground/20" /><div aria-hidden className="absolute inset-0 bg-gradient-to-r from-ground/80 to-transparent" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-8 pt-6 sm:px-8"><Link href="/restaurants" className="inline-flex items-center gap-1.5 text-ivory/85 hover:text-brass"><ArrowLeft size={18} />All restaurants</Link>
          <h1 className="display mt-24 text-[clamp(2.8rem,7vw,5.6rem)]">{r.name}</h1><p className="mt-3 max-w-[52ch] text-lg text-ivory/85">{r.description || r.cuisine}</p>
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-lg"><Rating value={r.rating} /><span>{r.cuisine}</span><span className="figure">{r.distance_km} km away</span><span className="figure">Open {r.open_hours.replace("-", " to ")}</span></p></div>
      </header>
      {groups.length > 2 && <nav aria-label="Dishes on this menu" className="sticky top-[4.25rem] z-30 border-b border-line bg-ground/90 backdrop-blur-lg"><div className="mx-auto max-w-6xl"><DragRow label="Jump to a dish" arrows={false} className="gap-1 px-2 py-2 sm:px-6">{groups.map(({ name }) => <li key={name} className="shrink-0"><a href={`#${slug(name)}`} draggable={false} className={cn("block rounded-full px-3.5 py-1.5 transition-colors", at === slug(name) ? "bg-ivory text-coal" : "text-muted hover:text-ink")}>{name}</a></li>)}</DragRow></div></nav>}
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
      {blocked && <p role="status" className="mt-5 rounded-xl bg-chilliwash p-4 font-medium text-chilli">{!r.is_open ? `${r.name} is closed and can't take orders.` : `${r.name} is in ${r.city} and can't deliver to you.`}</p>}
      {hidden > 0 && <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-leafwash p-4 text-leaf"><p className="font-medium">{showAll ? "Dishes you can't have are marked and can't be added." : `${hidden} ${hidden === 1 ? "dish is" : "dishes are"} hidden because ${hidden === 1 ? "it doesn't" : "they don't"} fit your profile.`}</p><button type="button" onClick={() => setShowAll(!showAll)} className="font-medium underline underline-offset-4">{showAll ? "Hide them" : "Show them"}</button></div>}
      <div className="mt-6">
        {groups.map(({ name, list }) => (
          <section key={name} id={slug(name)} data-dish className="grid scroll-mt-32 gap-x-12 gap-y-5 border-b border-line py-10 last:border-0 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" aria-label={name}>
            <Tilt max={4} className="overflow-hidden rounded-xl"><Reveal><DishPhoto name={name} large className={cn("aspect-[16/10] w-full", !list[0]!.safe_for_you && "opacity-45 grayscale")} /></Reveal></Tilt>
            <div className="self-center"><h2 className="heading mb-3 text-[clamp(1.8rem,2.8vw,2.4rem)]">{name}</h2>
            <ul className="divide-y divide-line">
              {list.map((d) => (
                <li key={d.id} id={d.id} className="flex scroll-mt-24 items-center gap-3 py-3 target:bg-brass/20 sm:gap-5">
                  <VegMark type={d.veg_type} />
                  <Dialog><DialogTrigger className="min-w-0 flex-1 text-left"><span className="block font-medium underline decoration-line decoration-2 underline-offset-4 hover:decoration-brass">{variant(d.name)}</span>{d.safe_for_you ? <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-muted"><Rating value={d.rating} /><Spice level={d.spice_level} /><span className="figure">{d.eta_minutes} min</span></span> : <span className="block text-chilli">{d.conflicts.map((c) => c.replace(`${d.name} `, "").replace(/^./, (x) => x.toUpperCase())).join(". ")}</span>}</DialogTrigger><Details dish={d} /></Dialog>
                  <span className="figure text-xl">{rupees(d.price)}</span>
                  {d.safe_for_you ? <Stepper dish={d} disabled={blocked} /> : <span className="w-20 text-center font-medium text-muted">Not for you</span>}
                </li>
              ))}
            </ul></div>
          </section>
        ))}
        {!groups.length && <p className="py-16 text-center text-lg text-muted">Nothing here fits your profile.</p>}
      </div>
      {!!cart?.item_count && cart.restaurant?.id === r.id && <div className="sticky bottom-16 z-30 flex justify-center pb-3 sm:bottom-4"><Button asChild size="lg" variant="ivory" className="shadow-lift"><Link href="/cart">View cart<span className="figure">{rupees(cart.total)}</span></Link></Button></div>}
      </div>
    </>
  );
}
export default function RestaurantPage() { return <Page flush><MenuView /></Page>; }
