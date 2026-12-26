"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DishPhoto, Rating } from "@/components/food";
import { MenuCard } from "@/components/menu-card";
import { DragRow } from "@/components/drag-row";
import { Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ApiError, changeCart, useApi, useCart, type MenuDish, type Restaurant } from "@/lib/api";
import { groupMenu } from "@/lib/menu";
import { isWide } from "@/lib/photos";
import { cn, hasPhoto, rupees } from "@/lib/utils";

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
      ) : <Button className="h-10 px-6" disabled={busy || disabled} onClick={() => change(1)} aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}>Add {rupees(dish.price)}</Button>}
      <Dialog open={swap} onOpenChange={setSwap}><DialogContent title="Start a new cart?" description={`Your cart has dishes from ${cart?.restaurant?.name}. One order comes from one restaurant.`}><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setSwap(false)}>Keep my cart</Button><Button onClick={() => change(1, true)}>Start new cart</Button></div></DialogContent></Dialog>
    </>
  );
}

/** The kitchen's best dish, drifting more slowly than the page. */
function Backdrop({ name }: { name: string }) {
  const { scrollY } = useScroll(), still = useReducedMotion();
  const y = useTransform(scrollY, [0, 700], [0, 190]), scale = useTransform(scrollY, [0, 700], [1.03, 1.14]);
  return <motion.div aria-hidden className="absolute inset-0" style={still ? undefined : { y, scale }}><DishPhoto name={name} frame="full" eager className="size-full" /></motion.div>;
}
function MenuView() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<Menu>(`/restaurants/${id}`);
  const { data: cart } = useCart();
  const [showAll, setShowAll] = useState(false);
  const inCart = cart?.items.map((i) => i.dish_id).join() ?? "";
  const all = useMemo(() => groupMenu(data?.dishes ?? [], inCart.split(",")), [data, inCart]);
  const groups = useMemo(() => all.filter((g) => showAll || g.safe), [all, showAll]);
  // A link can point at one exact dish (#D0382). Its card opens with that option picked.
  const [target, setTarget] = useState<string>();
  useEffect(() => {
    if (!data) return;
    const follow = () => {
      const id = decodeURIComponent(location.hash.slice(1)), g = id && groupMenu(data.dishes).find((x) => x.key === id || x.options.some((o) => o.ids.includes(id)));
      if (g) { setTarget(id); requestAnimationFrame(() => document.getElementById(g.key)?.scrollIntoView({ block: "start" })); }
    };
    follow(); addEventListener("hashchange", follow); return () => removeEventListener("hashchange", follow);
  }, [data]);
  const wide = groups.filter((g) => isWide(g.name)), face = (wide[1] ?? wide[0] ?? groups.find((g) => hasPhoto(g.name)) ?? groups[0])?.name ?? "";
  const [at, setAt] = useState("");
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting) setAt(e.target.id); }, { rootMargin: "-25% 0px -60% 0px" });
    document.querySelectorAll("[data-dish]").forEach((el) => watch.observe(el)); return () => watch.disconnect();
  }, [groups]);
  if (error) return <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8"><h1 className="heading text-3xl">{error.message}</h1><Button asChild className="mt-6"><Link href="/restaurants">Back to restaurants</Link></Button></div>;
  if (!data) return <div className="h-[34rem] animate-pulse bg-raised" aria-busy="true" />;
  const r = data.restaurant, hidden = all.filter((g) => !g.safe).length, blocked = !r.is_open || !r.delivers_to_you;
  return (
    <>
      <header className="grain relative flex min-h-[min(34rem,72svh)] flex-col justify-end overflow-hidden">
        <Backdrop name={face} />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ground via-ground/45 to-ground/20" /><div aria-hidden className="absolute inset-0 bg-gradient-to-r from-ground/80 to-transparent" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-8 pt-6 sm:px-8"><Link href="/restaurants" className="inline-flex items-center gap-1.5 text-ivory/85 hover:text-brass"><ArrowLeft size={18} />All restaurants</Link>
          <h1 className="display mt-24 text-[clamp(2.8rem,7vw,5.6rem)]">{r.name}</h1><p className="mt-3 max-w-[52ch] text-lg text-ivory/85">{r.description || r.cuisine}</p>
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-lg"><Rating value={r.rating} /><span>{r.cuisine}</span><span className="figure">{r.distance_km} km away</span><span className="figure">Open {r.open_hours.replace("-", " to ")}</span></p></div>
      </header>
      {groups.length > 2 && <nav aria-label="Dishes on this menu" className="sticky top-[4.25rem] z-30 border-b border-line bg-ground/90 backdrop-blur-lg"><div className="mx-auto max-w-6xl"><DragRow label="Jump to a dish" arrows={false} className="gap-1 px-2 py-2 sm:px-6">{groups.map(({ name, key }) => <li key={key} className="shrink-0"><a href={`#${key}`} draggable={false} className={cn("block rounded-full px-3.5 py-1.5 transition-colors", at === key ? "bg-ivory text-coal" : "text-muted hover:text-ink")}>{name}</a></li>)}</DragRow></div></nav>}
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
      {blocked && <p role="status" className="mt-5 rounded-xl bg-chilliwash p-4 font-medium text-chilli">{!r.is_open ? `${r.name} is closed and can't take orders.` : `${r.name} is in ${r.city} and can't deliver to you.`}</p>}
      {hidden > 0 && <div className="mt-7 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-leafwash p-4 text-leaf"><p className="font-medium">{showAll ? "Dishes you can't have are marked and can't be added." : `${hidden} ${hidden === 1 ? "dish is" : "dishes are"} hidden because ${hidden === 1 ? "it doesn't" : "they don't"} fit your profile.`}</p><button type="button" onClick={() => setShowAll(!showAll)} className="font-medium underline underline-offset-4">{showAll ? "Hide them" : "Show them"}</button></div>}
      <p className="mt-7 text-muted">Photos show the kind of dish. They aren't this restaurant's own.</p>
      <div className="mt-5 space-y-4 pb-10">
        {groups.map((g) => <MenuCard key={g.key} group={g} target={target} far={!r.delivers_to_you} count={(o) => cart?.items.filter((i) => o.ids.includes(i.dish_id)).reduce((n, i) => n + i.quantity, 0) ?? 0} action={(o) => <Stepper key={o.dish.id} dish={o.dish} disabled={blocked} />} />)}
        {!groups.length && <p className="py-16 text-center text-lg text-muted">Nothing here fits your profile.</p>}
      </div>
      {!!cart?.item_count && cart.restaurant?.id === r.id && <div className="sticky bottom-16 z-30 flex justify-center pb-3 sm:bottom-4"><Button asChild size="lg" variant="ivory" className="shadow-lift"><Link href="/cart">View cart<span className="figure">{rupees(cart.total)}</span></Link></Button></div>}
      </div>
    </>
  );
}
export default function RestaurantPage() { return <Page flush><MenuView /></Page>; }
