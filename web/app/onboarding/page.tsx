"use client";
import { sceneUrl } from "@/lib/photos";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { mutate } from "swr";
import { AddressField, AllergenField, BudgetField, DietField, draftOf, saveDraft, type Draft } from "@/components/profile-fields";
import { Page } from "@/components/shell";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { useMe, type Profile } from "@/lib/api";

const STEPS = [DietField, AllergenField, AddressField, BudgetField];
const SCENES = ["thali-table", "spices", "dining-room", "chai-pour"];
function Steps({ me }: { me: Profile }) {
  const [draft, set] = useState<Draft>({ ...draftOf(me), diet: me.onboarded ? me.diet : "veg", address_line: "" });
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const router = useRouter(), toast = useToast();
  const Field = STEPS[step]!, last = step === STEPS.length - 1;
  async function finish() {
    setBusy(true);
    try {
      await mutate("/me", await saveDraft(draft), { revalidate: false });
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(next && /^\/(?![/\\])/.test(next) ? next : "/restaurants");
    } catch (e) { toast((e as Error).message, "bad"); setBusy(false); }
  }
  return (
    <div className="lg:grid lg:min-h-[calc(100dvh-4.25rem)] lg:grid-cols-[2fr_3fr]">
      <div aria-hidden className="grain relative h-36 overflow-hidden bg-raised lg:h-auto">
        <AnimatePresence initial={false}><motion.img key={step} src={sceneUrl(SCENES[step]!)} alt="" className="absolute inset-0 size-full object-cover" initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: .8, ease: [.22, .8, .2, 1] }} /></AnimatePresence>
        <div className="absolute inset-0 bg-gradient-to-t from-coal via-coal/20 to-transparent lg:bg-gradient-to-l" />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (last) void finish(); else setStep(step + 1); }} className="mx-auto flex w-full max-w-2xl flex-col justify-center px-4 py-10 sm:px-10">
        <h1 className="display text-[clamp(2.1rem,3.6vw,3.2rem)]">Hello {me.name.split(" ")[0]}. Four quick questions.</h1>
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step + 1} className="my-8 grid grid-cols-4 gap-2">{STEPS.map((_, i) => <span key={i} className="h-0.5 overflow-hidden bg-line"><span className={`block h-full origin-left bg-brass transition-transform duration-500 ${i <= step ? "" : "scale-x-0"}`} /></span>)}</div>
        <AnimatePresence mode="wait" initial={false}><motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: .18 }} className="min-h-72"><Field draft={draft} set={set} /></motion.div></AnimatePresence>
        <div className="mt-8 flex justify-between"><Button variant="ghost" onClick={() => setStep(step - 1)} className={step ? "" : "invisible"}>Back</Button><Button type="submit" size="lg" disabled={busy}>{last ? "Start ordering" : "Next"}</Button></div>
      </form>
    </div>
  );
}
export default function Onboarding() { const { data } = useMe(); return <Page flush className="pb-16 sm:pb-0">{data && <Steps me={data} />}</Page>; }
