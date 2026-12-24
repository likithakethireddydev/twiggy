import pg from "pg";
/** Starts every run from an empty database, so the migrations themselves are tested too. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/twiggy_test";
  if (!/test/.test(new URL(url).pathname)) throw new Error(`Refusing to wipe ${new URL(url).pathname}: the test database name must contain "test"`);
  process.env.DATABASE_URL = url;
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("drop schema public cascade; create schema public;");
  await client.end();
  const { migrate } = await import("../src/db/migrate.js");
  const { seed } = await import("../src/db/seed.js");
  const { pool } = await import("../src/db/pool.js");
  await migrate(); await seed(); await seed(); // twice: seeding has to be repeatable
  await pool.end();
}
