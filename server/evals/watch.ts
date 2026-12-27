/**
 * Is the live site answering, and is it Twiggy that answers? Read-only and gentle: about twenty requests, no language model.
 *   npm run watch:live -w server -- [https://twiggy-72vi.onrender.com]
 * The host puts a free site to sleep after fifteen quiet minutes, so waking up is timed and reported, not counted as a fault.
 */
import { whose } from "./whose.js";
const base = process.argv[2] ?? "https://twiggy-72vi.onrender.com", faults: string[] = [], started = Date.now(), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let waking = "";
for (;;) {
  try { const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(90_000) }), text = await res.text(); if (res.ok && res.headers.get("x-request-id")) { console.log(`Awake after ${Math.round((Date.now() - started) / 1000)} s${waking && `. Before that: ${waking}`}\n${text}`); break; } waking = whose(res, text); } catch (e) { waking = (e as Error).message; }
  if (Date.now() - started > 240_000) { console.error(`Not answering after four minutes. Last reply: ${waking}`); process.exit(1); }
  await wait(3000);
}
const probes: [string, string, RequestInit, number, string][] = [
  ["health", "/api/health", {}, 200, "application/json"], ["home page", "/", {}, 200, "text/html"], ["an address that needs a login", "/api/me", {}, 401, "application/json"],
  ["MCP without a token", "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' }, 401, "application/json"],
];
for (let round = 0; round < 5; round++) {
  for (const [name, path, init, status, type] of probes) {
    try { const res = await fetch(base + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) }), text = await res.text(); if (res.status !== status || !res.headers.get("content-type")?.includes(type)) faults.push(`${new Date().toISOString()} ${name}: ${whose(res, text)}`); }
    catch (e) { faults.push(`${new Date().toISOString()} ${name}: ${(e as Error).message}`); }
  }
  await wait(1000);
}
console.log(faults.length ? `\n${faults.length} of ${5 * probes.length} replies were wrong:\n${faults.join("\n")}` : `All ${5 * probes.length} replies came from Twiggy, with the right status and type.`);
process.exit(faults.length ? 1 : 0);
