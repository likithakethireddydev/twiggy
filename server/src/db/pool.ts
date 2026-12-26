import pg from "pg";
import { config } from "../config.js";
import { log } from "../log.js";

pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: 10,
  connectionTimeoutMillis: 10_000, // an unreachable database gives an error, not a request that hangs
  keepAlive: true,
  ...(config.statementTimeoutMs && { statement_timeout: config.statementTimeoutMs, idle_in_transaction_session_timeout: 30_000 }),
  ssl: config.databaseSsl,
});
pool.on("error", (error) => log("warn", "db_connection_lost", { error: error.message }));

export type Db = Pick<pg.PoolClient, "query">;

export async function rows<T>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, params)).rows as T[];
}
export async function one<T>(db: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0];
}
export async function transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {}); // on a lost connection this fails too, and would hide the real error
    throw error;
  } finally {
    client.release();
  }
}
