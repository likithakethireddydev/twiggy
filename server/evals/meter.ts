/**
 * Counts every request that really leaves for the model's provider: retries and failures too, which the SDK's own usage leaves out.
 *   EVAL_MAX_REQUESTS=80         refuse to send the 81st
 *   EVAL_REQUEST_LOG=file.jsonl  keep the count in a file, so several runs share one limit
 * After a daily-quota error, or two rate-limit errors in a row, nothing more is sent.
 * Import it before the app starts sending: it wraps fetch.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const PROVIDERS = /(?:^|\.)(?:googleapis\.com|groq\.com|openrouter\.ai)$/, max = Number(process.env.EVAL_MAX_REQUESTS ?? Infinity), file = process.env.EVAL_REQUEST_LOG;
const before = file && existsSync(file) ? readFileSync(file, "utf8").split("\n").filter((l) => l.includes('"sent"')).length : 0;
export const meter = { sent: 0, total: before, max, stopped: "", statuses: {} as Record<string, number> };
const note = (line: object) => { if (file) appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`); };

const send = globalThis.fetch; let limited = 0;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!PROVIDERS.test(url.hostname)) return send(input, init);
  if (!meter.stopped && meter.total >= max) meter.stopped = `the limit of ${max} requests was reached`;
  if (meter.stopped) throw new Error(`Not sent: ${meter.stopped}`);
  meter.sent++; meter.total++; note({ sent: meter.total }); // before sending, so a crash can't lose one
  let res: Response; try { res = await send(input, init); } catch (e) { meter.statuses["no reply"] = (meter.statuses["no reply"] ?? 0) + 1; note({ status: "no reply" }); throw e; }
  meter.statuses[res.status] = (meter.statuses[res.status] ?? 0) + 1; note({ status: res.status });
  if (res.status !== 429) { limited = 0; return res; }
  const why = await res.clone().text().catch(() => "");
  if (/per ?day|daily/i.test(why)) meter.stopped = "the provider says the daily quota is used up"; else if (++limited > 1) meter.stopped = "two rate-limit errors in a row";
  return res;
};
