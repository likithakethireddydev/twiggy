/**
 * The checks that need the open internet, a Gemini key or Docker. Double-click finish-setup.bat, or: node scripts/finish.mjs
 *   1. asks for your Gemini key once and keeps it in .env, on this computer only
 *   2. fetches openly licensed photos from Wikimedia Commons for dishes that have none yet, to choose from
 *   3. runs all 40 evaluation requests with the real model
 *   4. builds the production container from nothing and orders through it
 * Results go to finish-report/. No key is ever written there. Safe to run again: finished work is kept.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const OUT = "finish-report", report = { started: new Date().toISOString() };
mkdirSync(`${OUT}/photos`, { recursive: true });
const save = () => writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
const step = async (name, run) => { console.log(`\n=== ${name} ===`); try { report[name] = { ok: true, ...(await run()) }; } catch (e) { report[name] = { ok: false, error: String(e.message ?? e).slice(0, 600) }; console.log(`Didn't finish: ${report[name].error}`); } save(); };
const only = process.argv.slice(2), wanted = (n) => !only.length || only.includes(n);
const sh = (command, env = {}, log) => { const r = spawnSync(command, { shell: true, encoding: "utf8", env: { ...process.env, ...env }, stdio: log ? ["ignore", "pipe", "pipe"] : ["ignore", "inherit", "inherit"], maxBuffer: 5e7 }); if (log) writeFileSync(`${OUT}/${log}.txt`, `${r.stdout ?? ""}\n${r.stderr ?? ""}`); return r; };
const must = (r, what) => { if (r.status !== 0) throw new Error(`${what} failed. ${(r.stderr ?? "").trim().split("\n").slice(-4).join(" ")}`); return r; };

/* ---------- .env ---------- */
sh("node scripts/make-env.mjs");
const readEnv = () => readFileSync(".env", "utf8");
const get = (k) => readEnv().match(new RegExp(`^${k}=(.*)$`, "m"))?.[1]?.trim() ?? "";
const set = (k, v) => { const s = readEnv(), re = new RegExp(`^${k}=.*$`, "m"); writeFileSync(".env", re.test(s) ? s.replace(re, () => `${k}=${v}`) : `${s.replace(/\n*$/, "\n")}${k}=${v}\n`); };
const hidden = (q) => new Promise((done) => { const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true }); let ready = false; rl._writeToOutput = (s) => { if (!ready) process.stdout.write(s); }; rl.question(q, (a) => { rl.close(); process.stdout.write("\n"); done(a.trim()); }); ready = true; });
if (wanted("ai")) await step("key", async () => {
  if (!get("LLM_API_KEY")) {
    console.log("Paste your free Gemini API key (from https://aistudio.google.com/apikey) and press Enter.\nIt stays hidden and is saved only in the .env file on this computer. Press Enter alone to skip the AI test.");
    const key = await hidden("Key: "); if (!key) throw new Error("skipped, no key given"); set("LLM_API_KEY", key); set("LLM_PROVIDER", "gemini");
  }
  if ((get("LLM_PROVIDER") || "gemini") === "gemini") {
    if (["", "gemini-3.8-flash"].includes(get("LLM_MODEL"))) { set("LLM_MODEL", "gemini-3.5-flash-lite"); set("LLM_INPUT_USD_PER_MTOK", "0.30"); set("LLM_OUTPUT_USD_PER_MTOK", "2.50"); }
    if (!get("LLM_RPM")) set("LLM_RPM", "10");
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${get("LLM_MODEL")}`, { headers: { "x-goog-api-key": get("LLM_API_KEY") } });
    if (!r.ok) { const why = (await r.json().catch(() => ({}))).error?.message ?? r.status; if (r.status === 400 || r.status === 401 || r.status === 403) set("LLM_API_KEY", ""); throw new Error(`Google didn't accept that: ${why}`); }
  }
  console.log("The key works."); return { provider: get("LLM_PROVIDER"), model: get("LLM_MODEL") };
});

/* ---------- photos ---------- */
const WANT = { "kung-pao-chicken": ["kung pao chicken"], "egg-fried-rice": ["egg fried rice"], "grilled-chicken-bowl": ["grilled chicken rice bowl", "grilled chicken salad"], "quinoa-salad": ["quinoa salad"], "fruit-custard": ["fruit custard", "custard fruit salad"], "crab-masala": ["crab masala", "crab curry"], "fish-fry": ["fish fry India", "tawa fish fry"], "chicken-kathi-roll": ["kathi roll", "chicken roll Kolkata"], "paneer-tikka-salad": ["paneer salad", "paneer tikka salad"], "peanut-chikki": ["peanut chikki", "chikki"] };
const COMMONS = process.env.COMMONS_API ?? "https://commons.wikimedia.org/w/api.php", UA = { "user-agent": "TwiggyDemo/1.0 (student project; photo credits kept)" };
const plain = (html = "") => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function polite(url) { for (let i = 0; ; i++) { const r = await fetch(url, { headers: UA }); if (r.ok) return r; if (i > 3 || ![429, 500, 502, 503].includes(r.status)) throw new Error(`${r.status} from ${new URL(url).host}`); await pause(4000 * 2 ** i); } }
/** Commons answers "too busy" with status 200, which must not look like "no photos". */
async function search(url) { for (let i = 0; ; i++) { const r = await (await polite(url)).json(); if (!r.error) return r; if (i > 3) throw new Error(`Wikimedia Commons: ${r.error.info}`); await pause(4000 * 2 ** i); } }
if (wanted("photos")) await step("photos", async () => {
  const file = `${OUT}/photos/index.json`, index = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  for (const [dish, queries] of Object.entries(WANT)) {
    if (index[dish]?.length) continue;
    const found = new Map();
    for (const q of queries) {
      const r = await search(`${COMMONS}?${new URLSearchParams({ action: "query", format: "json", generator: "search", gsrsearch: `${q} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "20", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280" })}`);
      for (const p of Object.values(r.query?.pages ?? {}).sort((a, b) => a.index - b.index)) {
        const i = p.imageinfo?.[0], license = plain(i?.extmetadata?.LicenseShortName?.value);
        if (i && /jpeg|png/.test(i.mime) && i.width >= 900 && /^(CC0|CC BY(-SA)? |Public domain)/i.test(license)) found.set(p.title, { title: p.title, url: i.thumburl ?? i.url, license, by: plain(i.extmetadata.Artist?.value).slice(0, 80), source: i.descriptionurl, size: [i.width, i.height] });
      }
    }
    const list = [...found.values()].slice(0, 9);
    for (const [n, c] of list.entries()) { c.file = `${dish}-${n + 1}.${/\.png/i.test(c.url) ? "png" : "jpg"}`; writeFileSync(`${OUT}/photos/${c.file}`, Buffer.from(await (await polite(c.url)).arrayBuffer())); await pause(300); }
    index[dish] = list; writeFileSync(file, JSON.stringify(index, null, 1)); console.log(`${dish}: ${list.length} to choose from`);
  }
  return { counts: Object.fromEntries(Object.entries(index).map(([k, v]) => [k, v.length])) };
});

/* ---------- evals with the real model ---------- */
if (wanted("ai") && report.key?.ok) await step("ai", async () => {
  must(sh("docker compose -p twiggy up -d --wait db", {}, "db"), "Starting the database (is Docker Desktop open?)");
  must(sh("npm install --no-fund --no-audit"), "npm install");
  console.log("Running 40 requests with the real model, slowly, to stay inside the free limit. About 20 to 30 minutes.");
  const r = sh("npm run eval -- --resume"); if (![0, 3].includes(r.status)) throw new Error("the evaluation stopped with an error");
  const { summary } = JSON.parse(readFileSync("server/evals/results/model.json", "utf8")); return { summary };
});
if (wanted("weather")) await step("weather", async () => (await (await polite("https://api.open-meteo.com/v1/forecast?latitude=12.97&longitude=77.59&current=temperature_2m,precipitation")).json()).current);

/* ---------- the production container ---------- */
if (wanted("docker")) await step("docker", async () => {
  const env = { WEB_PORT: "3100", DB_PORT: "5439" }, dc = "docker compose -p twiggy-check";
  if (!existsSync("node_modules")) must(sh("npm install --no-fund --no-audit"), "npm install");
  console.log("Building the production container from nothing. About 5 to 10 minutes.");
  try {
    must(sh(`${dc} up --build --wait --wait-timeout 240`, env, "docker-build"), "The container");
    const health = await (await fetch("http://localhost:3100/api/health")).json(), page = (await fetch("http://localhost:3100/")).status;
    const tasks = sh("npm run eval:mcp -w server -- http://localhost:3100", {}, "docker-mcp"); console.log((tasks.stdout ?? "").trim().split("\n").slice(-1)[0]);
    sh(`${dc} logs app`, env, "docker-logs"); must(tasks, "MCP tasks in the container");
    must(sh(`${dc} restart app`, env, "docker-restart"), "Restart"); for (let i = 0; i < 30; i++) { if (await fetch("http://localhost:3100/api/health").then((r) => r.ok, () => false)) break; await pause(1000); }
    return { health, page, mcp_tasks: tasks.stdout.match(/\d+\/\d+ passed/)?.[0], survives_restart: await fetch("http://localhost:3100/api/health").then((r) => r.ok, () => false) };
  } finally { sh(`${dc} down -v --remove-orphans`, env, "docker-clean"); }
});
report.finished = new Date().toISOString(); save();
console.log(`\n=== Done ===`); for (const [k, v] of Object.entries(report)) if (v?.ok !== undefined) console.log(`${v.ok ? "OK    " : "FAILED"} ${k}${v.ok ? "" : `: ${v.error}`}`);
console.log("Everything is in the finish-report folder. Go back to Claude and say it's done.");
