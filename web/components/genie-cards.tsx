"use client";
import { ChevronDown, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Order, Preview, Shown } from "@/lib/api";
import type { Card, Message, Tool } from "@/lib/genie";
import { cn, rupees } from "@/lib/utils";
import { DishImage, Rating, Spice, VegMark } from "./food";
import { useLiveOrder } from "./order-flow";
import { CancelOrder, RouteMap, STEPS, stepOf } from "./tracker";
import { Button } from "./ui/button";

const DOING: Record<string, [string, string]> = { search_restaurants: ["Searching menus", "Searched menus"], get_menu: ["Reading the menu", "Read the menu"], add_to_cart: ["Updating your cart", "Updated your cart"], view_cart: ["Checking your cart", "Checked your cart"], preview_order: ["Preparing the preview", "Prepared the preview"], place_order: ["Placing your order", "Placed your order"], track_order: ["Checking your order", "Checked your order"], cancel_order: ["Cancelling", "Cancelled"] };

export function Trace({ message, live }: { message: Message; live: boolean }) {
  const [open, setOpen] = useState(false);
  const { tools, usage, engine, note } = message;
  if (!tools.length) return note ? <p className="mb-2 text-smoke">{note}</p> : null;
  const running = live && tools.find((t) => t.status === "running");
  const label = running ? DOING[running.name]?.[0] : live ? "Thinking" : `Used ${tools.length} tool${tools.length === 1 ? "" : "s"}${usage ? ` in ${(usage.latency_ms / 1000).toFixed(1)} s` : ""}`;
  return (
    <div className="mb-3">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-2 rounded-lg py-1 pr-2 font-medium text-smoke hover:text-charcoal">{live ? <LoaderCircle size={16} className="animate-spin text-burnt" /> : <CircleCheck size={16} className="text-leaf" />}{label}<ChevronDown size={16} className={cn("transition-transform", open && "rotate-180")} /></button>
      {note && <p className="mt-1 text-smoke">{note}</p>}
      {open && <div className="mt-2 overflow-hidden rounded-xl border border-crust bg-paper">
        <ol className="divide-y divide-crust">{tools.map((t) => <ToolRow key={t.id} tool={t} />)}</ol>
        <p className="bg-crust/30 px-4 py-2 text-smoke">Answered by {engine ?? "Twiggy's order checks"}{usage && usage.input_tokens > 0 && `, ${(usage.input_tokens + usage.output_tokens).toLocaleString("en-IN")} tokens`}{usage?.cost_usd ? `, $${usage.cost_usd.toFixed(4)}` : ""}</p>
      </div>}
    </div>
  );
}
function ToolRow({ tool: t }: { tool: Tool }) {
  const args = Object.entries(t.args);
  return (
    <li><details className="group"><summary className="flex cursor-pointer list-none items-start gap-2.5 px-4 py-3 hover:bg-crust/20">{t.status === "error" ? <CircleAlert size={17} className="mt-0.5 shrink-0 text-chilli" /> : t.status === "done" ? <CircleCheck size={17} className="mt-0.5 shrink-0 text-leaf" /> : <LoaderCircle size={17} className="mt-0.5 shrink-0 animate-spin text-burnt" />}<span className="min-w-0 flex-1"><span className="font-bold">{t.name}</span><span className="block text-smoke">{t.summary ?? DOING[t.name]?.[0]}</span></span>{t.ms !== undefined && <span className="figure text-smoke">{t.ms} ms</span>}</summary>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-4 pb-3 pl-11">{args.length ? args.map(([k, v]) => <div key={k} className="contents"><dt className="text-smoke">{k}</dt><dd className="break-all font-medium">{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>) : <dt className="col-span-2 text-smoke">No inputs</dt>}</dl></details></li>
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
  return (
    <section aria-label={title}><h3 className="mb-2 font-bold">{title}</h3>
      <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">
        {dishes.map(({ dish: d, restaurant }) => (
          <li key={d.id} className="flex w-52 shrink-0 snap-start flex-col rounded-2xl bg-turmeric/30 p-3 pt-1">
            <DishImage name={d.name} className="mx-auto size-32" />
            <p className="mt-1 flex items-start gap-1.5 font-bold leading-tight"><VegMark type={d.veg_type} className="mt-0.5" />{d.name}</p>
            <Link href={`/restaurants/${restaurant.id}#${d.id}`} className="text-smoke underline-offset-4 hover:underline">{restaurant.name}</Link>
            <p className="my-2 flex items-center gap-2.5"><Rating value={d.rating} /><Spice level={d.spice_level} /><span className="figure">{d.eta_minutes} min</span></p>
            <div className="mt-auto flex items-center justify-between"><span className="figure text-xl">{rupees(d.price)}</span><Button size="sm" disabled={!active} onClick={() => send(`Add ${d.name}`, d.id)} aria-label={`Add ${d.name} from ${restaurant.name}`}>Add</Button></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
function Slip({ preview: p, active, send, onEdit }: { preview: Preview; active: boolean; send: Send; onEdit: () => void }) {
  return (
    <section aria-label="Order preview" className={cn("slip w-full max-w-md bg-paper p-5 transition-opacity", !active && "opacity-60")}>
      <h3 className="heading text-xl">{p.cart.restaurant!.name}</h3>
      <ul className="mt-3 space-y-1.5">{p.cart.items.map((i) => <li key={i.dish_id} className="flex items-start gap-2"><VegMark type={i.veg_type} className="mt-1" /><span className="flex-1">{i.quantity} × {i.name}</span><span className="figure">{rupees(i.line_total)}</span></li>)}</ul>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-dashed border-crust pt-3"><dt className="text-smoke">To</dt><dd>{p.deliver_to.address}</dd><dt className="text-smoke">In about</dt><dd className="figure">{p.eta_minutes} minutes</dd></dl>
      {p.cart.warnings.map((w) => <p key={w} className="mt-3 rounded-lg bg-turmeric/25 p-2.5 font-medium">{w}</p>)}
      <p className="mt-4 flex items-baseline justify-between"><span className="text-lg font-bold">Total</span><span className="figure text-3xl">{rupees(p.total)}</span></p>
      {active && <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" onClick={onEdit}>Change it</Button><Button onClick={() => send("Yes, place the order")}>Yes, place it</Button></div>}
    </section>
  );
}
function LiveOrder({ first }: { first: Order }) {
  const { order, setOrder } = useLiveOrder(first.id, first);
  const o = order!;
  return (
    <section aria-label={`Order ${o.id}`} className="w-full max-w-md overflow-hidden rounded-2xl bg-burnt text-malai">
      <div className="flex items-start justify-between gap-3 p-5 pb-0" aria-live="polite"><div><h3 className="heading text-2xl">{o.status === "CANCELLED" ? "Cancelled" : STEPS[stepOf(o.status)]![1]}</h3><p className="mt-1 text-malai/85">{o.status === "CANCELLED" ? "You weren't charged" : STEPS[stepOf(o.status)]![2]}</p></div><Link href={`/orders/${o.id}`} className="figure shrink-0 underline underline-offset-4">{o.id}</Link></div>
      <RouteMap order={o} className="px-3" />
      {o.can_cancel && <div className="bg-paper p-3"><CancelOrder order={o} onChange={setOrder} size="sm" /></div>}
    </section>
  );
}
