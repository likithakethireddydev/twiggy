"use client";
import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DishImage } from "@/components/food";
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
    <div className="grid items-center gap-10 py-6 md:grid-cols-2">
      <motion.div initial={still ? false : { y: -60, rotate: -14, scale: .8 }} animate={{ y: 0, rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 120, damping: 13 }}><DishImage name={o.items[0]!.name} size={600} priority className="w-full" /></motion.div>
      <div><h1 className="display text-[clamp(2.6rem,6vw,4.4rem)]">It's in the kitchen's hands</h1><p className="mt-5 text-xl text-smoke">{o.restaurant.name} has your order. {o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}, {rupees(o.total)}, about {o.eta_minutes} minutes to {o.deliver_to.address}.</p><p className="figure mt-3 text-smoke">Order {o.id}</p><div className="mt-8 flex flex-wrap gap-2"><Button asChild size="lg"><Link href={`/orders/${o.id}`}>Track order</Link></Button><Button asChild size="lg" variant="outline"><Link href="/restaurants">Back to restaurants</Link></Button></div></div>
    </div>
  );
}
export default function ConfirmedPage() { return <Page className="max-w-5xl"><Confirmed /></Page>; }
