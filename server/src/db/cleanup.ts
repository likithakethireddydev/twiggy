import { log, reason } from "../log.js";
import { pool } from "./pool.js";

/**
 * Removes what nobody can reach any more, so throwaway evaluation accounts can't fill a small database.
 * An evaluation account has no password. Once its last token has expired there is no way back into it. We wait another day anyway.
 */
export async function cleanUp() {
  const gone = async (sql: string) => { let n = 0; for (;;) { const { rowCount } = await pool.query(sql); n += rowCount ?? 0; if ((rowCount ?? 0) < 500) return n; } };
  return {
    eval_users: await gone(`delete from users where id in (select u.id from users u where u.is_eval and u.created_at < now() - interval '2 days'
      and not exists (select 1 from mcp_tokens t where t.user_id = u.id and t.expires_at > now() - interval '1 day') limit 500)`),
    confirmations: await gone("delete from confirmations where id in (select id from confirmations where consumed_at is null and expires_at < now() - interval '1 day' limit 500)"),
    tokens: await gone("delete from mcp_tokens where id in (select id from mcp_tokens where expires_at < now() - interval '1 day' limit 500)"),
    links: await gone("delete from group_links where token_hash in (select token_hash from group_links where expires_at < now() - interval '1 day' limit 500)"),
    resets: await gone("delete from password_resets where token_hash in (select token_hash from password_resets where expires_at < now() limit 500)"),
    sessions: await gone("delete from revoked_sessions where jti in (select jti from revoked_sessions where expires_at < now() limit 500)"),
  };
}
export function startCleanUp() {
  const run = () => void cleanUp().then((n) => { if (Object.values(n).some(Boolean)) log("info", "cleaned_up", n); }, (error) => log("error", "cleanup_failed", reason(error)));
  const first = setTimeout(run, 60_000), timer = setInterval(run, 3600_000);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}
