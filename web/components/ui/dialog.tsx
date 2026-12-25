"use client";
import { Dialog as D } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = D.Root, DialogTrigger = D.Trigger, DialogClose = D.Close;
/** `side` turns the dialog into a sheet. `paper` prints it on an order slip's ivory. */
export function DialogContent({ title, description, side, paper, className, children }: { title: string; description?: string; side?: "right" | "left"; paper?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
      <D.Content {...(!description && { "aria-describedby": undefined })} className={cn("fixed z-50 flex flex-col overflow-y-auto p-6 shadow-lift sm:p-7", paper ? "paper" : "bg-surface text-ink", side ? "inset-y-0 w-[min(24rem,92vw)]" : "left-1/2 top-1/2 max-h-[88dvh] w-[min(30rem,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-2xl", side === "right" && "right-0", side === "left" && "left-0", className)}>
        <D.Title className="heading pr-10 text-[1.7rem]">{title}</D.Title>
        {description && <D.Description className="mt-2 text-muted">{description}</D.Description>}
        <D.Close className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-surface/80 hover:bg-raised" aria-label="Close"><X size={20} /></D.Close>
        {children}
      </D.Content>
    </D.Portal>
  );
}
