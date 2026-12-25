"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DishPhoto } from "@/components/food";
import { Page } from "@/components/shell";
import { useLiveOrder } from "@/components/order-flow";
import { arrival, CancelOrder, isLive, Progress, RouteMap, statusName, STEPS, stepOf } from "@/components/tracker";
import { useApi, type Order } from "@/lib/api";
import { cn, rupees, time } from "@/lib/utils";

function Track({ first }: { first: Order }) {
  const { order, setOrder, lost } = useLiveOrder(first.id, first);
  const o = order!, live = isLive(o), gone = o.status === "CANCELLED", last = o.timeline.at(-1)!.at;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5" aria-live="polite">
        <div><p className="flex items-center gap-2.5 text-muted">{live && <span aria-hidden className={cn("size-2.5 rounded-full", lost ? "bg-chilli" : "animate-[blink_1.6s_ease-in-out_infinite] bg-leaf")} />}<span role="status">{!live ? `Order ${o.id}` : lost ? "Reconnecting to live updates" : `Order ${o.id}, updating live`}</span></p>
          <h1 className="display mt-2 text-[clamp(2.4rem,5vw,4rem)]">{statusName(o)}</h1>
          <p className="mt-2 text-xl text-ivory/85">{gone ? "Nothing is coming, and nothing was charged." : `${STEPS[stepOf(o.status)]![2]}.`}</p></div>
        <dl className="sm:text-right"><dt className="text-muted">{gone ? "Cancelled at" : o.status === "DELIVERED" ? "Delivered at" : "Estimated arrival"}</dt><dd className="figure text-[2.6rem] leading-tight">{live ? arrival(o) : time(last)}</dd>{live && <dd className="text-muted">about {o.eta_minutes} min from ordering</dd>}</dl>
      </header>
      <section aria-label="Delivery progress" className="mt-9 rounded-2xl border border-line bg-surface px-2 py-7 sm:px-8"><Progress order={o} /></section>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div><RouteMap order={o} className="aspect-[16/9]" />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4"><p className="max-w-[52ch] text-muted">This is a demo. A simulator on the server moves the order through each step in about five minutes, faster than the estimate.</p><CancelOrder order={o} onChange={setOrder} />{live && !o.can_cancel && <p className="text-muted">Cooking has started, so it can't be cancelled.</p>}</div></div>
        <section className="paper slip h-fit px-7 pt-7" aria-labelledby="slip"><h2 id="slip" className="heading text-2xl"><Link href={`/restaurants/${o.restaurant.id}`} className="underline-offset-4 hover:underline">{o.restaurant.name}</Link></h2><p className="figure mt-1 text-muted">{o.id}, placed {time(o.placed_at)}</p>
          <ul className="mt-5 space-y-3">{o.items.map((i) => <li key={i.dish_id} className="flex items-center gap-3"><DishPhoto name={i.name} className="h-12 w-16 shrink-0 rounded-md" /><span className="min-w-0 flex-1 leading-tight">{i.quantity} × {i.name}</span><span className="figure">{rupees(i.unit_price * i.quantity)}</span></li>)}</ul>
          <p className="mt-5 flex items-baseline justify-between border-t border-dashed border-line pt-4"><span className="text-lg">Total</span><span className="figure text-2xl">{rupees(o.total)}</span></p><p className="mt-4 text-muted">Deliver to</p><p>{o.deliver_to.address.includes(o.deliver_to.city) ? o.deliver_to.address : `${o.deliver_to.address}, ${o.deliver_to.city}`}</p></section>
      </div>
    </>
  );
}
function Loader() { const { id } = useParams<{ id: string }>(); const { data, error } = useApi<Order>(`/orders/${id}`); return error ? <h1 className="heading py-20 text-3xl">{error.message}</h1> : data ? <Track key={data.id} first={data} /> : <div className="h-96 animate-pulse rounded-2xl bg-raised" aria-busy="true" />; }
export default function OrderPage() { return <Page className="max-w-6xl"><Loader /></Page>; }
