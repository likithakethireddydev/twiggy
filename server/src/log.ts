/** One JSON object per line, so a host's log search can filter by event, status or request id. Never pass a token, cookie, message or address. */
type Level = "info" | "warn" | "error";
export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  if (level === "info" && process.env.VITEST) return;
  console[level === "info" ? "log" : level](JSON.stringify({ at: new Date().toISOString(), level, event, ...fields }));
}
export const reason = (error: unknown) => (error instanceof Error ? { error: error.message, stack: error.stack?.split("\n").slice(1, 5).map((l) => l.trim()) } : { error: String(error) });
