"use client";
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
    <form onSubmit={(e) => { e.preventDefault(); if (last) void finish(); else setStep(step + 1); }} className="mx-auto max-w-2xl">
      <h1 className="display text-[clamp(2.4rem,6vw,3.6rem)]">Hello {me.name.split(" ")[0]}. Four quick questions.</h1>
      <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step + 1} className="my-9 grid grid-cols-4 gap-2">{STEPS.map((_, i) => <span key={i} className={`h-2 rounded-full transition-colors ${i <= step ? "bg-burnt" : "bg-crust"}`} />)}</div>
      <AnimatePresence mode="wait" initial={false}><motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: .18 }} className="min-h-72"><Field draft={draft} set={set} /></motion.div></AnimatePresence>
      <div className="mt-10 flex justify-between"><Button variant="ghost" onClick={() => setStep(step - 1)} className={step ? "" : "invisible"}>Back</Button><Button type="submit" size="lg" disabled={busy}>{last ? "Start ordering" : "Next"}</Button></div>
    </form>
  );
}
export default function Onboarding() { const { data } = useMe(); return <Page>{data && <Steps me={data} />}</Page>; }
