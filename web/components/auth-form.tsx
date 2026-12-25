"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { mutate } from "swr";
import { api, forgetAll, type Profile } from "@/lib/api";
import { photoUrl } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { Logo } from "./shell";
import { Button } from "./ui/button";

/** photo, line, and where to centre the crop */
const PHOTOS = { login: [["chai-pour", "The chai's already on.", "46% 50%"], ["rogan-josh", "Someone kept it warm for you.", "50% 50%"]], signup: [["pani-puri", "Tell us what you can't eat. We'll remember.", "50% 50%"], ["thali-table", "Four questions, then dinner.", "38% 60%"]] } as const;
const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : "/restaurants"); // only ever a path on this site
type Field = "name" | "email" | "password";
const EASE = [.7, 0, .2, 1] as const;

export function AuthStage() {
  const signup = usePathname().startsWith("/signup"), mode = signup ? "signup" : "login";
  const still = useReducedMotion(), next = useSearchParams().get("next");
  const [shot, setShot] = useState(0);
  useEffect(() => { setShot(0); if (still) return; const t = setInterval(() => setShot((s) => s + 1), 6500); return () => clearInterval(t); }, [mode, still]);
  const [photo, line, focus] = PHOTOS[mode][shot % 2]!;
  const slide = { duration: still ? 0 : .85, ease: EASE };
  return (
    <div className="relative min-h-dvh overflow-hidden lg:h-dvh lg:min-h-[44rem]">
      <motion.div aria-hidden className="grain relative h-44 overflow-hidden bg-coal lg:absolute lg:inset-y-0 lg:left-0 lg:h-auto lg:w-[54%]" initial={false} animate={{ x: signup ? "var(--far)" : "0%" }} transition={slide} style={{ "--far": "0%" } as React.CSSProperties} ref={(el) => { el?.style.setProperty("--far", matchMedia("(min-width: 1024px)").matches ? "85.2%" : "0%"); }}>
        <AnimatePresence initial={false}>
          <motion.div key={photo} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 1.1 }}>
            <motion.img src={photoUrl(photo)} alt="" style={{ objectPosition: focus }} className="size-full object-cover lg:h-[80%]" initial={still ? false : { scale: 1.06 }} animate={{ scale: 1 }} transition={{ duration: 8, ease: "linear" }} />
            <div className="absolute inset-x-0 bottom-0 h-full bg-gradient-to-t from-coal from-0% to-transparent to-60% lg:from-20% lg:to-46%" />
            <p className="display absolute bottom-[5.5%] left-12 right-12 hidden max-w-[20ch] text-[clamp(2rem,3vw,3.1rem)] text-ivory lg:block">{line}</p>
          </motion.div>
        </AnimatePresence>
      </motion.div>
      <motion.main className="relative -mt-6 rounded-t-3xl bg-ground px-5 pb-10 pt-7 sm:px-12 lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:flex lg:w-[46%] lg:flex-col lg:rounded-none lg:pt-8" initial={false} animate={{ x: signup ? "var(--far)" : "0%" }} transition={slide} ref={(el) => { el?.style.setProperty("--far", matchMedia("(min-width: 1024px)").matches ? "-117.400%" : "0%"); }}>
        <Logo />
        <AnimatePresence mode="wait" initial={false}><motion.div key={mode} className="mx-auto w-full max-w-sm pt-10 lg:my-auto lg:pt-0" initial={still ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : .28 }}><Form signup={signup} next={next} /></motion.div></AnimatePresence>
      </motion.main>
    </div>
  );
}

function Form({ signup, next }: { signup: boolean; next: string | null }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Partial<Record<Field | "form", string>>>({}), [busy, setBusy] = useState(false), [shown, setShown] = useState(false);
  const check = (form: FormData) => {
    const e: Partial<Record<Field, string>> = {}, get = (k: Field) => String(form.get(k) ?? "").trim();
    if (signup && !get("name")) e.name = "Tell us what to call you";
    if (!/^\S+@\S+\.\S+$/.test(get("email"))) e.email = get("email") ? "That doesn't look like an email address" : "Enter your email";
    if (!form.get("password")) e.password = "Enter your password"; else if (signup && String(form.get("password")).length < 8) e.password = "Use at least 8 characters";
    return e;
  };
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget), found = check(form); setErrors(found);
    const first = Object.keys(found)[0]; if (first) return e.currentTarget.querySelector<HTMLInputElement>(`#${first}`)?.focus();
    setBusy(true);
    try {
      const me = await api<Profile>(`/auth/${signup ? "signup" : "login"}`, "POST", Object.fromEntries(form));
      await forgetAll(); await mutate("/me", me, { revalidate: false });
      router.replace(me.onboarded ? safeNext(next) : `/onboarding${next ? `?next=${encodeURIComponent(safeNext(next))}` : ""}`);
    } catch (err) { setErrors({ form: (err as Error).message }); setBusy(false); }
  }
  const field = (id: Field, label: string, props: React.ComponentProps<"input">, extra?: React.ReactNode) => (
    <div><label htmlFor={id} className="mb-1.5 block">{label}</label><div className="relative"><input id={id} name={id} aria-invalid={!!errors[id] || undefined} aria-describedby={`${id}-note`} onChange={() => errors[id] && setErrors({ ...errors, [id]: undefined })} className={cn("field h-12", errors[id] && "border-chilli")} {...props} />{extra}</div><p id={`${id}-note`} className={cn("mb-1.5 mt-1 min-h-6", errors[id] ? "text-chilli" : "text-muted")}>{errors[id] ?? (id === "password" && signup ? "At least 8 characters" : "")}</p></div>
  );
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="display mb-8 text-[clamp(2.3rem,3.6vw,3.2rem)]">{signup ? "Pull up a chair" : "Welcome back"}</h1>
      {signup && field("name", "Name", { maxLength: 80, autoComplete: "name" })}
      {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email" })}
      {field("password", "Password", { type: shown ? "text" : "password", autoComplete: signup ? "new-password" : "current-password", style: { paddingRight: "3.2rem" } }, <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} className="absolute right-1 top-1 grid size-10 place-items-center rounded-lg text-muted hover:text-ink">{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button>)}
      {errors.form && <p role="alert" className="mb-3 mt-1 rounded-xl bg-chilliwash px-4 py-3 text-chilli">{errors.form}</p>}
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy}>{busy ? "One moment" : signup ? "Create account" : "Log in"}</Button>
      <p className="mt-6 text-muted">{signup ? "Already have an account?" : "New to Twiggy?"} <Link href={`/${signup ? "login" : "signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-brass underline underline-offset-4">{signup ? "Log in" : "Create an account"}</Link></p>
    </form>
  );
}
