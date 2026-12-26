"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import type { Dish } from "@/lib/api";
import { firstChoice, span, type MenuGroup, type Option } from "@/lib/menu";
import { allergenName, cn, rupees, SPICE } from "@/lib/utils";
import { DishPhoto, Rating, Spice, VegMark } from "./food";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";

const TYPE: Record<string, string> = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" };
const range = ([a, b]: [number, number], show: (n: number) => string, join = " to ") => (a === b ? show(a) : `${show(a)}${join}${show(b)}`);
const spiceWords = ([a, b]: [number, number]) => (a === b ? SPICE[a]! : `${SPICE[a]} to ${SPICE[b]!.toLowerCase()}`);
/** A kitchen in another city can't deliver, so its delivery time means nothing. Show how long the cooking takes. */
const minutes = (d: Dish, far?: boolean) => (far ? d.prep_minutes : d.eta_minutes);
const unit = (far?: boolean) => (far ? "min to cook" : "min");
/** "Special, hot, 37 min": says which option this is, in the data's own terms. */
const optionText = (o: Option<Dish>, far?: boolean) => [o.label, SPICE[o.dish.spice_level]!, `${minutes(o.dish, far)} ${unit(far)}`].filter(Boolean).map((s, i) => (i ? s.toLowerCase() : s)).join(", ");
const listed = (words: string[], type: "conjunction" | "disjunction" = "conjunction") => new Intl.ListFormat("en", { type }).format(words);

function Details({ dish, label, far }: { dish: Dish; label: string; far?: boolean }) {
  return (
    <DialogContent title={dish.name}>
      <div className="-order-1 -mx-6 -mt-6 mb-5 sm:-mx-7 sm:-mt-7"><DishPhoto name={dish.name} frame="panel" className="h-64 w-full" /></div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 [&_dd]:mt-0.5 [&_dd]:text-lg [&_dd]:font-medium [&_dt]:text-muted">
        <div><dt>Price</dt><dd className="figure">{rupees(dish.price)}</dd></div><div><dt>Arrives in about</dt><dd className="figure">{far ? "Doesn't deliver to you" : `${dish.eta_minutes} min`}</dd></div>
        <div><dt>Spice</dt><dd className="flex items-center gap-2">{SPICE[dish.spice_level]}<Spice level={dish.spice_level} /></dd></div><div><dt>Cooking time</dt><dd className="figure">{dish.prep_minutes} min</dd></div>
        <div><dt>Type</dt><dd className="flex items-center gap-2"><VegMark type={dish.veg_type} />{TYPE[dish.veg_type]}</dd></div><div><dt>Rating</dt><dd><Rating value={dish.rating} /></dd></div>
        <div><dt>Jain-friendly</dt><dd>{dish.jain_friendly ? "Yes" : "No"}</dd></div><div><dt>Listed allergens</dt><dd>{dish.allergens.length ? dish.allergens.map(allergenName).join(", ") : "None"}</dd></div>
      </dl>
      <p className="mt-5 border-t border-line pt-4 text-muted">{label && `The restaurant doesn't say what “${label}” includes or how big it is. `}The photo shows the usual dish.</p>
    </DialogContent>
  );
}

interface Props<T extends Dish> {
  group: MenuGroup<T>;
  /** The add button or stepper for one exact dish id. */
  action: (option: Option<T>) => React.ReactNode;
  /** How many of an option are in the cart. */
  count?: (option: Option<T>) => number;
  /** A dish id that a link pointed at: its card opens with that option picked. */
  target?: string;
  /** The kitchen is in another city. */
  far?: boolean;
}
/** One dish, one photograph, and every way this kitchen sells it. */
export function MenuCard<T extends Dish>({ group: g, action, count = () => 0, target, far }: Props<T>) {
  const still = useReducedMotion(), wanted = target ? g.options.find((o) => o.ids.includes(target)) : undefined;
  const [open, setOpen] = useState(false), [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { if (wanted) { setPicked(wanted.dish.id); setOpen(true); } }, [wanted?.dish.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = g.options.find((o) => picked !== null && o.ids.includes(picked)) ?? firstChoice(g);
  const only = g.options.length === 1, first = g.options[0]!.dish, held = g.options.filter((o) => count(o) > 0), panel = `options-${g.key}`;
  const [low, high] = span(g.options.map((o) => o.dish.rating)), prices = span(g.options.map((o) => o.dish.price));
  const conflicts = (first as { conflicts?: string[] }).conflicts ?? [];
  return (
    <section id={g.key} data-dish aria-label={g.name} className="scroll-mt-32 overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="grid grid-cols-[1fr_7.5rem] gap-4 p-4 sm:grid-cols-[15rem_1fr] sm:gap-6 sm:p-5 lg:grid-cols-[18rem_1fr]">
        <DishPhoto name={g.name} frame="card" alt="" className={cn("aspect-square w-full self-start rounded-xl max-sm:order-2 sm:row-span-2 sm:aspect-[4/3]", !g.safe && "opacity-45 grayscale")} />
        <div className="min-w-0">
          <div className="flex items-start gap-2.5 text-[clamp(1.45rem,2.4vw,1.95rem)]"><VegMark type={first.veg_type} className="mt-[.36em]" /><h2 className="heading">{g.name}</h2></div>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-ivory/85">
            <span className="inline-flex items-center gap-1.5">{only && <Spice level={first.spice_level} />}{spiceWords(span(g.options.map((o) => o.dish.spice_level)))}</span>
            <span className="figure">{range(span(g.options.map((o) => minutes(o.dish, far))), String)} {unit(far)}</span>
            {only ? <Rating value={first.rating} /> : <span className="figure inline-flex items-center gap-1"><Rating value={low} />{high > low && `to ${high.toFixed(1)}`}</span>}
          </p>
          <p className="mt-1 text-muted">{[TYPE[first.veg_type], first.jain_friendly && "Jain-friendly", first.allergens.length ? `Contains ${listed(first.allergens.map((a) => allergenName(a).toLowerCase()))}` : "No listed allergens"].filter(Boolean).join(". ")}.</p>
        </div>
        <div className="col-span-2 max-sm:order-3 sm:col-span-1 sm:self-end">{foot()}</div>
      </div>
      <AnimatePresence initial={false}>
        {open && !only && g.safe && (
          <motion.div id={panel} key="options" initial={still ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={still ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: still ? 0 : .28, ease: [.22, .8, .2, 1] }} className="overflow-hidden">
            <fieldset className="border-t border-line bg-ground/45 px-4 pb-4 pt-4 sm:px-5"><legend className="sr-only">Options for {g.name}</legend>
              <div className="divide-y divide-line/60">{g.sections.map(({ label, options }) => (
                <div key={label} role="group" aria-label={label || "No label"} className="grid gap-x-5 gap-y-2 py-3 first:pt-0 md:grid-cols-[6.5rem_1fr]">
                  <p className={cn("pt-1 font-medium md:pt-3", !label && "text-muted")}>{label || "No label"}</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{options.map((o) => <Choice key={o.dish.id} option={o} group={g.key} far={far} checked={o === chosen} held={count(o)} pick={() => setPicked(o.dish.id)} />)}</div>
                </div>))}
              </div>
              {!!g.labels.length && <p className="border-t border-line/60 pt-3 text-muted">The restaurant doesn't say what {listed(g.labels.map((l) => `“${l}”`), "disjunction")} includes, so compare the price, spice, time and rating.</p>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-xl bg-raised p-3 pl-4">
                <p className="min-w-0" aria-live="polite"><span className="font-medium">{optionText(chosen, far)}</span><span className="figure ml-3 text-xl">{rupees(chosen.dish.price)}</span></p>
                <div className="flex items-center gap-2"><Dialog><DialogTrigger asChild><Button variant="ghost" size="sm">Details</Button></DialogTrigger><Details dish={chosen.dish} label={chosen.label} far={far} /></Dialog>{action(chosen)}</div>
              </div>
            </fieldset>
          </motion.div>
        )}
      </AnimatePresence>
      {!open && !only && held.length > 0 && (
        <ul aria-label={`${g.name} in your cart`} className="divide-y divide-line/60 border-t border-line bg-ground/45 px-4 sm:px-5">{held.map((o) => <li key={o.dish.id} className="flex items-center justify-between gap-4 py-2.5"><span>{optionText(o, far)}<span className="figure ml-3">{rupees(o.dish.price)}</span></span>{action(o)}</li>)}</ul>
      )}
    </section>
  );
  function foot() {
    if (!g.safe) return <p className="text-chilli"><span className="font-medium">Not for you.</span> {conflicts.map((c) => c.replace(`${first.name} `, "").replace(/^./, (x) => x.toUpperCase())).join(". ")}</p>;
    return (
      <div className="flex items-center justify-between gap-4">
        <p className="figure text-[1.5rem] leading-none">{prices[0] !== prices[1] && <span className="mr-1.5 text-base text-muted">From</span>}{rupees(g.from)}</p>
        {only ? <div className="flex items-center gap-2"><Dialog><DialogTrigger asChild><Button variant="ghost" size="sm">Details</Button></DialogTrigger><Details dish={first} label={g.options[0]!.label} far={far} /></Dialog>{action(g.options[0]!)}</div>
          : <Button variant={open ? "outline" : "primary"} size="md" aria-expanded={open} aria-controls={panel} aria-label={`${open ? "Hide" : "Choose from"} ${g.options.length} options for ${g.name}`} onClick={() => setOpen(!open)}>{open ? "Hide options" : `${g.options.length} options`}<ChevronDown size={17} className={cn("transition-transform", open && "rotate-180")} /></Button>}
      </div>
    );
  }
}

function Choice({ option: o, group, far, checked, held, pick }: { option: Option<Dish>; group: string; far?: boolean; checked: boolean; held: number; pick: () => void }) {
  const d = o.dish;
  return (
    <label className={cn("relative flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brass", checked ? "border-brass bg-brass/10" : "border-line bg-surface hover:border-muted")}>
      <input type="radio" name={group} value={d.id} checked={checked} onChange={pick} className="sr-only" aria-label={`${optionText(o, far)}, rated ${d.rating.toFixed(1)}, ${rupees(d.price)}`} />
      <span aria-hidden className={cn("mt-1 grid size-4.5 shrink-0 place-items-center rounded-full border-2", checked ? "border-brass" : "border-muted")}>{checked && <span className="size-2 rounded-full bg-brass" />}</span>
      <span className="min-w-0 flex-1" aria-hidden>
        <span className="flex items-baseline justify-between gap-3"><span className="font-medium">{SPICE[d.spice_level]}</span><span className="figure text-lg">{rupees(d.price)}</span></span>
        <span className="flex flex-wrap items-center gap-x-3 text-muted"><span className="figure">{minutes(d, far)} {unit(far)}</span><Rating value={d.rating} />{held > 0 && <span className="text-leaf">{held} in cart</span>}</span>
        {o.notes.length > 0 && <span className="block text-brass">{o.notes.map((n, i) => (i ? n.toLowerCase() : n)).join(", ")}</span>}
      </span>
    </label>
  );
}
