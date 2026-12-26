"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { Suspense, useEffect, useMemo, useState } from "react";
import { DragRow } from "@/components/drag-row";
import { DishPhoto, Rating, VegMark } from "@/components/food";
import { Empty, Page } from "@/components/shell";
import { Reveal } from "@/components/reveal";
import { Tilt } from "@/components/tilt";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/toast";
import { ApiError, changeCart, useApi, useMe, type Search as Result, type Suggestions } from "@/lib/api";
import { cn, CUISINE, CUISINES, DIET_LABEL, hasPhoto, rupees, slug } from "@/lib/utils";


/** Something they've ordered before. It goes through the same checks as any other dish. */
function Usual({ usual: u }: { usual: Suggestions["usuals"][number] }) {
  const toast = useToast(), router = useRouter(), [busy, setBusy] = useState(false), [swap, setSwap] = useState(false);
  async function again(replace_cart = false) {
    setBusy(true);
    try { await changeCart({ dish_id: u.dish_id, quantity: 1, replace_cart }); router.push("/cart"); }
    catch (e) { if (e instanceof ApiError && e.code === "DIFFERENT_RESTAURANT") setSwap(true); else toast((e as Error).message, "bad"); }
    finally { setBusy(false); }
  }
  return (
    <li className="flex items-center gap-4 rounded-xl border border-line bg-surface p-3">
      <Link href={`/restaurants/${u.restaurant_id}#${u.dish_id}`} className="flex min-w-0 flex-1 items-center gap-4 hover:text-brass"><DishPhoto name={u.dish_name} className="size-16 shrink-0 rounded-lg" /><span className="min-w-0"><span className="block font-medium leading-tight">{u.dish_name}</span><span className="block truncate text-muted">{u.restaurant_name}, ordered {u.times === 1 ? "once" : `${u.times} times`}</span></span></Link>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => again()} aria-label={`Order ${u.dish_name} from ${u.restaurant_name} again`}>Add</Button>
      <Dialog open={swap} onOpenChange={setSwap}><DialogContent title="Start a new cart?" description="Your cart has dishes from another restaurant. One order comes from one restaurant."><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setSwap(false)}>Keep my cart</Button><Button disabled={busy} onClick={() => again(true)}>Start new cart</Button></div></DialogContent></Dialog>
    </li>
  );
}
function Discover() {
  const { data: me } = useMe();
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const [text, setText] = useState(params.get("query") ?? "");
  const set = (changes: Record<string, string | null>) => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(changes)) if (v) p.set(k, v); else p.delete(k); router.replace(`${path}?${p}`, { scroll: false }); };
  useEffect(() => { const t = setTimeout(() => { if (text !== (params.get("query") ?? "")) set({ query: text || null }); }, 300); return () => clearTimeout(t); /* eslint-disable-line */ }, [text]);
  const q = new URLSearchParams(params); q.set("limit", "20"); q.set("include_closed", "true");
  const { data, error, isLoading } = useApi<Result>(`/restaurants?${q}`);
  const { data: ideas } = useApi<Suggestions>("/suggestions");
  const active = ["max_price", "min_rating", "max_eta_minutes", "min_spice", "sort", "avoid_allergens"].filter((k) => params.get(k)).length;
  const cuisine = params.get("cuisine");
  const browsing = !text && !cuisine && !active;
  // Every card shows a dish this kitchen really has for you. Where it can, a different one from its neighbours.
  const cover = useMemo(() => {
    const seen = new Map<string, number>(), out = new Map<string, string>();
    for (const r of data?.results ?? []) { const best = [...r.dishes].sort((a, b) => Number(hasPhoto(b.name)) - Number(hasPhoto(a.name)) || (seen.get(slug(a.name)) ?? 0) - (seen.get(slug(b.name)) ?? 0))[0]; if (best) { seen.set(slug(best.name), (seen.get(slug(best.name)) ?? 0) + 1); out.set(r.id, best.name); } }
    return out;
  }, [data]);
  const Choice = ({ name, label, options }: { name: string; label: string; options: [string, string][] }) => (
    <fieldset className="mt-6"><legend className="mb-2.5 text-lg font-medium">{label}</legend><div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={params.get(name) === v} onClick={() => set({ [name]: params.get(name) === v ? null : v })} className={cn("rounded-full border px-4 py-2 font-medium", params.get(name) === v ? "border-brass bg-ember text-ivory" : "border-line hover:border-brass")}>{l}</button>)}</div></fieldset>
  );
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div><h1 className="display text-[clamp(2.2rem,4.2vw,3.4rem)]">Eating in {me?.city}</h1><p className="mt-3 text-lg text-muted">{me?.diet === "nonveg" && !me.allergens.length ? "Showing every dish." : <>Only dishes that fit you{me && me.diet !== "nonveg" ? `: ${DIET_LABEL[me.diet].toLowerCase()}` : ""}{me?.allergens.length ? `, no ${me.allergens.join(", ").replaceAll("_", " ")}` : ""}.</>} <Link href="/profile" className="text-brass underline underline-offset-4">Change</Link></p></div>
        <div className="flex w-full gap-2 md:w-auto">
          <label className="relative flex-1 md:w-80"><span className="sr-only">Search dishes or restaurants</span><Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Dish or restaurant" className="field h-11 pl-11" /></label>
          <Dialog><DialogTrigger asChild><Button variant="outline"><SlidersHorizontal size={18} />Filters{active > 0 && ` (${active})`}</Button></DialogTrigger>
            <DialogContent title="Filters" side="right">
              <Choice name="max_price" label="Dish price" options={[["150", "Under ₹150"], ["300", "Under ₹300"], ["450", "Under ₹450"]]} /><Choice name="max_eta_minutes" label="Delivery time" options={[["25", "25 min"], ["35", "35 min"], ["45", "45 min"]]} /><Choice name="min_rating" label="Restaurant rating" options={[["4", "4.0 and up"], ["4.5", "4.5 and up"]]} /><Choice name="min_spice" label="Spice" options={[["3", "Spicy"], ["4", "Very spicy"]]} /><Choice name="avoid_allergens" label="Leave out for now" options={[["dairy", "Dairy"], ["gluten", "Gluten"], ["peanut,tree_nut", "All nuts"], ["soy", "Soy"]]} /><Choice name="sort" label="Order by" options={[["rating", "Rating"], ["price", "Price"], ["eta", "Fastest"]]} />
              <Button variant="ghost" className="mt-8 self-start" onClick={() => router.replace(path)}>Clear filters</Button>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="-mx-4 mt-9 sm:-mx-8"><DragRow label="Cuisines" arrows={false} className="gap-3 px-4 pb-2 sm:px-8">
        {CUISINES.map((c) => { const on = cuisine === c; return <li key={c} className={cn("shrink-0 transition-[width] duration-500 ease-(--ease-pour)", on ? "w-60" : "w-36 lg:w-[calc((88rem-4rem-5.25rem)/8)] lg:min-w-32 lg:max-w-[calc((100vw-9.250rem)/8)]")}><button type="button" aria-pressed={on} onClick={() => set({ cuisine: on ? null : c })} className={cn("group relative block h-44 w-full overflow-hidden rounded-xl text-left ring-inset transition-opacity", cuisine && !on && "opacity-55 hover:opacity-100")}><DishPhoto name={CUISINE[c]!.dish} className="size-full transition-transform duration-700 ease-(--ease-pour) group-hover:scale-110" /><span aria-hidden className="absolute inset-0 bg-gradient-to-t from-coal/95 via-coal/20 to-transparent" /><span className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2 text-lg leading-tight">{c}{on && <X size={18} className="mb-0.5 shrink-0" />}</span>{on && <span aria-hidden className="absolute inset-0 rounded-xl border-2 border-brass" />}</button></li>; })}
      </DragRow></div>

      {browsing && !!ideas?.usuals.length && (
        <section className="mt-14" aria-labelledby="usuals">
          <h2 id="usuals" className="heading text-[clamp(1.7rem,2.6vw,2.3rem)]">Order it again</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">{ideas.usuals.map((u) => <Usual key={u.dish_id} usual={u} />)}</ul>
        </section>
      )}
      {browsing && !!ideas?.picks.length && (
        <section className="mt-14" aria-labelledby="ideas">
          <div className="flex flex-wrap items-end justify-between gap-4"><h2 id="ideas" className="heading text-[clamp(1.7rem,2.6vw,2.3rem)]">{ideas.reason}</h2><Link href="/genie" className="text-brass underline underline-offset-4">Ask Genie for something else</Link></div>
          <ul className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">{ideas.picks.map(({ dish, restaurant }) => <li key={dish.id}><Tilt className="h-full overflow-hidden rounded-xl bg-surface"><Link href={`/restaurants/${restaurant.id}#${dish.id}`} className="block"><DishPhoto name={dish.name} frame="card" className="aspect-[4/3] w-full" /><span className="block p-4"><span className="heading block text-[1.3rem] leading-tight">{dish.name}</span><span className="mt-1.5 flex justify-between gap-2 text-muted"><span className="truncate">{restaurant.name}</span><span className="figure text-ink">{rupees(dish.price)}</span></span></span></Link></Tilt></li>)}</ul>
        </section>
      )}

      {error ? <p role="alert" className="py-20 text-center text-chilli">{error.message}</p> : !data || isLoading && !data ? <div className="grid gap-5 py-10 md:grid-cols-2" aria-busy="true">{[1, 2, 3, 4].map((i) => <div key={i} className="h-48 animate-pulse rounded-xl bg-raised" />)}</div>
        : data.results.length ? (
          <>
            <h2 className="heading mb-5 mt-14 text-[clamp(1.7rem,2.6vw,2.3rem)]">{cuisine ?? "All kitchens"} <span className="figure text-lg text-muted">{data.total_restaurants}</span></h2>
            <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              <AnimatePresence mode="popLayout" initial={false}>
                {data.results.map((r) => { const face = cover.get(r.id) ?? r.cuisine, from = Math.min(...r.dishes.map((d) => d.price)); return (
                  <motion.li key={r.id} layout="position" layoutDependency={data} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .3 }}>
                    <Link href={`/restaurants/${r.id}`} className="group block">
                      <Tilt max={4} className="overflow-hidden rounded-xl"><Reveal><DishPhoto name={face} frame="card" className={cn("aspect-[4/3] w-full transition-transform duration-[900ms] ease-(--ease-pour) group-hover:scale-[1.04]", !r.is_open && "opacity-45 grayscale")} /></Reveal>{!r.is_open && <span className="absolute left-4 top-4 rounded-full bg-coal/90 px-3 py-1">Closed now</span>}</Tilt>
                      <div className="mt-4 flex items-baseline justify-between gap-4"><h3 className="heading truncate text-[1.6rem] group-hover:text-brass">{r.name}</h3><Rating value={r.rating} className="text-lg" /></div>
                      <p className="mt-1 flex justify-between gap-4 text-ivory/85"><span>{r.cuisine}</span><span className="figure">{Math.min(...r.dishes.map((d) => d.eta_minutes))} min</span></p>
                      <p className="mt-0.5 flex justify-between gap-4 text-muted"><span>{r.matching_dish_count} {r.matching_dish_count === 1 ? "option" : "options"} for you</span><span className="figure">from {rupees(from)}</span></p>
                    </Link>
                  </motion.li>); })}
              </AnimatePresence>
            </ul>
            <p className="mt-10 text-muted">Photos show a dish each place serves, not the restaurant's own plate.</p>
          </>
        ) : <Empty dish="pani-puri" title="Nothing matches that"><p className="max-w-md text-muted">{data.withheld.dish_count ? `There are ${data.withheld.dish_count} matching dishes in ${me?.city}, but each one ${data.withheld.reasons.join(" or ")}.` : `No open kitchen in ${me?.city} has it. Try another dish, or ask Genie for something close.`}</p><Button variant="outline" onClick={() => { setText(""); router.replace(path); }}>Clear search</Button></Empty>}
    </>
  );
}
export default function RestaurantsPage() { return <Page wide scene="dining-room"><Suspense><Discover /></Suspense></Page>; }
