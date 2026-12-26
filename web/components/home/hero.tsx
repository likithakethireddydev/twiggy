"use client";
import { useGSAP } from "@gsap/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { leaveAsk } from "@/lib/genie";
import { cn } from "@/lib/utils";
import { SLIDES } from "@/lib/slides";
import { Header } from "../shell";
import { Button } from "../ui/button";

gsap.registerPlugin(useGSAP, ScrollTrigger);
const Stage = dynamic(() => import("./hero-stage"), { ssr: false });
const LAST = SLIDES.length - 1;
const hasWebGL = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };

/**
 * One number, `progress`, runs everything. Scrolling, dragging, arrows, keys and the dish names all move the page's
 * scroll position, and the scroll position sets the number. So the controls can never disagree with each other.
 */
export function Hero() {
  const root = useRef<HTMLElement>(null), strip = useRef<HTMLDivElement>(null), progress = useRef(0), trigger = useRef<ScrollTrigger>(null), tween = useRef<gsap.core.Tween>(null);
  const [active, setActive] = useState(0), [webgl, setWebgl] = useState<boolean | null>(null), [ready, setReady] = useState(false), [visible, setVisible] = useState(true);
  const still = useReducedMotion() ?? false;
  const slide = SLIDES[active]!;
  useEffect(() => setWebgl(hasWebGL()), []);

  useGSAP(() => {
    trigger.current = ScrollTrigger.create({
      trigger: root.current, start: "top top", end: "bottom bottom",
      snap: { snapTo: 1 / LAST, duration: { min: .25, max: .7 }, delay: .08, ease: "power2.inOut" },
      onUpdate: (s) => { progress.current = s.progress * LAST; const n = Math.round(progress.current); setActive((a) => (a === n ? a : n)); if (strip.current) strip.current.style.transform = `translate3d(${-progress.current * 100}vw,0,0)`; },
      onToggle: (s) => setVisible(s.isActive),
    });
    const watch = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting)); watch.observe(root.current!);
    return () => watch.disconnect();
  }, { scope: root });

  const scrollFor = (n: number) => { const t = trigger.current!; return t.start + ((t.end - t.start) * n) / LAST; };
  const go = useCallback((n: number) => {
    if (!trigger.current) return;
    const to = scrollFor(Math.max(0, Math.min(LAST, n))), from = { y: window.scrollY };
    tween.current?.kill();
    if (still) return window.scrollTo(0, to);
    tween.current = gsap.to(from, { y: to, duration: .95, ease: "power3.inOut", onUpdate: () => window.scrollTo(0, from.y) });
  }, [still]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!trigger.current?.isActive && window.scrollY > 4) return; if ((e.target as HTMLElement).closest("input,textarea,select")) return; if (e.key === "ArrowRight") { e.preventDefault(); go(Math.round(progress.current) + 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); go(Math.round(progress.current) - 1); } };
    addEventListener("keydown", key); return () => removeEventListener("keydown", key);
  }, [go]);
  const drag = useRef<{ x: number; y: number; t: number } | null>(null);
  const down = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("a,button")) return; tween.current?.kill(); drag.current = { x: e.clientX, y: window.scrollY, t: performance.now() }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { const d = drag.current; if (!d || !trigger.current) return; const per = scrollFor(1) - scrollFor(0); window.scrollTo(0, Math.max(scrollFor(0), Math.min(scrollFor(LAST), d.y - ((e.clientX - d.x) / (innerWidth * .62)) * per))); };
  const up = (e: React.PointerEvent) => { const d = drag.current; drag.current = null; if (!d) return; const dx = e.clientX - d.x, start = Math.round(((d.y - scrollFor(0)) / (scrollFor(LAST) - scrollFor(0))) * LAST); if (Math.abs(dx) > 4) go(Math.abs(dx) > 50 ? start - Math.sign(dx) * Math.max(1, Math.round(Math.abs(dx) / (innerWidth * .62))) : start); };

  return (
    <section ref={root} aria-roledescription="carousel" aria-label="Dishes on Twiggy" className="relative" style={{ height: `${100 + LAST * 72}svh` }}>
      <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="grain sticky top-0 h-svh cursor-grab touch-pan-y select-none overflow-hidden transition-[background-color] duration-1000 active:cursor-grabbing" style={{ backgroundColor: slide.colour }}>
        <div aria-hidden className="absolute inset-0" style={{ background: "radial-gradient(90% 80% at 68% 45%, transparent 30%, rgb(12 9 7 / .82) 100%)" }} />
        <div ref={strip} aria-hidden className="absolute left-0 top-[7%] flex will-change-transform lg:top-[9%]">{SLIDES.map((s) => <span key={s.slug} lang="hi" className="w-screen shrink-0 overflow-hidden whitespace-nowrap pl-[3vw] font-serif text-[clamp(4rem,13vw,13rem)] leading-[1.5] text-ivory/[.09]">{s.hindi}</span>)}</div>
        {webgl === false && SLIDES.map((s, i) => <img key={s.slug} src={`/hero/${s.slug}.webp`} alt="" className={cn("absolute inset-0 size-full object-cover transition-opacity duration-1000", i === active ? "opacity-70" : "opacity-0")} />)}
        {webgl && <div className={cn("absolute inset-0 transition-opacity duration-1000", ready ? "opacity-100" : "opacity-0")}><Stage progress={progress} still={still} active={visible} onReady={() => setReady(true)} /></div>}
        <div aria-hidden className="absolute inset-y-0 left-0 hidden w-[52%] bg-gradient-to-r from-coal/80 via-coal/45 to-transparent lg:block" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-coal from-35% via-coal/80 via-60% to-transparent lg:h-48 lg:from-0% lg:via-coal/40 lg:via-50%" />
        <Header over />

        <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-[88rem] flex-col justify-end px-4 pb-7 sm:px-8 lg:justify-center lg:pb-0">
          <h1 className="mb-5 max-w-[38ch] text-lg text-ivory/90 lg:mb-9 lg:text-xl">Say what you're hungry for. Twiggy finds it, checks it's safe for you, and asks before it orders.</h1>
          <div aria-live="polite" className="relative min-h-[8.6rem] lg:min-h-[15rem]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={slide.slug} initial={still ? { opacity: 0 } : { opacity: 0, x: 60, filter: "blur(6px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} exit={still ? { opacity: 0 } : { opacity: 0, x: -60, filter: "blur(6px)" }} transition={{ duration: .55, ease: [.22, .8, .2, 1] }}>
                <h2 className="display max-w-[9ch] text-[clamp(2.7rem,6.2vw,5.6rem)] max-lg:max-w-none">{slide.name}</h2>
                <p className="mt-3 max-w-[34ch] text-lg text-ivory/80 lg:mt-5 lg:text-xl">{slide.line}</p>
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="pointer-events-auto mt-5 flex flex-wrap gap-2.5 lg:mt-8"><Button asChild size="lg"><Link href={`/genie?q=${encodeURIComponent(slide.ask)}`} onClick={() => leaveAsk(slide.ask)}>Order this</Link></Button><Button asChild size="lg" variant="outline" className="border-ivory/35"><Link href="/genie">Ask for something else</Link></Button></div>
          <div className="pointer-events-auto mt-7 flex items-center gap-3 lg:absolute lg:inset-x-8 lg:bottom-8 lg:mt-0">
            <Button variant="outline" size="icon" className="border-ivory/35" onClick={() => go(active - 1)} disabled={active === 0} aria-label="Previous dish"><ArrowLeft size={18} /></Button>
            <Button variant="outline" size="icon" className="border-ivory/35" onClick={() => go(active + 1)} disabled={active === LAST} aria-label="Next dish"><ArrowRight size={18} /></Button>
            <ol className="ml-2 flex flex-1 items-end gap-1.5 lg:gap-4">{SLIDES.map((s, i) => <li key={s.slug} className="flex-1 lg:max-w-40"><button type="button" onClick={() => go(i)} aria-label={`Show ${s.name}`} aria-current={i === active || undefined} className="group block w-full py-2 text-left"><span className={cn("mb-2 hidden truncate transition-colors lg:block", i === active ? "text-ivory" : "text-ivory/70 group-hover:text-ivory/80")}>{s.name}</span><span className="block h-0.5 overflow-hidden bg-ivory/25"><span className={cn("block h-full origin-left bg-brass transition-transform duration-500", i <= active ? "scale-x-100" : "scale-x-0")} /></span></button></li>)}</ol>
          </div>
        </div>
      </div>
    </section>
  );
}
