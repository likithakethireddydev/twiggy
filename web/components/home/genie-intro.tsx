"use client";
import { sceneUrl } from "@/lib/photos";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { DishPhoto, VegMark } from "../food";
import { GenieWisp } from "../genie-wisp";
import { Button } from "../ui/button";

gsap.registerPlugin(useGSAP, ScrollTrigger);
const STEPS = [["Searched menus", "Leaves out every dish with peanuts"], ["Checked the limits", "Under ₹300, here within 30 minutes"], ["Added it to the cart", "Checked a second time on the way in"], ["Prepared the preview", "Nothing is ordered yet"]];

/** An example conversation that writes itself as you scroll, then waits, exactly as Genie does. */
export function GenieIntro() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const wide = matchMedia("(min-width: 1024px)").matches;
      gsap.from("[data-say]", { opacity: 0, y: 50, scrollTrigger: { trigger: "[data-stage]", start: "top 55%", end: "top 5%", scrub: .5 } });
      const tl = gsap.timeline({ defaults: { ease: "power2.out", duration: 1 }, scrollTrigger: { trigger: "[data-stage]", start: wide ? "top top" : "top 70%", end: wide ? "+=190%" : "bottom 85%", pin: wide, scrub: .5, anticipatePin: 1 } });
      tl.from("[data-step]", { opacity: .14, x: -14, stagger: .7 }).from("[data-tick]", { scale: 0, stagger: .7, ease: "back.out(2)" }, "<.35").from("[data-slip]", { yPercent: 28, opacity: 0, rotate: 3, duration: 1.6 }).to("[data-photo]", { scale: 1.12, duration: 2 }, "<").from("[data-wait]", { opacity: 0, y: 14 }).to({}, { duration: .8 });
    });
    return () => mm.revert();
  }, { scope: root });
  return (
    <section ref={root} aria-labelledby="genie" className="relative bg-coal">
      <div data-stage className="relative overflow-hidden lg:h-svh">
        <img src={sceneUrl("chai-pour")} alt="" aria-hidden className="absolute inset-0 size-full object-cover opacity-[.16] blur-sm" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-coal via-coal/80 to-coal/50" />
        <GenieWisp className="absolute bottom-[-6%] left-[17%] h-[95%] w-[62%] opacity-80 max-lg:opacity-55 max-lg:left-[38%] max-lg:top-0 max-lg:h-[34rem] max-lg:w-[90%]" busy />
        <div className="relative mx-auto grid h-full max-w-[88rem] items-center gap-12 px-4 py-24 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:py-0">
          <div className="lg:pr-[14%]"><h2 id="genie" className="display text-[clamp(2.8rem,5.6vw,5.2rem)]">Meet Genie</h2><p className="mt-5 max-w-[38ch] text-xl text-ivory/85">It grants food wishes, within reason. Ask in English or Hinglish, type or talk, and change your mind as often as you like.</p><p className="mt-4 max-w-[38ch] text-lg text-muted">What it can't do is spend your money without a clear yes. Not “ok”. Not a thumbs up. Yes.</p><Button asChild size="lg" className="mt-8"><Link href="/genie">Talk to Genie</Link></Button></div>
          <figure className="mx-auto w-full max-w-md lg:mr-[6%]">
            <p data-say className="ml-auto w-fit max-w-[90%] rounded-3xl rounded-br-md bg-raised px-5 py-3 text-lg">Something spicy under ₹300, here in 30 minutes. No peanuts.</p>
            <ol className="my-6 space-y-3 pl-1">{STEPS.map(([a, b]) => <li key={a} data-step className="flex gap-3"><span data-tick className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-leaf text-coal"><Check size={13} strokeWidth={3} /></span><span><span className="block">{a}</span><span className="block text-muted">{b}</span></span></li>)}</ol>
            <div data-slip className="paper slip shadow-lift"><div className="h-36 overflow-hidden"><div data-photo className="size-full"><DishPhoto name="Kadai Paneer" frame="panel" className="size-full object-[50%_60%]" /></div></div><div className="px-5 pt-4"><p className="flex items-center gap-2 text-lg"><VegMark type="veg" />Kadai Paneer</p><p data-wait className="mt-3 flex items-center justify-between border-t border-dashed border-line pt-3"><span className="font-serif text-xl">Shall I place this order?</span><span className="rounded-full bg-ember px-4 py-1.5 text-ivory">Yes</span></p></div></div>
            <figcaption data-wait className="mt-3 text-center text-muted">An example. Genie works from live menus.</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
