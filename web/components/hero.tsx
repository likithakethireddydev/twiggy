"use client";
import dynamic from "next/dynamic";
import { useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { HERO_DISHES, type HeroDish } from "@/lib/hero-dishes";
import { Header } from "./shell";
import { Button } from "./ui/button";

const Scene = dynamic(() => import("./hero-scene"), { ssr: false });
const RULES: { id: string; label: string; blocks: (d: HeroDish) => boolean; say: string }[] = [
  { id: "veg", label: "Vegetarian", blocks: (d) => !d.veg, say: "vegetarian" }, { id: "jain", label: "Jain", blocks: (d) => !d.jain, say: "jain" },
  ...(["dairy", "gluten", "peanut", "soy"] as const).map((a) => ({ id: a, label: `No ${a === "peanut" ? "peanuts" : a}`, blocks: (d: HeroDish) => (d.allergens as readonly string[]).includes(a), say: `no ${a === "peanut" ? "peanuts" : a}` })),
];
const hasWebGL = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };

export function Hero() {
  const [on, setOn] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const still = useReducedMotion() ?? false;
  const router = useRouter();
  useEffect(() => setWebgl(hasWebGL()), []);
  const active = RULES.filter((r) => on.includes(r.id));
  const isSafe = (d: HeroDish) => !active.some((r) => r.blocks(d));
  const left = HERO_DISHES.filter(isSafe).length;
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const q = [text.trim() || (active.length ? "Find me something good" : ""), ...active.map((r) => r.say)].filter(Boolean).join(", ");
    router.push(q ? `/genie?q=${encodeURIComponent(q)}` : "/genie");
  };
  return (
    <section className="relative isolate flex min-h-[max(43rem,100svh)] flex-col overflow-hidden bg-burnt text-malai lg:min-h-[max(40rem,94svh)]" style={{ backgroundImage: "radial-gradient(60rem 44rem at 74% 42%, #d8641c 0%, transparent 68%), radial-gradient(50rem 30rem at 0% 110%, #8f3206 0%, transparent 70%)" }}>
      <Header over />
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[41%] md:h-full" aria-hidden>
        {webgl && <Scene isSafe={isSafe} still={still} />}
        {webgl === false && <img src="/food/hyderabadi-chicken-biryani.webp" alt="" className="cutout absolute right-[8%] top-[16%] w-[min(60vw,36rem)]" />}
      </div>
      <div className="mx-auto mt-auto flex w-full max-w-7xl flex-col px-4 pb-9 sm:px-6 lg:my-auto lg:pb-6 lg:pt-24">
        <h1 className="display max-w-[9ch] text-[clamp(2.9rem,7.6vw,7rem)]">Order food by saying it.</h1>
        <p className="mt-5 max-w-[34ch] text-xl leading-snug lg:text-2xl">Genie finds dishes that fit your diet, your budget and your clock. Then it asks before it orders.</p>
        <form onSubmit={go} className="mt-7 flex max-w-[34rem] gap-2 rounded-2xl bg-malai p-2 text-charcoal shadow-lift">
          <label htmlFor="ask" className="sr-only">What do you want to eat?</label>
          <input id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="Something spicy under ₹300" maxLength={300} className="min-w-0 flex-1 rounded-xl bg-transparent px-4 text-lg placeholder:text-smoke focus:outline-none" />
          <Button type="submit" size="lg" className="max-xs:px-4" aria-label="Ask Genie">Ask Genie<ArrowRight size={20} className="max-xs:hidden" /></Button>
        </form>
        <fieldset className="mt-5 max-w-[34rem]">
          <legend className="mb-2.5 font-semibold">Try it on the food: what can't you eat?</legend>
          <div className="flex flex-wrap gap-2">
            {RULES.map((r) => {
              const pressed = on.includes(r.id);
              return <button key={r.id} type="button" aria-pressed={pressed} onClick={() => setOn(pressed ? on.filter((x) => x !== r.id) : [...on, r.id])} className={cn("rounded-full px-4 py-2 font-semibold transition-colors", pressed ? "bg-malai text-kiln" : "glass hover:bg-malai/25")}>{r.label}</button>;
            })}
          </div>
          <p aria-live="polite" className="mt-3 min-h-6">{active.length > 0 && (left === HERO_DISHES.length ? "All seven dishes here are fine for you." : `${left} of these seven dishes ${left === 1 ? "is" : "are"} left. Genie filters the whole menu the same way.`)}</p>
        </fieldset>
      </div>
    </section>
  );
}
