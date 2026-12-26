"use client";
import { Minus, Plus, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { changeCart, useMe, type Cart } from "@/lib/api";
import { cn, DIET_LABEL, rupees, SPICE } from "@/lib/utils";
import { DishPhoto, VegMark } from "./food";
import { useToast } from "./toast";

export function CartLines({ cart, compact, locked }: { cart: Cart; compact?: boolean; locked?: boolean }) {
  const toast = useToast(), still = useReducedMotion();
  const [busy, setBusy] = useState<string | null>(null);
  const set = async (dish_id: string, quantity: number) => { setBusy(dish_id); try { await changeCart({ dish_id, quantity, mode: "set" }); } catch (e) { toast((e as Error).message, "bad"); } finally { setBusy(null); } };
  return (
    <ul className="divide-y divide-line">
      <AnimatePresence initial={false} mode="popLayout">
      {cart.items.map((i) => {
        const friends = Object.entries(i.contributors);
        return (
          <motion.li key={i.dish_id} layout="position" initial={still ? false : { opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={{ duration: .3 }} className={cn("flex items-center gap-3", compact ? "py-3" : "gap-5 py-5")}>
            <DishPhoto name={i.name} className={cn("shrink-0 rounded-lg", compact ? "size-14" : "h-24 w-28")} />
            <div className="min-w-0 flex-1">
              <p className={cn("flex items-start gap-2 font-medium leading-tight", !compact && "text-lg")}><VegMark type={i.veg_type} className="mt-0.5" />{i.name}</p>
              <p className="text-muted">{SPICE[i.spice_level]}<span className="figure">, {rupees(i.unit_price)}{i.quantity > 1 && " each"}</span></p>
              {friends.length > 0 && <p className="text-muted">{friends.map(([n, q]) => `${n} added ${q}`).join(", ")}</p>}
              {i.conflicts.map((c) => <p key={c} className="font-medium text-chilli">{c}</p>)}
              <div className="mt-1.5 flex items-center">
                <button type="button" disabled={locked || busy === i.dish_id} onClick={() => set(i.dish_id, i.quantity - 1)} aria-label={i.quantity === 1 ? `Remove ${i.name}` : `One less ${i.name}`} className="grid size-9 place-items-center rounded-full border border-line hover:border-brass disabled:opacity-50">{i.quantity === 1 ? <Trash2 size={15} /> : <Minus size={15} />}</button>
                <span className="figure w-9 text-center text-lg">{i.quantity}</span>
                <button type="button" disabled={locked || busy === i.dish_id || i.quantity >= 20} onClick={() => set(i.dish_id, i.quantity + 1)} aria-label={`One more ${i.name}`} className="grid size-9 place-items-center rounded-full border border-line hover:border-brass disabled:opacity-50"><Plus size={15} /></button>
              </div>
            </div>
            <span className={cn("figure self-start pt-0.5", compact ? "text-lg" : "text-xl")}>{rupees(i.line_total)}</span>
          </motion.li>
        );
      })}
      </AnimatePresence>
    </ul>
  );
}
/** States what was checked, and what couldn't be. */
export function DietCheck({ cart }: { cart: Cart }) {
  const { data: me } = useMe();
  if (!me || !cart.items.length) return null;
  const bad = cart.items.some((i) => i.conflicts.length), checks = [me.diet !== "nonveg" && DIET_LABEL[me.diet], ...me.allergens.map((a) => `no ${a.replaceAll("_", " ")}`)].filter(Boolean);
  const unlabelled = cart.warnings.filter((w) => w.startsWith("Menus don't"));
  if (!checks.length && !bad) return null;
  return (
    <div className="space-y-2">
      <p className={cn("flex gap-2.5 rounded-xl p-3 font-medium", bad ? "bg-chilliwash text-chilli" : "bg-leafwash text-leaf")}>{bad ? <ShieldAlert size={20} className="shrink-0" /> : <ShieldCheck size={20} className="shrink-0" />}{bad ? "Something here doesn't fit your profile. Remove it to order." : `Every dish checked: ${checks.join(", ")}.`}</p>
      {unlabelled.map((w) => <p key={w} className="rounded-xl bg-chilliwash p-3 font-medium text-chilli">{w}</p>)}
    </div>
  );
}
