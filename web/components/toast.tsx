"use client";
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Tone = "good" | "bad";
const Context = createContext<(message: string, tone?: Tone) => void>(() => {});
export const useToast = () => useContext(Context);

export function Toaster({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; tone: Tone } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((message: string, tone: Tone = "good") => {
    clearTimeout(timer.current); setToast({ id: Date.now(), message, tone }); timer.current = setTimeout(() => setToast(null), 5000);
  }, []);
  return (
    <Context value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 sm:bottom-6 z-[60] flex justify-center">
        <AnimatePresence>
          {toast && <motion.p key={toast.id} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className={cn("max-w-lg rounded-xl px-5 py-3 font-medium shadow-lift", toast.tone === "bad" ? "border border-chilli/40 bg-chilliwash text-chilli" : "bg-ivory text-coal")}>{toast.message}</motion.p>}
        </AnimatePresence>
      </div>
    </Context>
  );
}
