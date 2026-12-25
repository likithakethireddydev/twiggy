"use client";
import { motion, useReducedMotion } from "framer-motion";
import { Bike, Check, ChefHat, House, ReceiptText, Store, X } from "lucide-react";
import { api, type Order, type Status } from "@/lib/api";
import { cn, time } from "@/lib/utils";
import { useToast } from "./toast";
import { Button } from "./ui/button";

export const STEPS: [Status, string, string][] = [
  ["PLACED", "Placed", "Waiting for the restaurant to accept"], ["ACCEPTED", "Accepted", "The kitchen has your order"], ["PREPARING", "Preparing", "Your food is being cooked"],
  ["OUT_FOR_DELIVERY", "Out for delivery", "Your order has left the kitchen"], ["DELIVERED", "Delivered", "Enjoy your meal"],
];
const ICONS = [ReceiptText, Store, ChefHat, Bike, House];
export const stepOf = (s: Status) => STEPS.findIndex(([id]) => id === s);
export const isLive = (o: Order) => o.status !== "DELIVERED" && o.status !== "CANCELLED";
export const statusName = (o: Order) => (o.status === "CANCELLED" ? "Order cancelled" : STEPS[stepOf(o.status)]![1]);
export const arrival = (o: Order) => time(new Date(new Date(o.placed_at).getTime() + o.eta_minutes * 60_000).toISOString());

/** The five real states of an order. What's lit, and the times, come from the server's own event log. */
export function Progress({ order, compact }: { order: Order; compact?: boolean }) {
  const still = useReducedMotion(), now = stepOf(order.status), gone = order.status === "CANCELLED";
  const reached = gone ? order.timeline.filter((t) => t.status !== "CANCELLED").length - 1 : now;
  return (
    <ol aria-label="Order progress" className="grid grid-cols-5">
      {STEPS.map(([id, name], i) => {
        const Icon = gone && i === reached + 1 ? X : i < reached ? Check : ICONS[i]!, at = order.timeline.find((t) => t.status === id)?.at, on = i <= reached, current = !gone && i === now;
        return (
          <li key={id} aria-current={current ? "step" : undefined} className="relative flex flex-col items-center text-center">
            {i > 0 && <span aria-hidden className={cn("absolute right-1/2 h-[3px] w-full bg-line", compact ? "top-[14.5px]" : "top-[22.5px]")}><motion.span className={cn("block h-full origin-left", gone ? "bg-muted" : "bg-brass")} initial={false} animate={{ scaleX: on ? 1 : 0 }} transition={{ duration: still ? 0 : .9, ease: "easeInOut" }} />{!gone && !still && i === now + 1 && <span className="absolute inset-0 animate-[seek_2s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-brass to-transparent" />}</span>}
            <span className={cn("relative z-10 grid place-items-center rounded-full border-2 transition-colors duration-700", compact ? "size-8" : "size-12", current ? "border-brass bg-brass text-coal" : on ? (gone ? "border-muted bg-surface text-muted" : "border-brass bg-surface text-brass") : "border-line bg-surface text-muted")}>
              {current && isLive(order) && !still && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-brass/40 [animation-duration:2s]" />}
              <Icon size={compact ? 15 : 21} className="relative" aria-hidden />
            </span>
            <span className={cn("mt-2.5 px-1 leading-tight", compact ? cn("text-[.88rem]", !current && "max-sm:sr-only") : "max-sm:text-[.92rem]", current ? "text-ink" : "text-muted")}>{name}</span>
            {!compact && <span className="figure mt-0.5 min-h-6 text-muted">{at ? <time dateTime={at}>{time(at)}</time> : ""}</span>}
          </li>
        );
      })}
    </ol>
  );
}

const ROUTE = "M96 262 H188 Q200 262 200 250 V170 Q200 158 212 158 H372 Q384 158 384 146 V98 Q384 86 396 86 H548";
/** How far along the drawn route each state sits. The server knows the state, not a position, so the bike only ever stops at these. */
const STOP: Partial<Record<Status, number>> = { OUT_FOR_DELIVERY: .56, DELIVERED: 1 };
/** An illustration of the trip, and labelled as one: nobody's location is being tracked. */
export function RouteMap({ order, className }: { order: Order; className?: string }) {
  const still = useReducedMotion(), at = STOP[order.status] ?? 0, riding = order.status === "OUT_FOR_DELIVERY", gone = order.status === "CANCELLED";
  const move = { duration: still ? 0 : 2.4, ease: [.4, 0, .2, 1] as const };
  return (
    <figure className={cn("relative overflow-hidden rounded-2xl border border-line bg-[#191410]", className)}>
      <svg viewBox="0 0 640 340" preserveAspectRatio="xMidYMid slice" className={cn("size-full transition-opacity", gone && "opacity-40")} role="img" aria-label={`Illustrated route from ${order.restaurant.name} to ${order.deliver_to.address}. ${statusName(order)}.`}>
        <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter></defs>
        <g fill="#241d17">{[[-20, -20, 98, 88], [96, -20, 86, 88], [218, -20, 148, 88], [402, -20, 128, 88], [566, -20, 100, 88], [-20, 104, 98, 36], [-20, 176, 98, 68], [96, 104, 86, 140], [218, 176, 148, 68], [218, 104, 62, 36], [298, 104, 68, 36], [402, 104, 128, 140], [566, 104, 100, 60], [566, 182, 100, 62], [-20, 280, 98, 90], [96, 280, 86, 90], [218, 262, 66, 108], [302, 262, 64, 108], [402, 262, 60, 108], [480, 262, 160, 40], [480, 320, 180, 50]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="7" />)}</g>
        <g fill="#222a1b"><rect x="218" y="176" width="148" height="68" rx="7" /><rect x="566" y="-20" width="100" height="88" rx="7" /></g>
        <path d="M-10 322 C 120 300 180 352 330 330 S 560 300 660 318" stroke="#1b2a30" strokeWidth="17" fill="none" />
        <path d={ROUTE} fill="none" stroke="#6b5a48" strokeWidth="5" strokeLinecap="round" strokeDasharray=".1 11" />
        <motion.path d={ROUTE} fill="none" stroke="#dcae67" strokeOpacity=".5" strokeWidth="10" strokeLinecap="round" filter="url(#glow)" initial={false} animate={{ pathLength: at || .0001, opacity: at ? 1 : 0 }} transition={move} />
        <motion.path d={ROUTE} fill="none" stroke="#dcae67" strokeWidth="5" strokeLinecap="round" initial={false} animate={{ pathLength: at || .0001, opacity: at ? 1 : 0 }} transition={move} />
        {([[96, 262, Store], [548, 86, House]] as const).map(([x, y, Icon], i) => <g key={i} transform={`translate(${x} ${y})`}><circle r="21" fill="#f5ecdd" /><Icon x="-10.500" y="-10.500" width="21" height="21" color="#7a2d0e" /></g>)}
        {riding && <motion.g initial={{ offsetDistance: still ? "56%" : "4%" }} animate={{ offsetDistance: "56%" }} transition={move} style={{ offsetPath: `path("${ROUTE}")`, offsetRotate: "0deg" }}><circle r="25" fill="#dcae67" opacity=".25">{!still && <animate attributeName="r" values="22;32;22" dur="2.4s" repeatCount="indefinite" />}</circle><circle r="19" fill="#b8461f" stroke="#f5ecdd" strokeWidth="2.500" /><Bike x="-10.500" y="-10.500" width="21" height="21" color="#f5ecdd" /></motion.g>}
      </svg>
      <span className="absolute bottom-4 left-4 hidden max-w-[46%] rounded-lg bg-coal/90 px-3 py-1.5 leading-tight sm:block">{order.restaurant.name}</span>
      <span className="absolute right-4 top-4 hidden max-w-[46%] rounded-lg bg-coal/90 px-3 py-1.5 text-right leading-tight sm:block">{order.deliver_to.address}</span>
      <figcaption className="absolute bottom-2 right-2 rounded-lg bg-coal/90 px-2.5 py-1 sm:bottom-4 sm:right-4 sm:px-3 sm:py-1.5 text-right leading-tight text-muted">Illustration, not live GPS</figcaption>
    </figure>
  );
}
export function CancelOrder({ order, onChange, size = "md" }: { order: Order; onChange: (o: Order) => void; size?: "sm" | "md" }) {
  const toast = useToast();
  if (!order.can_cancel) return null;
  return <Button variant="danger" size={size} onClick={async () => { try { onChange(await api<Order>(`/orders/${order.id}/cancel`, "POST")); toast("Order cancelled"); } catch (e) { toast((e as Error).message, "bad"); } }}>Cancel order</Button>;
}
