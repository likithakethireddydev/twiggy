"use client";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DishPhoto } from "@/components/food";
import { Page } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { useApi, type Order } from "@/lib/api";
import { rupees } from "@/lib/utils";

function Confirmed() {
  const { id } = useParams<{ id: string }>();
  const { data: o, error } = useApi<Order>(`/orders/${id}`);
  const still = useReducedMotion();
  if (error) return <h1 className="heading py-20 text-3xl">{error.message}</h1>;
  if (!o) return <div className="h-96" aria-busy="true" />;
  return (
    <div className="grain relative isolate flex min-h-[calc(100dvh-4.25rem)] items-center overflow-hidden">
      <motion.div aria-hidden className="absolute inset-0 -z-20" initial={still ? false : { scale: 1.22 }} animate={{ scale: 1.03 }} transition={{ duration: 3.2, ease: [.16, 1, .3, 1] }}><DishPhoto name={o.items[0]!.name} frame="full" eager className="size-full" /></motion.div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-coal via-coal/75 to-coal/40 lg:bg-gradient-to-r lg:to-coal/10" />
      <div className="mx-auto grid w-full max-w-[88rem] items-center gap-12 px-4 py-16 sm:px-8 lg:grid-cols-[1.3fr_1fr]">
        <div><h1 className="display max-w-[10ch] text-[clamp(3rem,7vw,6rem)]">It's in the kitchen's hands</h1><p className="mt-6 max-w-[38ch] text-xl text-ivory/85">{o.restaurant.name} has your order. It should reach you in about {o.eta_minutes} minutes.</p><div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link href={`/orders/${o.id}`}>Track order</Link></Button><Button asChild size="lg" variant="outline" className="border-ivory/40"><Link href="/restaurants">Back to restaurants</Link></Button></div></div>
        <div className="mx-auto w-full max-w-sm overflow-hidden pt-1"><motion.div initial={still ? false : { y: "-101%" }} animate={{ y: 0 }} transition={{ duration: 1.5, delay: .5, ease: "linear" }} className="paper slip px-7 pt-7"><p className="font-serif text-2xl">{o.restaurant.name}</p><p className="figure text-muted">Order {o.id}</p><ul className="mt-5 space-y-2 border-y border-dashed border-line py-4">{o.items.map((i) => <li key={i.dish_id} className="flex justify-between gap-4"><span>{i.quantity} × {i.name}</span><span className="figure">{rupees(i.unit_price * i.quantity)}</span></li>)}</ul><p className="mt-4 flex items-baseline justify-between"><span className="text-lg">Total</span><span className="figure text-3xl">{rupees(o.total)}</span></p><p className="mt-3 text-muted">To {o.deliver_to.address}</p></motion.div></div>
      </div>
    </div>
  );
}
export default function ConfirmedPage() { return <Page flush className="pb-0 sm:pb-0"><Confirmed /></Page>; }
