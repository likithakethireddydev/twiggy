"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { mutate } from "swr";
import { api, forgetAll, type Profile } from "@/lib/api";
import { Logo } from "./shell";
import { Button } from "./ui/button";

const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : "/restaurants"); // only ever a path on this site
function Form({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const me = await api<Profile>(`/auth/${mode}`, "POST", Object.fromEntries(new FormData(e.currentTarget)));
      await forgetAll(); await mutate("/me", me, { revalidate: false });
      router.replace(me.onboarded ? safeNext(next) : `/onboarding${next ? `?next=${encodeURIComponent(safeNext(next))}` : ""}`);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <main className="flex flex-col px-5 py-6 sm:px-12">
        <Logo className="text-burnt" />
        <form onSubmit={submit} className="m-auto w-full max-w-sm space-y-5 py-10">
          <h1 className="display text-5xl">{signup ? "Pull up a chair" : "Welcome back"}</h1>
          {signup && <label className="block font-semibold">Name<input name="name" required maxLength={80} autoComplete="name" className="field mt-1.5 font-normal" /></label>}
          <label className="block font-semibold">Email<input name="email" type="email" required autoComplete="email" className="field mt-1.5 font-normal" /></label>
          <label className="block font-semibold">Password<input name="password" type="password" required minLength={signup ? 8 : 1} autoComplete={signup ? "new-password" : "current-password"} aria-describedby={signup ? "pw" : undefined} className="field mt-1.5 font-normal" /></label>
          {signup && <p id="pw" className="-mt-3 text-smoke">At least 8 characters</p>}
          <p role="alert" className="min-h-6 font-medium text-chilli">{error}</p>
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{signup ? "Create account" : "Log in"}</Button>
          <p className="text-smoke">{signup ? "Already have an account?" : "New to Twiggy?"} <Link href={`/${signup ? "login" : "signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-burnt underline underline-offset-4">{signup ? "Log in" : "Create an account"}</Link></p>
        </form>
      </main>
      <div className="relative hidden overflow-hidden bg-burnt lg:block" aria-hidden><img src={`/food/${signup ? "veg-thali" : "idli-sambar"}.webp`} alt="" className="cutout absolute left-1/2 top-1/2 w-[112%] max-w-none -translate-x-[44%] -translate-y-1/2" /></div>
    </div>
  );
}
export const AuthForm = (p: { mode: "login" | "signup" }) => <Suspense><Form {...p} /></Suspense>;
