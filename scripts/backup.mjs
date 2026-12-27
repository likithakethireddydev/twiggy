/**
 * Encrypted database backups. Needs Docker, which brings the matching pg_dump and pg_restore.
 *   npm run backup                    ask for the database's address and a passphrase, save an encrypted copy, then test it
 *   npm run backup:verify -- FILE     restore a copy into a throwaway database and compare every row
 *   npm run backup:restore -- FILE    restore a copy into a new, EMPTY database. Refuses any database that has tables
 * Addresses and passphrases are typed at a hidden prompt (or set as BACKUP_DATABASE_URL, RESTORE_DATABASE_URL, BACKUP_PASSPHRASE).
 * They are never printed, saved or put on a command line. The unencrypted copy is never written to disk.
 */
import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const IMAGE = "postgres:17-alpine", MAGIC = Buffer.from("TWIGGY-BACKUP-1\n");
export const FOLDER = path.join(homedir(), "twiggy-backups");
const project = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

/* ---------- the encrypted file: magic, salt, nonce, tag, then the sealed contents ---------- */
const keyOf = (passphrase, salt) => scryptSync(passphrase.normalize("NFKC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
export function seal(passphrase, manifest, dump) {
  const salt = randomBytes(16), nonce = randomBytes(12), cipher = createCipheriv("aes-256-gcm", keyOf(passphrase, salt), nonce);
  cipher.setAAD(MAGIC);
  const head = Buffer.from(JSON.stringify(manifest)), size = Buffer.alloc(4); size.writeUInt32BE(head.length);
  const body = Buffer.concat([cipher.update(Buffer.concat([size, head, dump])), cipher.final()]);
  return Buffer.concat([MAGIC, salt, nonce, cipher.getAuthTag(), body]);
}
export function unseal(passphrase, file) {
  const m = MAGIC.length;
  if (file.length < m + 48 || !file.subarray(0, m).equals(MAGIC)) throw new Error("This isn't a Twiggy backup file.");
  const decipher = createDecipheriv("aes-256-gcm", keyOf(passphrase, file.subarray(m, m + 16)), file.subarray(m + 16, m + 28), { authTagLength: 16 });
  decipher.setAAD(MAGIC); decipher.setAuthTag(file.subarray(m + 28, m + 44));
  let open;
  try { open = Buffer.concat([decipher.update(file.subarray(m + 44)), decipher.final()]); } catch { throw new Error("Wrong passphrase, or the file was damaged or changed. Nothing was restored."); }
  const n = open.readUInt32BE(0);
  return { manifest: JSON.parse(open.subarray(4, 4 + n).toString()), dump: open.subarray(4 + n) };
}

/* ---------- databases ---------- */
const isLocal = (url) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
async function connect(address) {
  let url; try { url = new URL(address); if (!/^postgres(ql)?:$/.test(url.protocol) || !url.pathname.slice(1)) throw 0; } catch { throw new Error("That isn't a full database address. It starts with postgresql:// and ends with the database's name."); }
  const plain = new URL(url); for (const k of [...plain.searchParams.keys()]) plain.searchParams.delete(k);
  const client = new pg.Client({ connectionString: plain.href, connectionTimeoutMillis: 20_000, ssl: isLocal(address) ? undefined : { rejectUnauthorized: process.env.BACKUP_DB_SSL !== "no-verify", servername: url.hostname } });
  client.on("error", () => {});
  await client.connect(); await client.query("set timezone = 'UTC'");
  return client;
}
/** Row count and a checksum of every table, and a fingerprint of columns, keys, indexes and row security. */
async function fingerprint(db) {
  const tables = {};
  for (const { t } of (await db.query("select tablename t from pg_tables where schemaname = 'public' order by 1")).rows) {
    const { rows: [r] } = await db.query(`select count(*)::int as rows, coalesce(md5(string_agg(h, '' order by h)), '') as sum from (select md5(x::text) h from public.${quote(t)} x) s`);
    tables[t] = r;
  }
  const list = async (sql) => (await db.query(sql)).rows.map((r) => r.v);
  const shape = [
    ...await list("select table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default,'') v from information_schema.columns where table_schema = 'public' order by 1"),
    ...await list("select conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated v from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n' order by 1"),
    ...await list("select indexdef v from pg_indexes where schemaname = 'public' order by 1"),
    ...await list("select relname || ' ' || relrowsecurity v from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1"),
  ];
  return { tables, shape };
}
export function compare(want, got) {
  const wrong = [];
  for (const t of new Set([...Object.keys(want.tables), ...Object.keys(got.tables)])) {
    const a = want.tables[t], b = got.tables[t];
    if (!a || !b) wrong.push(`${t}: ${a ? "missing" : "unexpected"}`); else if (a.rows !== b.rows) wrong.push(`${t}: ${b.rows} rows instead of ${a.rows}`); else if (a.sum !== b.sum) wrong.push(`${t}: contents differ`);
  }
  for (const s of want.shape) if (!got.shape.includes(s)) wrong.push(`structure missing: ${s.slice(0, 120)}`);
  for (const s of got.shape) if (!want.shape.includes(s)) wrong.push(`structure added: ${s.slice(0, 120)}`);
  return wrong;
}

/** Runs docker. `input` goes to its stdin. Secrets travel in the environment, so they aren't in any process list. */
export function docker(args, { input, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn("docker", args, { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"], windowsHide: true }), out = [], err = [];
    p.stdout.on("data", (d) => out.push(d)); p.stderr.on("data", (d) => err.push(d)); p.stdin.on("error", () => {});
    p.on("error", () => reject(new Error("Docker isn't available. Open Docker Desktop and try again.")));
    p.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(Buffer.concat(err).toString().replace(/postgres(ql)?:\/\/\S+/g, "[address]").trim().split("\n").slice(-4).join("\n")))));
    p.stdin.end(input);
  });
}
/** pg_dump or pg_restore against an address, from inside a container. */
function tool(address, command, input, more = {}) {
  const url = new URL(address), here = isLocal(address), linux = process.platform === "linux";
  const env = { PGHOST: here && !linux ? "host.docker.internal" : url.hostname, PGPORT: url.port || "5432", PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1)), ...(here ? { PGSSLMODE: "prefer" } : process.env.BACKUP_DB_SSL === "no-verify" ? { PGSSLMODE: "require" } : { PGSSLMODE: "verify-full", PGSSLROOTCERT: "system" }),
    // Render ends the encryption at a proxy in front of the database, so binding the login to that channel always fails there.
    PGCHANNELBINDING: "disable", ...more };
  return docker(["run", "--rm", "-i", ...(here && linux ? ["--network", "host"] : []), ...Object.keys(env).flatMap((k) => ["-e", k]), IMAGE, ...command], { input, env });
}

export async function dump(address) {
  const db = await connect(address);
  try {
    // One frozen view of the data for both the checksums and the copy, so a busy site can't make them disagree.
    await db.query("begin isolation level repeatable read read only"); await db.query("set local statement_timeout = 0"); await db.query("set local idle_in_transaction_session_timeout = 0");
    const { rows: [{ id }] } = await db.query("select pg_export_snapshot() id");
    const [print, data] = [await fingerprint(db), await tool(address, ["pg_dump", "--format=custom", "--no-owner", "--no-privileges", "--schema=public", `--snapshot=${id}`])];
    if (!print.tables.users || !print.tables.dishes) throw new Error("That database isn't Twiggy's: it has no users or dishes table.");
    return { manifest: { made_at: new Date().toISOString(), ...print }, dump: data };
  } finally { await db.end().catch(() => {}); }
}
export async function restore(address, { manifest, dump: data }) {
  const db = await connect(address);
  try {
    const { rows: [{ n }] } = await db.query("select count(*)::int n from pg_tables where schemaname = 'public'");
    if (n) throw new Error(`That database already has ${n} tables. Restoring only works into an empty one, so nothing can be overwritten.`);
    const list = (await tool(address, ["sh", "-c", "cat > /tmp/d && pg_restore --list /tmp/d"], data)).toString().split("\n").filter((l) => !/ SCHEMA - public | COMMENT - SCHEMA public /.test(l)).join("\n");
    // All or nothing: a failure part-way leaves the database empty. The public schema already exists everywhere, so it's skipped.
    await tool(address, ["sh", "-c", `printf '%s' "$RESTORE_LIST" > /tmp/l && cat > /tmp/d && pg_restore --single-transaction --exit-on-error --no-owner --no-privileges --use-list=/tmp/l --dbname="$PGDATABASE" /tmp/d`], data, { RESTORE_LIST: list });
    const wrong = compare(manifest, await fingerprint(db));
    if (wrong.length) throw new Error(`The restored copy doesn't match the backup:\n  ${wrong.slice(0, 10).join("\n  ")}`);
  } finally { await db.end().catch(() => {}); }
}
/** A database in its own container, reachable only from this computer, removed afterwards. */
export async function throwaway(work) {
  const name = `twiggy-restore-${randomBytes(4).toString("hex")}`, password = randomBytes(18).toString("hex");
  try {
    await docker(["run", "-d", "--rm", "--name", name, "-e", "POSTGRES_PASSWORD", "-e", "POSTGRES_DB=twiggy", "-p", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data", IMAGE], { env: { POSTGRES_PASSWORD: password } });
    const port = (await docker(["port", name, "5432/tcp"])).toString().trim().split(":").pop(), address = `postgres://postgres:${password}@127.0.0.1:${port}/twiggy`;
    for (let i = 0; ; i++) { try { await (await connect(address)).end(); break; } catch (e) { if (i > 80) throw e; await new Promise((r) => setTimeout(r, 500)); } }
    return await work(address, name);
  } finally { await docker(["rm", "-f", name]).catch(() => {}); }
}

/* ---------- the three commands ---------- */
async function ask(question, name) {
  if (process.env[name]) return process.env[name];
  if (!process.stdin.isTTY) throw new Error(`Run this in a normal window so it can ask, or set ${name}.`);
  process.stdout.write(`${question}\n(what you type or paste stays hidden): `);
  return new Promise((resolve) => {
    let text = ""; const { stdin } = process; stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const on = (chunk) => { for (const c of chunk) {
      if (c === "\u0003") { stdin.setRawMode(false); process.stdout.write("\n"); process.exit(130); }
      if (c === "\r" || c === "\n") { stdin.setRawMode(false); stdin.pause(); stdin.off("data", on); process.stdout.write("\n"); return resolve(text.trim()); }
      if (c === "\u007f" || c === "\b") text = text.slice(0, -1); else if (c >= " ") text += c;
    } };
    stdin.on("data", on);
  });
}
const show = (tables) => { for (const [t, { rows }] of Object.entries(tables)) if (rows) console.log(`  ${t.padEnd(20)} ${rows}`); };
const open = async (file) => { if (!file || !existsSync(file)) throw new Error("Say which backup file to use."); return unseal(await ask("The backup's passphrase", "BACKUP_PASSPHRASE"), readFileSync(file)); };

async function main([command, file]) {
  if (command === "create") {
    const folder = path.resolve(process.env.BACKUP_FOLDER ?? FOLDER);
    if (`${folder}${path.sep}`.toLowerCase().startsWith(`${project}${path.sep}`.toLowerCase())) throw new Error("Backups hold private data, so they can't be kept inside the project folder.");
    const address = await ask("The database's address. On Render: twiggy-db > Connect > External > External Database URL", "BACKUP_DATABASE_URL");
    const passphrase = await ask("Choose a passphrase of at least 12 characters. Without it the backup can't be opened, by anyone", "BACKUP_PASSPHRASE");
    if (passphrase.length < 12) throw new Error("Use at least 12 characters.");
    if (!process.env.BACKUP_PASSPHRASE && passphrase !== await ask("The same passphrase again", "BACKUP_PASSPHRASE")) throw new Error("The two didn't match. Nothing was saved.");
    console.log("Copying the database..."); const copy = await dump(address);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const target = path.join(folder, `twiggy-${copy.manifest.made_at.replace(/[:.]/g, "-")}.backup`);
    writeFileSync(target, seal(passphrase, copy.manifest, copy.dump), { mode: 0o600, flag: "wx" });
    console.log("Testing it: restoring into a throwaway database..."); const back = unseal(passphrase, readFileSync(target)); await throwaway((a) => restore(a, back));
    show(copy.manifest.tables); console.log(`\nSaved and tested: ${target} (${Math.round(statSync(target).size / 1024)} KB)\nKeep the passphrase somewhere else. Copy the file to a second place you trust, never to GitHub.`);
    const old = readdirSync(folder).filter((f) => f.endsWith(".backup") && Date.now() - statSync(path.join(folder, f)).mtimeMs > 30 * 86400_000);
    if (old.length) console.log(`\nOlder than 30 days, and may hold accounts that were deleted since. Delete them yourself when you no longer need them:\n  ${old.join("\n  ")}`);
  } else if (command === "verify") {
    const copy = await open(file); console.log(`Backup from ${copy.manifest.made_at}. Restoring into a throwaway database...`);
    await throwaway((a) => restore(a, copy)); show(copy.manifest.tables); console.log("\nEvery table, row, key and index matches.");
  } else if (command === "restore") {
    const copy = await open(file), address = await ask("The new, empty database's address", "RESTORE_DATABASE_URL");
    console.log(`Restoring the backup from ${copy.manifest.made_at} into ${new URL(address).hostname}...`); await restore(address, copy);
    show(copy.manifest.tables); console.log("\nRestored, and every row matches the backup. docs/BACKUP.md says how to point Twiggy at it.");
  } else throw new Error("Use: npm run backup, npm run backup:verify -- FILE, or npm run backup:restore -- FILE");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch((e) => { console.error(`\n${String(e?.message ?? e).replace(/postgres(ql)?:\/\/\S+/g, "[address]")}`); process.exit(1); });
