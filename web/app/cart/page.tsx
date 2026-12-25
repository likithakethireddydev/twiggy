"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CartLines, DietCheck } from "@/components/cart-lines";
import { GroupShare } from "@/components/group-share";
import { Checkout } from "@/components/order-flow";
import { Empty, Page } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { api, setCart, useApi, useCart, useMe, type Cart } from "@/lib/api";
import { rupees } from "@/lib/utils";

function CartView() {
  const { data: cart, error } = useCart();
  const { data: me } = useMe();
  const router = useRouter();
  useApi("/cart", { refreshInterval: cart?.items.some((i) => Object.keys(i.contributors).length) ? 5000 : 0 }); // friends may still be adding
  if (error) return <p role="alert" className="py-20 text-chilli">{error.message}</p>;
  if (!cart) return <div className="h-80 animate-pulse rounded-xl bg-raised" aria-busy="true" />;
  if (!cart.items.length) return <Empty dish="quinoa-salad" title="Your cart is empty"><p className="text-muted">Pick a restaurant, or tell Genie what you feel like.</p><div className="flex gap-2"><Button asChild><Link href="/genie">Ask Genie</Link></Button><Button asChild variant="outline"><Link href="/restaurants">See restaurants</Link></Button></div></Empty>;
  const other = cart.warnings.filter((w) => !w.startsWith("Menus don't") && !cart.items.some((i) => i.conflicts.includes(w)));
  return (
    <>
      <h1 className="display text-[clamp(2.2rem,4.2vw,3.4rem)]">Your cart</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16">
        <section aria-label="Dishes"><div className="flex items-baseline justify-between gap-4 border-b border-line pb-3"><h2 className="text-lg font-medium">From <Link href={`/restaurants/${cart.restaurant!.id}`} className="font-medium text-brass underline underline-offset-4">{cart.restaurant!.name}</Link></h2><button type="button" className="font-medium text-muted hover:text-chilli" onClick={async () => setCart(await api<Cart>("/cart", "DELETE"))}>Empty cart</button></div><CartLines cart={cart} /></section>
        <aside className="paper slip h-fit space-y-5 p-7 lg:sticky lg:top-24">
          <dl className="space-y-3"><div><dt className="text-muted">Deliver to</dt><dd className="font-medium">{me?.address_line}<Link href="/profile" className="ml-2 text-brass underline underline-offset-4">Change</Link></dd></div><div><dt className="text-muted">Arrives in</dt><dd className="figure text-lg">about {cart.eta_minutes} minutes</dd></div></dl>
          <DietCheck cart={cart} />
          {other.map((w) => <p key={w} className="rounded-xl bg-brass/25 p-3 font-medium">{w}</p>)}
          <div className="flex items-baseline justify-between border-t border-dashed border-line pt-4"><span className="text-lg font-medium">Total</span><span className="figure text-3xl">{rupees(cart.total)}</span></div>
          <p className="-mt-3 text-muted">Taxes and delivery are included.</p>
          <Checkout onPlaced={(o) => router.push(`/orders/${o.id}/confirmed`)} disabled={!cart.delivers_to_you || !cart.restaurant!.is_open || cart.items.some((i) => i.conflicts.length > 0)} />
          <GroupShare />
        </aside>
      </div>
    </>
  );
}
export default function CartPage() { return <Page className="max-w-6xl" scene="/scenes/spices.webp"><CartView /></Page>; }
