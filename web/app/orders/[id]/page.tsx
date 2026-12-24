"use client";
import { useParams } from "next/navigation";
import { Page } from "@/components/shell";
import { useLiveOrder } from "@/components/order-flow";
import { CancelOrder, RouteMap, STEPS, stepOf, Timeline } from "@/components/tracker";
import { useApi, type Order } from "@/lib/api";
import { rupees } from "@/lib/utils";

function Track({ first }: { first: Order }) {
  const { order, setOrder, lost } = useLiveOrder(first.id, first);
  const o = order!;
  return (
    <>
      <section className="overflow-hidden rounded-3xl bg-burnt px-6 pb-4 pt-8 text-malai sm:px-10" aria-live="polite">
        <h1 className="display text-[clamp(2.4rem,6vw,4.5rem)]">{o.status === "CANCELLED" ? "Order cancelled" : STEPS[stepOf(o.status)]![1]}</h1>
        <p className="mt-3 text-xl">{o.status === "CANCELLED" ? "Nothing is coming, and nothing was charged." : `${STEPS[stepOf(o.status)]![2]}.`}</p>
        <RouteMap order={o} className="mx-auto mt-4 max-w-3xl" />
      </section>
      {lost && !["DELIVERED", "CANCELLED"].includes(o.status) && <p role="status" className="mt-4 rounded-xl bg-turmeric/25 p-3 font-medium">Live updates paused. Reconnecting.</p>}
      <div className="mt-10 grid gap-10 md:grid-cols-2">
        <section><h2 className="heading mb-5 text-2xl">Progress</h2><Timeline order={o} /><p className="mt-6 text-smoke">Estimated at {o.eta_minutes} minutes. In this demo a simulator moves the order along in about five.</p><div className="mt-5"><CancelOrder order={o} onChange={setOrder} /></div></section>
        <section className="slip h-fit bg-paper p-6"><h2 className="heading text-2xl">{o.restaurant.name}</h2><p className="figure mt-1 text-smoke">{o.id}</p><ul className="mt-5 space-y-2">{o.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-4"><span>{i.quantity} × {i.name}</span><span className="figure">{rupees(i.unit_price * i.quantity)}</span></li>)}</ul><p className="mt-4 flex justify-between border-t border-dashed border-crust pt-4 text-lg font-bold"><span>Total</span><span className="figure">{rupees(o.total)}</span></p><p className="mt-4 text-smoke">Delivering to {o.deliver_to.address}</p></section>
      </div>
    </>
  );
}
function Loader() { const { id } = useParams<{ id: string }>(); const { data, error } = useApi<Order>(`/orders/${id}`); return error ? <h1 className="heading py-20 text-3xl">{error.message}</h1> : data ? <Track key={data.id} first={data} /> : <div className="h-96 animate-pulse rounded-3xl bg-crust/50" aria-busy="true" />; }
export default function OrderPage() { return <Page className="max-w-5xl"><Loader /></Page>; }
