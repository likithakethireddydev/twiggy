// Runs the API and the website side by side in one container. If either stops, both do, so the host restarts them together.
import { spawn } from "node:child_process";
const run = (file, env) => spawn(process.execPath, ["--max-old-space-size=190", file], { stdio: "inherit", env: { ...process.env, ...env } });
const site = process.env.PORT ?? "3000";
if (site === "4000") throw new Error("PORT can't be 4000: the API uses it inside the container");
const children = [run("server/dist/index.js", { PORT: "4000", MCP_URL: "http://127.0.0.1:4000/mcp" }), run("site/web/server.js", { PORT: site, HOSTNAME: "0.0.0.0" })];
let stopping = false;
const stop = (code) => { if (stopping) return; stopping = true; for (const c of children) c.kill("SIGTERM"); setTimeout(() => process.exit(code), 6000).unref(); Promise.all(children.map((c) => (c.exitCode !== null ? null : new Promise((r) => c.once("exit", r))))).then(() => process.exit(code)); };
for (const c of children) c.once("exit", (code) => stop(code || 1));
for (const s of ["SIGINT", "SIGTERM"]) process.once(s, () => stop(0));
