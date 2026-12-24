"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bike, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { DishImage, Rating, VegMark } from "@/components/food";
import { Empty, Page } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useApi, useMe, type Search as Result, type Suggestions } from "@/lib/api";
import { cn, CUISINES, CUISINE_DISH, DIET_LABEL, rupees } from "@/lib/utils";

const TINT: Record<string, string> = { "South Indian": "bg-[#dfe6c4]", "North Indian": "bg-[#f8d5a8]", Chinese: "bg-[#efc7b2]", Biryani: "bg-[#f6d98c]", "Street Food": "bg-[#f3cba2]", Healthy: "bg-[#cfe0c8]", Seafood: "bg-[#f4c4a8]", Desserts: "bg-[#f3dcc4]" };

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
  const Choice = ({ name, label, options }: { name: string; label: string; options: [string, string][] }) => (
    <fieldset className="mt-6"><legend className="mb-2.5 text-lg font-bold">{label}</legend><div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={params.get(name) === v} onClick={() => set({ [name]: params.get(name) === v ? null : v })} className={cn("rounded-full border-[1.5px] px-4 py-2 font-semibold", params.get(name) === v ? "border-burnt bg-burnt text-malai" : "border-crust bg-white hover:border-burnt")}>{l}</button>)}</div></fieldset>
  );
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div><h1 className="display text-[clamp(2.4rem,5.5vw,4rem)]">Eating in {me?.city}</h1><p className="mt-3 text-lg text-smoke">{me?.diet === "nonveg" && !me.allergens.length ? "Showing every dish." : <>Only dishes that fit you{me && me.diet !== "nonveg" ? `: ${DIET_LABEL[me.diet].toLowerCase()}` : ""}{me?.allergens.length ? `, no ${me.allergens.join(", ").replaceAll("_", " ")}` : ""}.</>} <Link href="/profile" className="font-semibold text-burnt underline underline-offset-4">Change</Link></p></div>
        <div className="flex w-full gap-2 md:w-auto">
          <label className="relative flex-1 md:w-80"><span className="sr-only">Search dishes or restaurants</span><Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-smoke" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Dish or restaurant" className="field h-11 pl-11" /></label>
          <Dialog><DialogTrigger asChild><Button variant="outline"><SlidersHorizontal size={18} />Filters{active > 0 && ` (${active})`}</Button></DialogTrigger>
            <DialogContent title="Filters" side="right">
              <Choice name="max_price" label="Dish price" options={[["150", "Under ₹150"], ["300", "Under ₹300"], ["450", "Under ₹450"]]} /><Choice name="max_eta_minutes" label="Delivery time" options={[["25", "25 min"], ["35", "35 min"], ["45", "45 min"]]} /><Choice name="min_rating" label="Restaurant rating" options={[["4", "4.0 and up"], ["4.5", "4.5 and up"]]} /><Choice name="min_spice" label="Spice" options={[["3", "Spicy"], ["4", "Very spicy"]]} /><Choice name="avoid_allergens" label="Leave out for now" options={[["dairy", "Dairy"], ["gluten", "Gluten"], ["peanut,tree_nut", "All nuts"], ["soy", "Soy"]]} /><Choice name="sort" label="Order by" options={[["rating", "Rating"], ["price", "Price"], ["eta", "Fastest"]]} />
              <Button variant="ghost" className="mt-8 self-start" onClick={() => router.replace(path)}>Clear filters</Button>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="-mx-4 mt-7 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {CUISINES.map((c) => <button key={c} type="button" aria-pressed={cuisine === c} onClick={() => set({ cuisine: cuisine === c ? null : c })} className={cn("flex shrink-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 font-semibold transition-colors", cuisine === c ? "bg-charcoal text-malai" : "bg-crust/60 hover:bg-crust")}><DishImage name={CUISINE_DISH[c]!} size={40} className="size-9" />{c}</button>)}
      </div>

      {browsing && !!ideas?.picks.length && (
        <section className="mt-8 rounded-3xl bg-burnt p-6 text-malai sm:p-8" aria-labelledby="ideas">
          <div className="flex flex-wrap items-center justify-between gap-4"><h2 id="ideas" className="heading text-2xl sm:text-3xl">{ideas.reason}</h2><Button asChild variant="cream"><Link href="/genie"><Sparkles size={18} />Ask Genie</Link></Button></div>
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">{ideas.picks.map(({ dish, restaurant }) => <li key={dish.id}><Link href={`/restaurants/${restaurant.id}#${dish.id}`} className="group block"><DishImage name={dish.name} className="mx-auto aspect-square w-40 transition-transform duration-300 group-hover:scale-105" /><span className="mt-1 block text-lg font-bold leading-tight group-hover:underline">{dish.name}</span><span className="text-malai/85">{restaurant.name}, <span className="figure">{rupees(dish.price)}</span></span></Link></li>)}</ul>
        </section>
      )}

      {error ? <p role="alert" className="py-20 text-center text-chilli">{error.message}</p> : !data || isLoading && !data ? <div className="grid gap-5 py-10 md:grid-cols-2" aria-busy="true">{[1, 2, 3, 4].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-crust/50" />)}</div>
        : data.results.length ? (
          <ul className="mt-10 grid gap-x-6 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
            {data.results.map((r) => (
              <li key={r.id}>
                <Link href={`/restaurants/${r.id}`} className={cn("group relative flex h-full flex-col rounded-2xl pt-1 transition-shadow duration-300 hover:shadow-lift", TINT[r.cuisine], !r.is_open && "opacity-60 saturate-50")}>
                  <div className="flex h-36 items-start justify-between pl-5 pt-4"><div className="max-w-[52%]"><h2 className="heading text-2xl">{r.name}</h2><p className="mt-1.5">{r.cuisine}</p></div><DishImage name={r.dishes[0]!.name} size={360} className="-mr-1 -mt-10 aspect-square w-[46%] transition-transform duration-500 ease-out group-hover:-translate-y-1.5 group-hover:rotate-3" /></div>
                  <div className="m-1.5 mt-2 flex flex-1 flex-col rounded-xl bg-paper p-4">
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold"><Rating value={r.rating} /><span className="figure inline-flex items-center gap-1.5"><Bike size={17} aria-hidden />{Math.min(...r.dishes.map((d) => d.eta_minutes))} min</span><span className="text-smoke">{r.distance_km} km</span>{!r.is_open && <span className="text-chilli">Closed</span>}</p>
                    <ul className="mt-3 space-y-1.5">{r.dishes.slice(0, 2).map((d) => <li key={d.id} className="flex items-center gap-2"><VegMark type={d.veg_type} /><span className="truncate">{d.name}</span><span className="figure ml-auto">{rupees(d.price)}</span></li>)}</ul>
                    <p className="mt-auto pt-3 text-smoke">{r.matching_dish_count} {r.matching_dish_count === 1 ? "dish" : "dishes"} for you</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty dish="pani-puri" title="Nothing matches that"><p className="max-w-md text-smoke">{data.withheld.dish_count ? `There are ${data.withheld.dish_count} matching dishes in ${me?.city}, but each one ${data.withheld.reasons.join(" or ")}.` : `No open kitchen in ${me?.city} has it. Try another dish, or ask Genie for something close.`}</p><Button variant="outline" onClick={() => { setText(""); router.replace(path); }}>Clear search</Button></Empty>}
    </>
  );
}
export default function RestaurantsPage() { return <Page wide><Suspense><Discover /></Suspense></Page>; }
