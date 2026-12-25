import { sceneUrl } from "@/lib/photos";
import Link from "next/link";
import { Counter } from "@/components/home/counter";
import { Cuisines } from "@/components/home/cuisines";
import { GenieIntro } from "@/components/home/genie-intro";
import { Hero } from "@/components/home/hero";
import { Popular } from "@/components/home/popular";
import { Logo } from "@/components/shell";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <main>
        <Hero /><Cuisines /><Counter /><GenieIntro /><Popular />
        <section className="relative isolate overflow-hidden">
          <img src={sceneUrl("thali-table")} alt="A table laid with curries, rice and thalis" loading="lazy" className="absolute inset-0 -z-10 size-full object-cover" /><div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-coal via-coal/75 to-coal/10" /><div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-coal to-transparent" />
          <div className="mx-auto max-w-[88rem] px-4 py-32 sm:px-8 lg:py-48">
            <h2 className="display max-w-[13ch] text-[clamp(2.6rem,5.6vw,5rem)]">The table's laid. What are you having?</h2>
            <div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg"><Link href="/genie">Ask Genie</Link></Button><Button asChild size="lg" variant="outline" className="border-ivory/40"><Link href="/restaurants">See restaurants</Link></Button></div>
            <p className="mt-14 max-w-[46ch] text-ivory/80">Prefer Claude, Cursor or another assistant? Twiggy speaks MCP, so it can order for you under the same rules. <Link href="/profile#assistants" className="text-brass underline underline-offset-4">Connect one</Link></p>
          </div>
        </section>
      </main>
      <footer className="border-t border-line bg-coal"><div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-9 sm:px-8"><Logo /><p className="text-muted">A demo: no real food, restaurants or payments. Photos show the kind of dish, not a restaurant's own plate. <Link href="/credits" className="text-ink underline underline-offset-4">Photo and 3D credits</Link></p></div></footer>
    </>
  );
}
