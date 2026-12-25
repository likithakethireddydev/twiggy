"use client";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

/** A row you can drag with a mouse, swipe, scroll or step through with buttons. A drag never counts as a click. */
export function DragRow({ label, children, className, arrows = true }: { label: string; children: React.ReactNode; className?: string; arrows?: boolean }) {
  const row = useRef<HTMLUListElement>(null), from = useRef<{ x: number; left: number } | null>(null), moved = useRef(false);
  const step = (n: number) => row.current?.scrollBy({ left: n * row.current.clientWidth * .7, behavior: "smooth" });
  return (
    <div className="relative">
      <ul ref={row} aria-label={label} className={cn("no-bar flex cursor-grab gap-4 overflow-x-auto overscroll-x-contain active:cursor-grabbing", className)}
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button === 0) { from.current = { x: e.clientX, left: row.current!.scrollLeft }; moved.current = false; } }}
        onPointerMove={(e) => { const f = from.current; if (!f) return; const dx = e.clientX - f.x; if (Math.abs(dx) > 5) moved.current = true; if (moved.current) row.current!.scrollLeft = f.left - dx; }}
        onPointerUp={() => { from.current = null; }} onPointerLeave={() => { from.current = null; }} onDragStart={(e) => e.preventDefault()} onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }}>{children}</ul>
      {arrows && <div className="mt-6 hidden gap-2 md:flex"><Button variant="outline" size="icon" onClick={() => step(-1)} aria-label={`${label}: back`}><ArrowLeft size={18} /></Button><Button variant="outline" size="icon" onClick={() => step(1)} aria-label={`${label}: forward`}><ArrowRight size={18} /></Button></div>}
    </div>
  );
}
