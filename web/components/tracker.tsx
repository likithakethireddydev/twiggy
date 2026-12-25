"use client";
import { motion, useReducedMotion } from "framer-motion";
import { api, type Order, type Status } from "@/lib/api";
import { cn, time } from "@/lib/utils";
import { useToast } from "./toast";
import { Button } from "./ui/button";

export const STEPS: [Status, string, string][] = [
  ["PLACED", "Placed", "Waiting for the restaurant to accept"], ["ACCEPTED", "Accepted", "The kitchen has your order"], ["PREPARING", "Cooking", "It's on the stove"],
  ["OUT_FOR_DELIVERY", "On the way", "Your rider has it"], ["DELIVERED", "Delivered", "Enjoy your meal"],
];
export const stepOf = (s: Status) => STEPS.findIndex(([id]) => id === s);
const ROUTE = "M28 118 C 90 118 84 40 150 40 S 214 126 286 126 S 350 52 412 52";

/** The road from kitchen to door. The scooter's place on it is the order's real progress. */
export function RouteMap({ order, className }: { order: Order; className?: string }) {
  const still = useReducedMotion();
  const gone = order.status === "CANCELLED", at = gone ? 0 : .13 + order.progress * .75; // stops short of both markers so neither is covered
  const moving = !gone && order.status !== "DELIVERED";
  return (
    <svg viewBox="0 0 440 160" className={cn("w-full", className)} role="img" aria-label={gone ? "Order cancelled" : `Order is ${STEPS[stepOf(order.status)]![1].toLowerCase()}`}>
      <path d={ROUTE} fill="none" stroke="#f5ecdd" strokeOpacity=".28" strokeWidth="9" strokeLinecap="round" />
      <motion.path d={ROUTE} fill="none" stroke="#dcae67" strokeWidth="9" strokeLinecap="round" initial={false} animate={{ pathLength: Math.max(at, .001) }} transition={{ duration: still ? 0 : 1.6, ease: "easeInOut" }} />
      <g transform="translate(28 118)" fill="#f5ecdd"><circle r="17" /><path d="M-8 3h16v3H-8zM-6 1a6 6 0 0 1 12 0zM-1.200-7h2.400v3h-2.400z" fill="#5c1f04" /></g>
      <g transform="translate(412 52)" fill="#f5ecdd"><circle r="17" /><path d="M-8 0 0-8 8 0v8H2.500V2.500h-5V8H-8z" fill="#5c1f04" /></g>
      {!gone && <motion.g initial={false} animate={{ offsetDistance: `${at * 100}%` }} transition={{ duration: still ? 0 : 1.6, ease: "easeInOut" }} style={{ offsetPath: `path("${ROUTE}")`, offsetRotate: "0deg" }}>
        <motion.g animate={moving && !still ? { y: [0, -1.6, 0] } : {}} transition={{ duration: .5, repeat: Infinity }}>
          <g transform="translate(-24 -36)" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="33" r="6.500" fill="#14100d" stroke="#f5ecdd" strokeWidth="2" /><circle cx="9" cy="33" r="2.200" fill="#f5ecdd" /><circle cx="40" cy="33" r="6.500" fill="#14100d" stroke="#f5ecdd" strokeWidth="2" /><circle cx="40" cy="33" r="2.200" fill="#f5ecdd" />
            <path d="M3 27c0-5 4-8 10-8h7l3 7h7l5-17" fill="none" stroke="#f5ecdd" strokeWidth="5" /><path d="M35 9h6M36 13l4 14" fill="none" stroke="#f5ecdd" strokeWidth="3.500" />
            <rect x="1" y="1" width="17" height="15" rx="2.500" fill="#f5ecdd" stroke="#14100d" strokeWidth="1.500" /><path d="M9.500 12.500V8M9.300 8.500C7 9 5.200 7.800 4.800 5.500 7.200 5 9 6 9.300 8.500ZM9.700 8.500C12 9 13.800 7.800 14.200 5.500 11.800 5 10 6 9.700 8.500Z" fill="#b9470c" stroke="#b9470c" strokeWidth="1" />
          </g>
        </motion.g>
      </motion.g>}
    </svg>
  );
}
export function Timeline({ order }: { order: Order }) {
  if (order.status === "CANCELLED") return <p className="font-medium text-chilli">Cancelled at {time(order.timeline.at(-1)!.at)}. You weren't charged.</p>;
  const now = stepOf(order.status);
  return (
    <ol className="space-y-4">
      {STEPS.map(([id, name, note], i) => {
        const at = order.timeline.find((t) => t.status === id)?.at;
        return <li key={id} aria-current={i === now ? "step" : undefined} className={cn("grid grid-cols-[1.5rem_1fr_auto] gap-x-3", i > now && "text-muted/70")}><span className={cn("mt-1 size-4 rounded-full border-2", i <= now ? "border-brass bg-ember" : "border-line", i === now && now < 4 && "animate-[blink_1.4s_ease-in-out_infinite]")} /><span><span className="font-medium">{name}</span>{i === now && <span className="block text-muted">{note}</span>}</span>{at && <time dateTime={at} className="figure text-muted">{time(at)}</time>}</li>;
      })}
    </ol>
  );
}
export function CancelOrder({ order, onChange, size = "md" }: { order: Order; onChange: (o: Order) => void; size?: "sm" | "md" }) {
  const toast = useToast();
  if (!order.can_cancel) return null;
  return <Button variant="danger" size={size} onClick={async () => { try { onChange(await api<Order>(`/orders/${order.id}/cancel`, "POST")); toast("Order cancelled"); } catch (e) { toast((e as Error).message, "bad"); } }}>Cancel order</Button>;
}
