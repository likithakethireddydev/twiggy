import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { log } from "../log.js";
import { one, pool, transaction } from "./pool.js";

const directory = new URL("../../migrations/", import.meta.url);

export async function migrate() {
  // The advisory lock stops two instances that boot together from migrating at once.
  await transaction(async (db) => {
    await db.query("set local statement_timeout = 0"); // a migration may take longer than a request is allowed to
    await db.query("select pg_advisory_xact_lock(827413)");
    await db.query("create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())");
    await db.query("alter table schema_migrations enable row level security");
    for (const name of (await readdir(directory)).filter((f) => f.endsWith(".sql")).sort()) {
      if (await one(db, "select 1 from schema_migrations where name = $1", [name])) continue;
      await db.query(await readFile(new URL(name, directory), "utf8"));
      await db.query("insert into schema_migrations (name) values ($1)", [name]);
      log("info", "migrated", { name });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrate();
  await pool.end();
}
