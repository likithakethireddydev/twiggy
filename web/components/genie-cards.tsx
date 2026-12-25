"use client";
import { ChevronDown, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import type { Order, Preview, Shown } from "@/lib/api";
import type { Card, Message, Tool } from "@/lib/genie";
import { cn, rupees } from "@/lib/utils";
import { DishPhoto, Rating, Spice, VegMark } from "./food";
import { useLiveOrder } from "./order-flow";
import { arrival, CancelOrder, isLive, Progress, STEPS, stepOf } from "./tracker";
import { Tilt } from "./tilt";
import { Button } from "./ui/button";

const DOING: Record<string, [string, string]> = { search_restaurants: ["Searching menus", "Searched menus"], get_menu: ["Reading the menu", "Read the menu"], add_to_cart: ["Updating your cart", "Updated your cart"], view_cart: ["Checking your cart", "Checked your cart"], preview_order: ["Preparing the preview", "Prepared the preview"], place_order: ["Placing your order", "Placed your order"], track_order: ["Checking your order", "Checked your order"], cancel_order: ["Cancelling", "Cancelled"] };

export function Trace({ message, live }: { message: Message; live: boolean }) {
  const [open, setOpen] = useState(false);
  const { tools, usage, engine, note } = message;
  if (!tools.length) return note ? <p className="mb-2 text-muted">{note}</p> : null;
  const running = live && tools.find((t) => t.status === "running");
  const label = running ? DOING[running.name]?.[0] : live ? "Thinking" : `Used ${tools.length} tool${tools.length === 1 ? "" : "s"}${usage ? ` in ${(usage.latency_ms / 1000).toFixed(1)} s` : ""}`;
  return (
    <div className="mb-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-2 rounded-lg py-1 pr-2 font-medium text-muted hover:text-ink">{live ? <LoaderCircle size={16} className="animate-spin text-brass" /> : <CircleCheck size={16} className="text-leaf" />}{label}<ChevronDown size={16} className={cn("transition-transform", open && "rotate-180")} /></button>
      {note && <p className="mt-1 text-muted">{note}</p>}
      {open && <div className="mt-2 overflow-hidden rounded-xl border border-line bg-surface">
        <ol className="divide-y divide-line">{tools.map((t) => <ToolRow key={t.id} tool={t} />)}</ol>
        <p className="bg-raised/60 px-4 py-2 text-muted">Answered by {engine ?? "Twiggy's order checks"}{usage && usage.input_tokens > 0 && `, ${(usage.input_tokens + usage.output_tokens).toLocaleString("en-IN")} tokens`}{usage?.cost_usd ? `, $${usage.cost_usd.toFixed(4)}` : ""}</p>
      </div>}
    </div>
  );
}
function ToolRow({ tool: t }: { tool: Tool }) {
  const args = Object.entries(t.args);
  return (
    <li><details className="group"><summary className="flex cursor-pointer list-none items-start gap-2.5 px-4 py-3 hover:bg-raised/50">{t.status === "error" ? <CircleAlert size={17} className="mt-0.5 shrink-0 text-chilli" /> : t.status === "done" ? <CircleCheck size={17} className="mt-0.5 shrink-0 text-leaf" /> : <LoaderCircle size={17} className="mt-0.5 shrink-0 animate-spin text-brass" />}<span className="min-w-0 flex-1"><span className="font-medium">{t.name}</span><span className="block text-muted">{t.summary ?? DOING[t.name]?.[0]}</span></span>{t.ms !== undefined && <span className="figure text-muted">{t.ms} ms</span>}</summary>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-4 pb-3 pl-11">{args.length ? args.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="break-all font-medium">{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>) : <dt className="col-span-2 text-muted">No inputs</dt>}</dl></details></li>
  );
}

type Send = (message: string, dish_id?: string) => void;
export function CardView({ card, active, send, onEdit }: { card: Card; active: boolean; send: Send; onEdit: () => void }) {
  switch (card.kind) {
    case "dishes": return <Dishes title={card.title} dishes={card.dishes} active={active} send={send} />;
    case "preview": return <Slip preview={card.preview} active={active} send={send} onEdit={onEdit} />;
    case "order": return <LiveOrder first={card.order} />;
    case "choices": return active ? <div className="flex flex-wrap gap-2">{card.choices.map((c) => <Button key={c} variant="outline" className="rounded-full" onClick={() => send(c)}>{c}</Button>)}</div> : null;
  }
}
function Dishes({ title, dishes, active, send }: { title: string; dishes: Shown[]; active: boolean; send: Send }) {
  const still = useReducedMotion();
  return (
    <section aria-label={title}><h3 className="heading mb-3 text-xl">{title}</h3>
      <ul className="-mx-4 flex snap-x no-bar gap-3 overflow-x-auto px-4 pb-3 pt-1 sm:mx-0 sm:px-0">
        {dishes.map(({ dish: d, restaurant }, n) => (
          <motion.li key={d.id} initial={still ? false : { opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: n * .07, duration: .45, ease: [.22, .8, .2, 1] }} className={cn("shrink-0 snap-start", "w-[16.500rem]")}>
            <Tilt className="flex h-full flex-col overflow-hidden rounded-xl bg-raised">
              <DishPhoto name={d.name} frame="card" className="aspect-[4/3] w-full" />
              <div className="flex flex-1 flex-col p-3.5">
                <p className="flex items-start gap-2 text-lg leading-tight"><VegMark type={d.veg_type} className="mt-0.5" />{d.name}</p>
                <Link href={`/restaurants/${restaurant.id}#${d.id}`} className="text-muted underline-offset-4 hover:underline">{restaurant.name}</Link>
                <p className="my-2.5 flex items-center gap-3"><Rating value={d.rating} /><Spice level={d.spice_level} /><span className="figure">{d.eta_minutes} min</span></p>
                <div className="mt-auto flex items-center justify-between"><span className="figure text-xl">{rupees(d.price)}</span><Button size="sm" disabled={!active} onClick={() => send(`Add ${d.name}`, d.id)} aria-label={`Add ${d.name} from ${restaurant.name}`}>Add</Button></div>
              </div>
            </Tilt>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
function Slip({ preview: p, active, send, onEdit }: { preview: Preview; active: boolean; send: Send; onEdit: () => void }) {
  return (
    <section aria-label="Order preview" className={cn("paper slip w-full max-w-md p-6 transition-opacity", !active && "opacity-60")}>
      <h3 className="heading text-2xl">{p.cart.restaurant!.name}</h3>
      <ul className="mt-3 space-y-1.5">{p.cart.items.map((i) => <li key={i.dish_id} className="flex items-start gap-2"><VegMark type={i.veg_type} className="mt-1" /><span className="flex-1">{i.quantity} × {i.name}</span><span className="figure">{rupees(i.line_total)}</span></li>)}</ul>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-dashed border-line pt-3"><dt className="text-muted">To</dt><dd>{p.deliver_to.address}</dd><dt className="text-muted">In about</dt><dd className="figure">{p.eta_minutes} minutes</dd></dl>
      {p.cart.warnings.map((w) => <p key={w} className="mt-3 rounded-lg bg-brass/25 p-2.5 font-medium">{w}</p>)}
      <p className="mt-4 flex items-baseline justify-between"><span className="text-lg font-medium">Total</span><span className="figure text-3xl">{rupees(p.total)}</span></p>
      {active && <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" onClick={onEdit}>Change it</Button><Button onClick={() => send("Yes, place the order")}>Yes, place it</Button></div>}
    </section>
  );
}
function LiveOrder({ first }: { first: Order }) {
  const { order, setOrder } = useLiveOrder(first.id, first);
  const o = order!;
  return (
    <section aria-label={`Order ${o.id}`} className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-start justify-between gap-3 p-5 pb-0" aria-live="polite"><div><h3 className="heading text-2xl">{o.status === "CANCELLED" ? "Cancelled" : STEPS[stepOf(o.status)]![1]}</h3><p className="mt-1 text-muted">{o.status === "CANCELLED" ? "You weren't charged" : STEPS[stepOf(o.status)]![2]}</p></div><Link href={`/orders/${o.id}`} className="figure shrink-0 underline underline-offset-4">{o.id}</Link></div>
      <div className="border-y border-line px-2 py-5 sm:px-5"><Progress order={o} compact /></div>
      {isLive(o) && <p className="flex flex-wrap justify-between gap-x-6 px-5 pt-4"><span className="text-muted">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</span><span>Arrives about <span className="figure text-lg">{arrival(o)}</span></span></p>}
      {o.can_cancel && <div className="p-4"><CancelOrder order={o} onChange={setOrder} size="sm" /></div>}
    </section>
  );
}
