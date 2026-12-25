"use client";
import { useParams } from "next/navigation";
import { DishPhoto } from "@/components/food";
import { Page } from "@/components/shell";
import { useLiveOrder } from "@/components/order-flow";
import { CancelOrder, RouteMap, STEPS, stepOf, Timeline } from "@/components/tracker";
import { useApi, type Order } from "@/lib/api";
import { cn, rupees } from "@/lib/utils";

function Track({ first }: { first: Order }) {
  const { order, setOrder, lost } = useLiveOrder(first.id, first);
  const o = order!;
  return (
    <>
      <section className="grain relative isolate overflow-hidden rounded-2xl px-6 pb-6 pt-28 sm:px-12 sm:pt-36" aria-live="polite"><DishPhoto name={o.items[0]!.name} large eager className={cn("absolute inset-0 -z-20 size-full scale-105", o.status === "CANCELLED" && "grayscale")} /><div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-coal via-coal/80 to-coal/20" />
        <h1 className="display text-[clamp(2.4rem,6vw,4.5rem)]">{o.status === "CANCELLED" ? "Order cancelled" : STEPS[stepOf(o.status)]![1]}</h1>
        <p className="mt-3 text-xl">{o.status === "CANCELLED" ? "Nothing is coming, and nothing was charged." : `${STEPS[stepOf(o.status)]![2]}.`}</p>
        <RouteMap order={o} className="mx-auto mt-4 max-w-3xl" />
      </section>
      {lost && !["DELIVERED", "CANCELLED"].includes(o.status) && <p role="status" className="mt-4 rounded-xl bg-brass/25 p-3 font-medium">Live updates paused. Reconnecting.</p>}
      <div className="mt-10 grid gap-10 md:grid-cols-2 lg:gap-20">
        <section><h2 className="heading mb-5 text-2xl">Progress</h2><Timeline order={o} /><p className="mt-6 text-muted">Estimated at {o.eta_minutes} minutes. In this demo a simulator moves the order along in about five.</p><div className="mt-5"><CancelOrder order={o} onChange={setOrder} /></div></section>
        <section className="paper slip h-fit p-7"><h2 className="heading text-2xl">{o.restaurant.name}</h2><p className="figure mt-1 text-muted">{o.id}</p><ul className="mt-5 space-y-2">{o.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-4"><span>{i.quantity} × {i.name}</span><span className="figure">{rupees(i.unit_price * i.quantity)}</span></li>)}</ul><p className="mt-4 flex justify-between border-t border-dashed border-line pt-4 text-lg font-medium"><span>Total</span><span className="figure">{rupees(o.total)}</span></p><p className="mt-4 text-muted">Delivering to {o.deliver_to.address}</p></section>
      </div>
    </>
  );
}
function Loader() { const { id } = useParams<{ id: string }>(); const { data, error } = useApi<Order>(`/orders/${id}`); return error ? <h1 className="heading py-20 text-3xl">{error.message}</h1> : data ? <Track key={data.id} first={data} /> : <div className="h-96 animate-pulse rounded-2xl bg-raised" aria-busy="true" />; }
export default function OrderPage() { return <Page className="max-w-6xl"><Loader /></Page>; }
