"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, forgetAll, type ApiError } from "@/lib/api";
import { FormError, PasswordField, TextField } from "./auth-field";
import { useToast } from "./toast";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "./ui/dialog";

const GONE = ["Your name, email, password, address, diet and allergens", "Your cart, order history and usual dishes", "Your chats with Genie", "Every key you made for an assistant, and any open group order link"];

export function DeleteAccount() {
  const [open, setOpen] = useState(false), [password, setPassword] = useState(""), [word, setWord] = useState("");
  const [error, setError] = useState<{ password?: string; form?: string }>({}), [busy, setBusy] = useState(false);
  const router = useRouter(), toast = useToast();
  const change = (next: boolean) => { if (busy) return; setOpen(next); setPassword(""); setWord(""); setError({}); };
  async function remove(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError({});
    try {
      const { cancelled } = await api<{ cancelled: string[] }>("/me/delete", "POST", { password, confirm: word.trim() });
      await forgetAll(); router.replace("/");
      toast(cancelled.length ? "Account deleted, and your open order was cancelled" : "Your account is deleted");
    } catch (err) { const { code, message } = err as ApiError; setError(code === "FORBIDDEN" ? { password: message } : { form: message }); setBusy(false); }
  }
  return (
    <section className="mt-20 border-t border-line pt-10">
      <h2 className="heading text-3xl">Delete your account</h2>
      <p className="mt-3 max-w-prose text-muted">This removes your account and everything we hold about you. It can&apos;t be undone.</p>
      <Dialog open={open} onOpenChange={change}>
        <DialogTrigger asChild><Button variant="danger" className="mt-6">Delete account</Button></DialogTrigger>
        <DialogContent title="Delete your account?" description="This happens straight away and can't be undone. We delete:">
          <ul className="mt-3 list-disc space-y-1 pl-5">{GONE.map((g) => <li key={g}>{g}</li>)}</ul>
          <p className="mt-4 text-muted">An order the kitchen hasn&apos;t started is cancelled. If one is being cooked or on its way, wait until it arrives. A name you typed into a friend&apos;s group order stays in their cart. A private backup may keep a copy for up to 30 days.</p>
          <form onSubmit={remove} noValidate className="mt-6">
            <PasswordField id="delete-password" label="Your password" autoComplete="current-password" value={password} error={error.password} onChange={(e) => { setPassword(e.target.value); setError({}); }} />
            <TextField id="delete-word" label="Type DELETE to confirm" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={word} onChange={(e) => setWord(e.target.value)} />
            <FormError>{error.form}</FormError>
            <div className="mt-2 flex flex-wrap justify-end gap-3"><DialogClose asChild><Button variant="outline" disabled={busy}>Keep my account</Button></DialogClose><Button type="submit" variant="danger" disabled={busy || !password || word.trim() !== "DELETE"}>{busy ? "Deleting" : "Delete for good"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
