import { config } from "./config.js";

export interface Email { to: string; subject: string; text: string; html: string }

/** Without a key and a verified sender there is no email, and callers must say so instead of pretending. */
export const emailReady = () => Boolean(config.email.apiKey && config.email.from);

/** Brevo's web API. Render's free plan blocks the ports that ordinary mail (SMTP) uses. */
export async function sendEmail({ to, subject, text, html }: Email): Promise<void> {
  const res = await fetch(config.email.url, {
    method: "POST", signal: AbortSignal.timeout(10_000), redirect: "error",
    headers: { "api-key": config.email.apiKey!, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: "Twiggy", email: config.email.from }, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
  });
  if (res.ok) return;
  // The code says what is wrong (unauthorized, account_under_validation). The rest of the reply could repeat the address.
  const code = await res.json().then((b) => String((b as { code?: unknown } | null)?.code ?? "").slice(0, 60), () => "");
  throw new Error(`The email service answered ${res.status} ${code}`.trim());
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><body style="margin:0;background:#14100d;padding:32px 16px;font-family:Georgia,serif;color:#f4ead8"><div style="max-width:480px;margin:auto;background:#211a15;border-radius:16px;padding:32px"><p style="margin:0 0 24px;font-size:20px;color:#d9a441">Twiggy</p><h1 style="margin:0 0 16px;font-size:26px;font-weight:normal">${title}</h1><div style="font-size:16px;line-height:1.6">${body}</div></div></body></html>`;

/** No names in these: a name is whatever someone typed at sign-up, and it would be printed in mail sent from our address. */
export const resetEmail = (to: string, link: string, minutes: number): Email => ({
  to, subject: "Reset your Twiggy password",
  text: `Someone asked to reset the password for this Twiggy account.\n\nChoose a new password here:\n${link}\n\nThe link works once and stops working in ${minutes} minutes. If this wasn't you, ignore this email. Your password stays the same.`,
  html: page("Choose a new password", `<p>Someone asked to reset the password for this Twiggy account.</p><p style="margin:28px 0"><a href="${link}" style="background:#c8431f;color:#fff8ec;padding:14px 24px;border-radius:999px;text-decoration:none">Choose a new password</a></p><p>The link works once and stops working in ${minutes} minutes. If this wasn't you, ignore this email. Your password stays the same.</p>`),
});
export const changedEmail = (to: string): Email => ({
  to, subject: "Your Twiggy password was changed",
  text: "The password for this Twiggy account was just changed. Every device and connected assistant was signed out.\n\nIf this wasn't you, use \"Forgot your password?\" on the login page now.",
  html: page("Your password was changed", "<p>Every device and connected assistant was signed out.</p><p>If this wasn't you, use “Forgot your password?” on the login page now.</p>"),
});
