"use client";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";

/** Leans a card toward the pointer in real perspective, with a light that follows. Touch and reduced motion get a still card. */
export function Tilt({ children, className, max = 7 }: { children: React.ReactNode; className?: string; max?: number }) {
  const still = useReducedMotion();
  const x = useMotionValue(.5), y = useMotionValue(.5), spring = { stiffness: 170, damping: 20 };
  const rx = useSpring(0, spring), ry = useSpring(0, spring);
  const glow = useMotionTemplate`radial-gradient(22rem circle at ${x}% ${y}%, rgb(255 226 180 / .17), transparent 65%)`;
  return (
    <motion.div className={cn("group/tilt relative [transform-style:preserve-3d]", className)} style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => { if (still || e.pointerType !== "mouse") return; const r = e.currentTarget.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height; x.set(px * 100); y.set(py * 100); ry.set((px - .5) * max * 2); rx.set((.5 - py) * max * 2); }}
      onPointerLeave={() => { rx.set(0); ry.set(0); }}>
      {children}
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/tilt:opacity-100" style={{ background: glow }} />
    </motion.div>
  );
}
