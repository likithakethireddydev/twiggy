import Link from "next/link";
import { Hero } from "@/components/hero";
import { Logo } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { VegMark } from "@/components/food";
import { CUISINE_DISH } from "@/lib/utils";

const CHECKS = [
  ["Your allergens", "A dish that lists one never reaches your cart, whoever asks for it."],
  ["Your diet", "Vegetarian, Jain or eggetarian. A chat can make it stricter, never looser."],
  ["Your limits", "Say “under ₹300” or “in 30 minutes” and the preview fails if it can't keep to it."],
  ["Your yes", "Genie shows the total and waits. Above ₹2,000, or over your budget, it asks twice."],
];

export default function Home() {
  return (
    <>
      <Hero />
      <main>
        <section className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-20 lg:py-28">
          <div>
            <h2 className="display max-w-[13ch] text-[clamp(2.2rem,4.6vw,4rem)]">Four checks before a rupee moves</h2>
            <dl className="mt-10 divide-y divide-crust border-y border-crust">
              {CHECKS.map(([term, text]) => <div key={term} className="grid gap-1 py-5 sm:grid-cols-[11rem_1fr]"><dt className="text-lg font-bold">{term}</dt><dd className="max-w-prose text-smoke">{text}</dd></div>)}
            </dl>
          </div>
          <div className="relative flex items-center justify-center">
            <div className="absolute inset-x-6 bottom-6 top-24 rounded-[2.5rem] bg-turmeric lg:inset-x-0" aria-hidden />
            <figure className="relative w-full max-w-sm">
              <img src="/food/masala-dosa.webp" alt="Masala dosa on a banana leaf with sambar and chutneys" className="cutout relative z-10 mx-auto -mb-10 w-[88%]" />
              <div className="slip bg-paper px-6 pt-14">
                <p className="flex items-center gap-2 text-lg font-bold"><VegMark type="veg" />Masala Dosa</p>
                <ul className="mt-3 space-y-1.5 text-smoke"><li>No peanuts, as you asked</li><li>Under your ₹300 limit</li><li>Close enough to arrive in time</li></ul>
                <p className="mt-5 border-t border-dashed border-crust pt-4 font-semibold">Shall I place this order?</p>
              </div>
              <figcaption className="sr-only">An example of the slip Genie shows before it orders</figcaption>
            </figure>
          </div>
        </section>

        <section className="bg-charcoal py-20 text-malai lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <h2 className="display text-[clamp(2.2rem,4.6vw,4rem)]">Or have a look around</h2>
            <p className="mt-4 max-w-[52ch] text-xl text-malai/80">120 restaurants in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.</p>
            <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4">
              {Object.entries(CUISINE_DISH).map(([cuisine, dish]) => (
                <li key={cuisine}><Link href={`/restaurants?cuisine=${encodeURIComponent(cuisine)}`} className="group block"><img src={`/food/${dish}.webp`} alt="" loading="lazy" className="aspect-square w-full object-contain transition-transform duration-500 ease-out group-hover:rotate-6 group-hover:scale-[1.04]" /><span className="mt-2 block text-center text-xl font-bold group-hover:text-turmeric">{cuisine}</span></Link></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:py-28">
          <div>
            <h2 className="display max-w-[14ch] text-[clamp(2.2rem,4.6vw,4rem)]">Already talk to another assistant?</h2>
            <p className="mt-5 max-w-[48ch] text-xl text-smoke">Twiggy is an MCP server. Connect Claude, Cursor or any assistant that speaks MCP, and it gets the same eight tools as Genie, with the same rules.</p>
            <Button asChild size="lg" className="mt-7"><Link href="/profile#assistants">Connect an assistant</Link></Button>
          </div>
          <ol className="rounded-2xl bg-kiln p-6 text-malai sm:p-8" aria-label="The tools, in the order an order uses them">
            {[["search_restaurants", "finds dishes you can eat"], ["get_menu", "marks what's safe for you"], ["add_to_cart", "refuses what isn't"], ["view_cart", "shows the running total"], ["preview_order", "gives a one-time confirmation"], ["place_order", "won't work without it"], ["track_order", "follows it to your door"], ["cancel_order", "until cooking starts"]].map(([tool, what]) => (
              <li key={tool} className="grid border-b border-malai/15 py-2.5 last:border-0 sm:grid-cols-[13rem_1fr]"><code className="font-sans font-bold text-turmeric">{tool}</code><span className="text-malai/80">{what}</span></li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="border-t border-crust"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-6"><Logo className="text-burnt" /><p className="text-smoke">A demo. No real food, restaurants or payments.</p></div></footer>
    </>
  );
}
