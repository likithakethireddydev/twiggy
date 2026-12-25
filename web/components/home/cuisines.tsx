"use client";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useRef } from "react";
import { cn, CUISINE } from "@/lib/utils";
import { DishPhoto } from "../food";

gsap.registerPlugin(useGSAP, ScrollTrigger);
const SHAPE = ["h-[84%] w-[32rem] self-start", "h-[64%] w-[24rem] self-end", "h-[90%] w-[29rem] self-center", "h-[68%] w-[37rem] self-start", "h-[78%] w-[25rem] self-end", "h-[86%] w-[31rem] self-start", "h-[62%] w-[34rem] self-end", "h-[92%] w-[30rem] self-center"];

/** On a wide screen, scrolling down walks sideways along the wall. On a phone it's an ordinary swipe. */
export function Cuisines() {
  const root = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
      const distance = () => track.current!.scrollWidth - innerWidth;
      const walk = gsap.to(track.current, { x: () => -distance(), ease: "none", scrollTrigger: { trigger: root.current, start: "top top", end: () => `+=${distance()}`, pin: true, scrub: .6, invalidateOnRefresh: true, anticipatePin: 1 } });
      gsap.utils.toArray<HTMLElement>("[data-inner]", root.current).forEach((el) => gsap.fromTo(el, { xPercent: -9 }, { xPercent: 9, ease: "none", scrollTrigger: { trigger: el.parentElement, containerAnimation: walk, start: "left right", end: "right left", scrub: true } }));
    });
    return () => mm.revert();
  }, { scope: root });
  return (
    <section ref={root} aria-labelledby="cuisines" className="relative overflow-hidden bg-coal">
      <div ref={track} className="no-bar flex gap-4 overflow-x-auto px-4 pb-16 pt-24 max-lg:snap-x max-lg:snap-mandatory max-lg:scroll-pl-4 sm:max-lg:scroll-pl-8 sm:px-8 lg:h-svh lg:w-max lg:gap-12 lg:overflow-visible lg:py-[7vh] lg:pl-[8vw] lg:pr-[10vw] motion-reduce:lg:w-auto motion-reduce:lg:overflow-x-auto">
        <div className="flex w-[78vw] max-w-md shrink-0 snap-start flex-col justify-center lg:w-[27rem] lg:max-w-none"><h2 id="cuisines" className="display text-[clamp(2.4rem,4.6vw,4.2rem)]">Eight kitchens, one long table</h2><p className="mt-5 max-w-[36ch] text-lg text-muted">120 restaurants across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Walk along it.</p></div>
        {Object.entries(CUISINE).map(([name, { dish, line }], i) => (
          <Link key={name} href={`/restaurants?cuisine=${encodeURIComponent(name)}`} draggable={false} className={cn("group relative block shrink-0 snap-start overflow-hidden rounded-[4px] max-lg:h-[62svh]! max-lg:w-[72vw]! max-lg:self-center max-lg:max-w-sm", SHAPE[i])}>
            <div data-inner className="absolute inset-y-0 -inset-x-[12%]"><DishPhoto name={dish} tall={i !== 3 && i !== 6} frame="panel" className="size-full transition-transform duration-[1200ms] ease-(--ease-pour) group-hover:scale-[1.05]" /></div>
            <div className="absolute inset-0 bg-gradient-to-t from-coal/95 via-coal/15 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6"><h3 className="heading text-[2rem]">{name}</h3><p className="mt-1 text-ivory/80">{line}</p></div>
          </Link>
        ))}
      </div>
    </section>
  );
}
