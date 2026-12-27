/** One JSON object per line, so a host's log search can filter by event, status or request id. Never pass a token, cookie, message or address. */
type Level = "info" | "warn" | "error";
export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  if (level !== "error" && process.env.VITEST) return;
  console[level === "info" ? "log" : level](redact(JSON.stringify({ at: new Date().toISOString(), level, event, ...fields })));
}
/** A second net: callers don't log secrets, but an error message from a library might carry one. */
export const redact = (line: string) => line
  .replace(/eyJ[\w-]+\.[\w-]*\.?[\w-]*/g, "[token]").replace(/cnf_[\w-]{8,}/g, "[confirmation]").replace(/(postgres(?:ql)?:\/\/)[^@\s"]+@/g, "$1[login]@")
  .replace(/\bAIza[\w-]{20,}|\bAQ\.[\w-]{20,}|\bsk-[\w-]{16,}|\bgsk_\w{16,}|\bxkeysib-[\w-]{16,}/g, "[key]").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]");
/** Things worth finding later: sign-ins, refusals, orders, tokens. Accounts appear by id only; `who` is a keyed hash of an address. */
export const audit = (event: string, fields: Record<string, unknown> = {}, level: Level = "info") => log(level, event, { audit: true, ...fields });
export const reason = (error: unknown) => (error instanceof Error ? { error: error.message, stack: error.stack?.split("\n").slice(1, 5).map((l) => l.trim()) } : { error: String(error) });
