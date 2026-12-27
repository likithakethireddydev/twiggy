"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, forgetAll } from "@/lib/api";
import { EMAIL, FormError, PasswordField, TextField } from "./auth-field";
import { Button } from "./ui/button";

const Title = ({ children }: { children: React.ReactNode }) => <h1 className="display mb-4 text-[clamp(2.3rem,3.6vw,3.2rem)]">{children}</h1>;
const link = "text-brass underline underline-offset-4";
/** Takes the place of the form, so the heading gets focus and a screen reader reads what happened. */
function Done({ title, children }: { title: string; children: React.ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => at.current?.focus(), []);
  return <div ref={at} tabIndex={-1} role="status" className="outline-none"><Title>{title}</Title>{children}</div>;
}

export function Forgot() {
  const [error, setError] = useState<{ email?: string; form?: string }>({}), [busy, setBusy] = useState(false), [sent, setSent] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, email = String(new FormData(form).get("email") ?? "").trim();
    if (!EMAIL.test(email)) { setError({ email: email ? "That doesn't look like an email address" : "Enter your email" }); return form.querySelector("input")?.focus(); }
    setBusy(true); setError({});
    try { await api("/auth/forgot", "POST", { email }); setSent(email); } catch (err) { setError({ form: (err as Error).message }); }
    setBusy(false);
  }
  if (sent) return (
    <Done title="Check your email">
      <p className="text-muted">If <span className="break-words text-ink">{sent}</span> has a Twiggy account, a link is on its way. It works once, for 30 minutes.</p>
      <p className="mt-4 text-muted">Nothing after a few minutes? Look in spam, or <button type="button" onClick={() => setSent(null)} className={link}>try again</button>.</p>
      <Button asChild variant="outline" size="lg" className="mt-8 w-full"><Link href="/login">Back to log in</Link></Button>
    </Done>
  );
  return (
    <form onSubmit={submit} noValidate>
      <Title>Forgot your password?</Title>
      <p className="mb-7 text-muted">Tell us your email and we&apos;ll send a link to choose a new one.</p>
      <TextField id="email" label="Email" type="email" autoComplete="email" inputMode="email" error={error.email} onChange={() => error.email && setError({})} />
      <FormError>{error.form}</FormError>
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy}>{busy ? "One moment" : "Send the link"}</Button>
      <p className="mt-6 text-muted">Remembered it? <Link href="/login" className={link}>Log in</Link></p>
    </form>
  );
}

export function Reset() {
  const [token, setToken] = useState<string | null>(null), [state, setState] = useState<"form" | "done" | "expired">("form");
  const [error, setError] = useState<{ password?: string; again?: string; form?: string }>({}), [busy, setBusy] = useState(false);
  // The secret arrives after the #, which browsers don't send anywhere. It's taken out of the address so it doesn't stay in the history.
  useEffect(() => {
    const secret = window.location.hash.slice(1);
    if (secret) { setToken(secret); window.history.replaceState(null, "", window.location.pathname); }
    else setToken((t) => { if (!t) setState("expired"); return t; });
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, data = new FormData(form), password = String(data.get("password") ?? "");
    const found = password.length < 8 ? { password: password ? "Use at least 8 characters" : "Choose a password" } : password !== data.get("again") ? { again: "The two passwords don't match" } : null;
    if (found) { setError(found); return form.querySelector<HTMLInputElement>(`#${Object.keys(found)[0]}`)?.focus(); }
    setBusy(true); setError({});
    try { await api("/auth/reset", "POST", { token, password }); await forgetAll(); setState("done"); } catch (err) {
      const code = (err as ApiError).code, message = (err as Error).message;
      if (code === "RESET_LINK_INVALID") setState("expired"); else setError(code === "INVALID_INPUT" ? { password: message } : { form: message });
    }
    setBusy(false);
  }
  if (state === "expired") return <Done title="This link won't work"><p className="text-muted">It has expired or was already used. A new one takes a minute.</p><Button asChild size="lg" className="mt-8 w-full"><Link href="/forgot">Send a new link</Link></Button></Done>;
  if (state === "done") return <Done title="Password changed"><p className="text-muted">Log in with the new one. For safety, every device and connected assistant was signed out.</p><Button asChild size="lg" className="mt-8 w-full"><Link href="/login">Log in</Link></Button></Done>;
  return (
    <form onSubmit={submit} noValidate>
      <Title>Choose a new password</Title>
      <p className="mb-7 text-muted">This signs you out everywhere else.</p>
      <PasswordField id="password" label="New password" note="At least 8 characters" autoComplete="new-password" error={error.password} onChange={() => error.password && setError({})} />
      <PasswordField id="again" label="New password again" autoComplete="new-password" error={error.again} onChange={() => error.again && setError({})} />
      <FormError>{error.form}</FormError>
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={busy || !token}>{busy ? "One moment" : "Save new password"}</Button>
    </form>
  );
}
