"use client";
import { Check, Copy, Users } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { time } from "@/lib/utils";
import { useToast } from "./toast";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";

export function GroupShare() {
  const [link, setLink] = useState<{ url: string; until: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  async function start() { try { const g = await api<{ token: string; expires_at: string }>("/group", "POST"); setLink({ url: `${location.origin}/group/${g.token}`, until: g.expires_at }); } catch (e) { toast((e as Error).message, "bad"); } }
  async function copy() { try { await navigator.clipboard.writeText(link!.url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { toast("Couldn't copy. Select the link and copy it yourself.", "bad"); } }
  return (
    <>
      <Button variant="outline" className="w-full" onClick={start}><Users size={18} />Order with friends</Button>
      <Dialog open={!!link} onOpenChange={(o) => { if (!o) setLink(null); }}>
        {link && <DialogContent title="Send this to your friends" description={`They can add dishes from this restaurant to your cart until ${time(link.until)}. Your diet and allergy rules still apply, and only you can place the order.`}>
          <div className="mt-5 flex gap-2"><input readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Group order link" className="field" /><Button onClick={copy}>{copied ? <Check size={18} /> : <Copy size={18} />}{copied ? "Copied" : "Copy"}</Button></div>
          <Button variant="ghost" className="mt-4 self-start text-chilli" onClick={async () => { await api("/group", "DELETE"); setLink(null); toast("Link turned off"); }}>Turn off this link</Button>
        </DialogContent>}
      </Dialog>
    </>
  );
}
