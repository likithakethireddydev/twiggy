import { createHash, randomBytes } from "node:crypto";
import { CANCELLABLE } from "../commerce/orders.js";
import { config } from "../config.js";
import { one, pool, rows, transaction } from "../db/pool.js";
import { changedEmail, resetEmail, sendEmail } from "../email.js";
import { TwiggyError } from "../errors.js";
import { audit, log, reason } from "../log.js";
import { checkPassword, DUMMY, hashPassword } from "./auth.js";
import { passwordProblem } from "./password.js";

export const RESET_MINUTES = 30;
const LIVE_LINKS = 3;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const EXPIRED = () => new TwiggyError("RESET_LINK_INVALID", "This link has expired or was already used. Ask for a new one.");

/** Runs after the caller has been answered, so neither the reply nor its timing says whether the account exists. */
export async function sendResetLink(email: string): Promise<void> {
  try {
    const user = await one<{ id: string; email: string }>(pool, "select id, email from users where email = $1 and password_hash is not null and not is_eval", [email.toLowerCase()]);
    if (!user) return;
    const token = randomBytes(32).toString("base64url");
    const made = await transaction(async (db) => {
      await db.query("select 1 from users where id = $1 for update", [user.id]); // two requests at once can't both squeeze under the limit
      const { n } = (await one<{ n: number }>(db, "select count(*) n from password_resets where user_id = $1 and expires_at > now()", [user.id]))!;
      if (n >= LIVE_LINKS) return false;
      await db.query("insert into password_resets (token_hash, user_id, expires_at) values ($1,$2, now() + make_interval(mins => $3))", [hash(token), user.id, RESET_MINUTES]);
      return true;
    });
    if (!made) return audit("reset_link_withheld", { user: user.id }, "warn");
    // The address comes from settings, never from the request. After the #, the secret stays in the browser: it is not in any server's log.
    try { await sendEmail(resetEmail(user.email, `${config.webOrigins[0]}/reset#${token}`, RESET_MINUTES)); } catch (error) {
      await pool.query("delete from password_resets where token_hash = $1", [hash(token)]); throw error;
    }
    audit("reset_link_sent", { user: user.id });
  } catch (error) { log("error", "reset_email_failed", reason(error)); }
}

/** Uses up the link, changes the password, and signs out every browser and assistant. Returns the account's email. */
export async function resetPassword(token: string, password: string): Promise<{ id: string; email: string }> {
  const user = await one<{ id: string; email: string; name: string }>(pool, "select u.id, u.email, u.name from password_resets r join users u on u.id = r.user_id where r.token_hash = $1 and r.expires_at > now()", [hash(token)]);
  if (!user) throw EXPIRED();
  // Checked before the link is used up, so a weak choice doesn't cost a new email.
  const weak = passwordProblem(password, [user.email.split("@")[0]!, user.email, user.name.replace(/\s+/g, "")]);
  if (weak) throw new TwiggyError("INVALID_INPUT", weak);
  const stored = await hashPassword(password);
  await transaction(async (db) => {
    await db.query("select 1 from users where id = $1 for update", [user.id]);
    if (!(await one(db, "delete from password_resets where token_hash = $1 and expires_at > now() returning 1", [hash(token)]))) throw EXPIRED();
    await db.query("update users set password_hash = $2, session_version = session_version + 1 where id = $1", [user.id, stored]);
    await db.query("delete from password_resets where user_id = $1", [user.id]);
    await db.query("update mcp_tokens set revoked_at = now() where user_id = $1 and revoked_at is null", [user.id]);
    await db.query("update group_links set closed_at = now() where user_id = $1 and closed_at is null", [user.id]);
  });
  audit("password_reset", { user: user.id });
  void sendEmail(changedEmail(user.email)).catch((error) => log("error", "changed_email_failed", reason(error)));
  return user;
}

/** True when this is the signed-in person's own password. */
export async function ownPassword(userId: string, password: string): Promise<boolean> {
  const user = await one<{ password_hash: string | null }>(pool, "select password_hash from users where id = $1", [userId]);
  return (await checkPassword(password, user?.password_hash ?? DUMMY)).ok && Boolean(user?.password_hash);
}

/**
 * Deletes everything held about one person. `userId` comes from the session, never from the request.
 * An order that can still be cancelled is cancelled first. One being cooked or delivered blocks this until it arrives.
 * Restaurants and dishes belong to no one, so no link leads from an account to them.
 */
export async function deleteAccount(userId: string): Promise<{ cancelled: string[] }> {
  const cancelled = await transaction(async (db) => {
    // The cart is locked first because ordering starts there too. A new order then waits, and finds no account, instead of slipping in between.
    await db.query("select 1 from carts where user_id = $1 for update", [userId]);
    if (!(await one(db, "select 1 from users where id = $1 for update", [userId]))) throw new TwiggyError("UNAUTHENTICATED", "This account no longer exists");
    const open = await rows<{ id: string; status: string }>(db, "select id, status from orders where user_id = $1 and status not in ('DELIVERED','CANCELLED') order by id for update", [userId]);
    const busy = open.find((o) => !CANCELLABLE.includes(o.status as (typeof CANCELLABLE)[number]));
    if (busy) throw new TwiggyError("ACTIVE_ORDER", `Order ${busy.id} is already ${busy.status === "PREPARING" ? "being cooked" : "on its way"}. You can delete your account once it arrives.`, { order_id: busy.id });
    await db.query("delete from users where id = $1", [userId]);
    return open.map((o) => o.id);
  });
  audit("account_deleted", { user: userId, orders_cancelled: cancelled.length });
  return { cancelled };
}
