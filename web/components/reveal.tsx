"use client";
import { motion, useReducedMotion } from "framer-motion";

/** Uncovers a photograph once, the first time it's seen. */
export function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const still = useReducedMotion();
  return <motion.div className={className} initial={still ? false : { clipPath: "inset(0% 0% 100% 0%)" }} whileInView={{ clipPath: "inset(0% 0% 0% 0%)" }} viewport={{ once: true, margin: "120px 0px -4% 0px" }} transition={{ duration: .75, delay, ease: [.22, .8, .2, 1] }}>{children}</motion.div>;
}
