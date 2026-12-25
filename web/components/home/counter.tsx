"use client";
import { useReducedMotion } from "framer-motion";
import { Rotate3d } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Turn } from "./counter-stage";

const Stage = dynamic(() => import("./counter-stage"), { ssr: false });
/** Real objects, scanned from photographs. Drag to turn the counter; scrolling past turns it too. */
export function Counter() {
  const root = useRef<HTMLElement>(null), turn = useRef<Turn>({ target: -.5, velocity: 0 }), last = useRef<number | null>(null);
  const [near, setNear] = useState(false), [visible, setVisible] = useState(false);
  const still = useReducedMotion() ?? false;
  useEffect(() => {
    if (!document.createElement("canvas").getContext("webgl2")) return;
    const a = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: "700px" }), b = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting));
    a.observe(root.current!); b.observe(root.current!);
    let y = scrollY; const roll = () => { if (!still) turn.current.target += (scrollY - y) * .0011; y = scrollY; }; addEventListener("scroll", roll, { passive: true });
    return () => { a.disconnect(); b.disconnect(); removeEventListener("scroll", roll); };
  }, [still]);
  return (
    <section ref={root} aria-labelledby="counter" className="grain relative overflow-hidden bg-[#1f130c]">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(70%_70%_at_64%_52%,#5a2a12_0%,transparent_70%)]" />
      <div className="mx-auto grid max-w-[88rem] items-center gap-4 px-4 pb-16 pt-24 sm:px-8 lg:min-h-svh lg:grid-cols-[1fr_1.7fr] lg:py-0">
        <div className="pointer-events-none relative z-10 lg:pb-16"><h2 id="counter" className="display text-[clamp(2.4rem,4.6vw,4.2rem)]">It starts with what's on the counter</h2><p className="mt-5 max-w-[40ch] text-lg text-ivory/80">Every dish on Twiggy lists its allergens. Tell us yours once, and a dish that contains one can't reach your cart. Not through search, not through a friend's link, and not through a very persuasive chat.</p><p className="mt-6 flex items-center gap-2 text-brass"><Rotate3d size={19} />Drag to turn the counter</p></div>
        <div className="h-[62svh] cursor-grab touch-pan-y active:cursor-grabbing lg:absolute lg:inset-0 lg:h-full" role="img" aria-label="A brass pot, a pan, onions, ginger, limes and a pomegranate on a wooden board" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "ArrowLeft") turn.current.velocity = -.05; else if (e.key === "ArrowRight") turn.current.velocity = .05; else return; e.preventDefault(); }}
          onPointerDown={(e) => { last.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (last.current === null) return; const dx = e.clientX - last.current; last.current = e.clientX; turn.current.target += dx * .008; turn.current.velocity = dx * .0016; }} onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}>
          {near && <Stage turn={turn} still={still} active={visible} />}
        </div>
      </div>
    </section>
  );
}
