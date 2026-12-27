// Runs the API and the website side by side in one container. If either stops, both do, so the host restarts them together.
import { spawn } from "node:child_process";
const run = (file, env, from = process.env) => spawn(process.execPath, ["--max-old-space-size=190", file], { stdio: "inherit", env: { ...from, ...env } });
// The website only forwards requests, so it isn't given the database login or the keys.
const { DATABASE_URL, DATABASE_CA, JWT_SECRET, LLM_API_KEY, GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, EMAIL_API_KEY, EMAIL_FROM, ...open } = process.env;
const site = process.env.PORT ?? "3000";
if (site === "4000") throw new Error("PORT can't be 4000: the API uses it inside the container");
const children = [run("server/dist/index.js", { PORT: "4000", MCP_URL: "http://127.0.0.1:4000/mcp" })];
let stopping = false;
const stop = (code) => { if (stopping) return; stopping = true; for (const c of children) c.kill("SIGTERM"); setTimeout(() => process.exit(code), 6000).unref(); Promise.all(children.map((c) => (c.exitCode !== null ? null : new Promise((r) => c.once("exit", r))))).then(() => process.exit(code)); };
const watch = (child) => child.once("exit", (code) => stop(code || 1));
watch(children[0]);
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => stop(0));
// The website opens the public port, so it waits for the API. Otherwise the first visitors after a sleep would get a bare "Internal Server Error".
while (!stopping && !(await fetch("http://127.0.0.1:4000/api/health").then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 200));
if (!stopping) { const web = run("site/web/server.js", { PORT: site, HOSTNAME: "0.0.0.0", KEEP_ALIVE_TIMEOUT: "120000" }, open); children.push(web); watch(web); }
