"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShoppingBag, UserRound } from "lucide-react";
import { useEffect } from "react";
import { useCart, useMe } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export function Logo({ className }: { className?: string }) {
  // A sprig that is also a T: two leaves on a twig.
  return (
    <Link href="/" className={cn("display inline-flex items-center gap-2 text-[1.65rem]", className)} aria-label="Twiggy home">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden><path d="M16 29V13" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><path d="M15.4 14C14 6.500 8.200 4 2.500 5.200 3.700 11.800 8.700 15.400 15.400 14ZM16.600 14C18 6.500 23.800 4 29.500 5.200 28.300 11.800 23.300 15.400 16.600 14Z" fill="currentColor" /></svg>
      twiggy
    </Link>
  );
}

const LINKS = [["/restaurants", "Restaurants"], ["/genie", "Genie"], ["/orders", "Orders"]] as const;
export function Header({ over }: { over?: boolean }) {
  const path = usePathname();
  const { data: me } = useMe();
  const { data: cart } = useCart();
  return (
    <header className={cn("z-40", over ? "absolute inset-x-0 top-0 text-malai" : "sticky top-0 border-b border-crust bg-malai/90 backdrop-blur-md")}>
      <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Logo className={cn("mr-auto", !over && "text-burnt")} />
        <nav aria-label="Main" className="hidden items-center sm:flex">
          {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} className={cn("rounded-lg px-3.5 py-2 font-semibold transition-colors", over ? "hover:bg-malai/15" : "hover:text-burnt", path.startsWith(href) && "text-burnt")}>{label}</Link>)}
        </nav>
        {me ? (
          <>
            <Link href="/cart" className={cn("relative grid size-11 place-items-center rounded-lg", over ? "hover:bg-malai/15" : "hover:bg-crust/50")} aria-label={`Cart, ${cart?.item_count ?? 0} items`}>
              <ShoppingBag size={22} />{!!cart?.item_count && <span className="figure absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-turmeric px-1 text-sm text-kiln">{cart.item_count}</span>}
            </Link>
            <Link href="/profile" className={cn("grid size-11 place-items-center rounded-lg", over ? "hover:bg-malai/15" : "hover:bg-crust/50")} aria-label="Your profile"><UserRound size={22} /></Link>
          </>
        ) : <Button asChild size="sm" variant={over ? "cream" : "primary"} className="ml-1"><Link href="/login">Log in</Link></Button>}
      </div>
    </header>
  );
}
export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-crust bg-paper pb-[env(safe-area-inset-bottom)] sm:hidden">
      {LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} className={cn("py-3.5 text-center font-semibold", path.startsWith(href) ? "text-burnt" : "text-smoke")}>{label}</Link>)}
    </nav>
  );
}

/** Pages behind a login. Sends you back where you were heading. */
export function Page({ children, className, wide, bare }: { children: React.ReactNode; className?: string; wide?: boolean; bare?: boolean }) {
  const { data: me, error, mutate } = useMe();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (error?.status === 401) router.replace(`/login?next=${encodeURIComponent(path + window.location.search)}`);
    else if (me && !me.onboarded && path !== "/onboarding") router.replace("/onboarding");
  }, [me, error, router, path]);
  if (error && error.status !== 401) return <><Header /><main className="mx-auto max-w-xl px-4 py-24"><h1 className="heading text-3xl">Twiggy can't load right now</h1><p className="my-4 text-smoke">{error.message}</p><Button onClick={() => mutate()}>Try again</Button></main></>;
  return (
    <>
      <Header />
      {bare ? (me?.onboarded ? children : null) : <main className={cn("mx-auto px-4 pb-28 pt-8 sm:px-6 sm:pb-16", wide ? "max-w-7xl" : "max-w-4xl", className)}>{me && (me.onboarded || path === "/onboarding") ? children : <div className="h-64" aria-busy="true" />}</main>}
      {!bare && <TabBar />}
    </>
  );
}
export const Empty = ({ dish, title, children }: { dish: string; title: string; children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-4 py-16 text-center"><img src={`/food/${dish}.webp`} alt="" className="cutout w-44 opacity-90 saturate-[.7]" /><h2 className="heading text-2xl">{title}</h2>{children}</div>
);
