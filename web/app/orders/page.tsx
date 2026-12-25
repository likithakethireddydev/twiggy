"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DishPhoto } from "@/components/food";
import { Empty, Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { STEPS, stepOf } from "@/components/tracker";
import { Button } from "@/components/ui/button";
import { api, setCart, useApi, type Cart, type Order } from "@/lib/api";
import { cn, day, rupees } from "@/lib/utils";

function Orders() {
  const { data, error } = useApi<Order[]>("/orders", { refreshInterval: 15_000 });
  const router = useRouter(), toast = useToast();
  async function again(o: Order) { try { const { cart, skipped } = await api<{ cart: Cart; skipped: string[] }>(`/orders/${o.id}/reorder`, "POST"); void setCart(cart); if (skipped.length) toast(`Some dishes were left out. ${skipped.join(" ")}`, "bad"); router.push("/cart"); } catch (e) { toast((e as Error).message, "bad"); } }
  if (error) return <p role="alert" className="py-20 text-chilli">{error.message}</p>;
  if (!data) return <div className="h-80 animate-pulse rounded-xl bg-raised" aria-busy="true" />;
  if (!data.length) return <Empty dish="veg-thali" title="No orders yet"><p className="text-muted">Your orders will show up here, ready to repeat.</p><Button asChild><Link href="/restaurants">Find something to eat</Link></Button></Empty>;
  return (
    <><h1 className="display text-[clamp(2.2rem,4.2vw,3.4rem)]">Your orders</h1>
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {data.map((o) => { const live = !["DELIVERED", "CANCELLED"].includes(o.status); return (
          <li key={o.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-6">
            <DishPhoto name={o.items[0]!.name} className={cn("h-24 w-32 rounded-lg", o.status === "CANCELLED" && "opacity-50 grayscale")} />
            <div className="min-w-0 flex-1 basis-60"><p className={cn("font-medium", live ? "text-brass" : "text-muted")}>{o.status === "CANCELLED" ? "Cancelled" : STEPS[stepOf(o.status)]![1]}, {day(o.placed_at)}</p><h2 className="heading text-2xl"><Link href={`/orders/${o.id}`} className="hover:text-brass">{o.restaurant.name}</Link></h2><p className="text-muted">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p></div>
            <span className="figure text-xl">{rupees(o.total)}</span>
            {live ? <Button asChild><Link href={`/orders/${o.id}`}>Track</Link></Button> : <Button variant="outline" onClick={() => again(o)}>Order again</Button>}
          </li>); })}
      </ul></>
  );
}
export default function OrdersPage() { return <Page className="max-w-5xl" scene="/scenes/thali-table.webp"><Orders /></Page>; }
