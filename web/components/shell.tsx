"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShoppingBag, UserRound } from "lucide-react";
import { useEffect } from "react";
import { useCart, useMe } from "@/lib/api";
import { sceneUrl } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { DishPhoto } from "./food";
import { Button } from "./ui/button";

export function Logo({ className }: { className?: string }) {
  // A sprig that is also a T: two leaves on a twig.
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2 font-serif text-[1.7rem] leading-none", className)} aria-label="Twiggy home">
      <svg viewBox="0 0 32 32" className="size-7 text-brass" aria-hidden><path d="M16 29V13" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /><path d="M15.4 14C14 6.500 8.200 4 2.500 5.200 3.700 11.800 8.700 15.400 15.400 14ZM16.600 14C18 6.500 23.800 4 29.500 5.200 28.300 11.800 23.300 15.400 16.600 14Z" fill="currentColor" /></svg>
      Twiggy
    </Link>
  );
}
const LINKS = [["/restaurants", "Restaurants"], ["/genie", "Genie"], ["/orders", "Orders"]] as const;
export function Header({ over }: { over?: boolean }) {
  const path = usePathname();
  const { data: me } = useMe();
  const { data: cart } = useCart();
  return (
    <header className={cn("z-40", over ? "absolute inset-x-0 top-0" : "sticky top-0 border-b border-line/70 bg-ground/85 backdrop-blur-lg")}>
      <div className="mx-auto flex h-[4.25rem] max-w-[88rem] items-center gap-1 px-4 sm:px-8">
        <Logo className="mr-auto" />
        <nav aria-label="Main" className="hidden items-center sm:flex">
          {LINKS.map(([href, label]) => { const here = path.startsWith(href); return <Link key={href} href={href} aria-current={here ? "page" : undefined} className={cn("relative px-4 py-2 transition-colors hover:text-brass", here && "text-brass")}>{label}</Link>; })}
        </nav>
        {me ? (
          <>
            <Link href="/cart" className="relative grid size-11 place-items-center rounded-full hover:bg-raised/80" aria-label={`Cart, ${cart?.item_count ?? 0} items`}><ShoppingBag size={20} strokeWidth={1.6} />{!!cart?.item_count && <span className="figure absolute right-0.5 top-0.5 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-brass px-1 text-[.8rem] text-coal">{cart.item_count}</span>}</Link>
            <Link href="/profile" className="grid size-11 place-items-center rounded-full hover:bg-raised/80" aria-label="Your profile"><UserRound size={20} strokeWidth={1.6} /></Link>
          </>
        ) : <Button asChild size="sm" variant={over ? "ivory" : "outline"} className="ml-2"><Link href="/login">Log in</Link></Button>}
      </div>
    </header>
  );
}
export function TabBar() {
  const path = usePathname();
  return <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} className={cn("py-3.5 text-center", path.startsWith(href) ? "text-brass" : "text-muted")}>{label}</Link>)}</nav>;
}
/** Pages behind a login. Sends you back where you were heading. `scene` lights the top of the page with a photograph. */
export function Page({ children, className, wide, bare, flush, scene }: { children: React.ReactNode; className?: string; wide?: boolean; bare?: boolean; flush?: boolean; scene?: string }) {
  const { data: me, error, mutate } = useMe();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (error?.status === 401) router.replace(`/login?next=${encodeURIComponent(path + window.location.search)}`);
    else if (me && !me.onboarded && path !== "/onboarding") router.replace("/onboarding");
  }, [me, error, router, path]);
  if (error && error.status !== 401) return <><Header /><main className="mx-auto max-w-xl px-4 py-24"><h1 className="heading text-3xl">Twiggy can't load right now</h1><p className="my-4 text-muted">{error.message}</p><Button onClick={() => mutate()}>Try again</Button></main></>;
  return (
    <>
      <Header />
      {scene && <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden"><img src={sceneUrl(scene)} alt="" className="size-full object-cover opacity-30 blur-[2px]" /><div className="absolute inset-0 bg-gradient-to-b from-ground/40 via-ground/70 to-ground" /></div>}
      {bare ? (me?.onboarded ? children : null) : <main className={cn(flush ? "pb-28 sm:pb-20" : "mx-auto px-4 pb-28 pt-10 sm:px-8 sm:pb-20", !flush && (wide ? "max-w-[88rem]" : "max-w-4xl"), className)}>{me && (me.onboarded || path === "/onboarding") ? children : <div className="h-64" aria-busy="true" />}</main>}
      {!bare && path !== "/onboarding" && <TabBar />}
    </>
  );
}
export const Empty = ({ dish, title, children }: { dish: string; title: string; children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-4 py-16 text-center"><DishPhoto name={dish} className="size-44 rounded-full opacity-80" /><h2 className="heading text-3xl">{title}</h2>{children}</div>
);
