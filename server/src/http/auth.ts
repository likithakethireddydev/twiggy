import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { jwtVerify, SignJWT } from "jose";
import { config } from "../config.js";
import { one, pool, transaction, type Db } from "../db/pool.js";
import { TwiggyError } from "../errors.js";
import { saveProfile, type ProfileInput } from "../commerce/profile.js";

const ISSUER = "twiggy";
/** Two audiences, so a leaked assistant token can't open the website and a browser session can't be pasted into an assistant. */
type Audience = "twiggy-web" | "twiggy-mcp";
export const SESSION_SECONDS = 7 * 24 * 3600;

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number, o: object) => Promise<Buffer>;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}:${(await scryptAsync(password, salt, 32, COST)).toString("base64")}`;
}
const DUMMY = `${Buffer.alloc(16).toString("base64")}:${Buffer.alloc(32).toString("base64")}`;
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":").map((s) => Buffer.from(s, "base64")) as [Buffer, Buffer];
  return timingSafeEqual(await scryptAsync(password, salt, 32, COST), hash);
}

const sign = (userId: string, audience: Audience, seconds: number, jti: string) =>
  new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuer(ISSUER).setAudience(audience)
    .setJti(jti).setIssuedAt().setExpirationTime(`${seconds}s`).sign(config.jwtSecret);

export const createSession = (userId: string) => sign(userId, "twiggy-web", SESSION_SECONDS, randomUUID());

export async function createMcpToken(db: Db, userId: string, label: string, seconds: number) {
  const id = randomUUID();
  await db.query("insert into mcp_tokens (id, user_id, label, expires_at) values ($1,$2,$3, now() + make_interval(secs => $4))", [id, userId, label, seconds]);
  return { id, token: await sign(userId, "twiggy-mcp", seconds, id) };
}

export async function verifyToken(token: string | undefined, audience: Audience): Promise<string> {
  const refuse = () => new TwiggyError("UNAUTHENTICATED", audience === "twiggy-mcp" ? "Send a valid Twiggy token as: Authorization: Bearer <token>" : "Log in to continue");
  if (!token) throw refuse();
  let claims;
  try {
    claims = (await jwtVerify(token, config.jwtSecret, { issuer: ISSUER, audience, algorithms: ["HS256"] })).payload;
  } catch { throw refuse(); }
  if (audience === "twiggy-mcp") {
    // MCP tokens live long, so they are checked against the database and can be revoked.
    if (!(await one(pool, "select 1 from mcp_tokens where id = $1 and user_id = $2 and revoked_at is null and expires_at > now()", [claims.jti, claims.sub]))) throw refuse();
  } else if (!(await one(pool, "select 1 from users where id = $1", [claims.sub]))) throw refuse();
  return claims.sub!;
}

export async function signUp(input: { email: string; password: string; name: string }) {
  const hash = await hashPassword(input.password);
  return transaction(async (db) => {
    const user = await one<{ id: string }>(db, "insert into users (email, password_hash, name) values ($1,$2,$3) on conflict (email) do nothing returning id",
      [input.email.toLowerCase(), hash, input.name.trim()]);
    if (!user) throw new TwiggyError("CONFLICT", "There's already an account with that email. Log in instead.");
    await saveProfile(db, user.id, {}, false);
    return user.id;
  });
}
export async function logIn(email: string, password: string) {
  const user = await one<{ id: string; password_hash: string | null }>(pool, "select id, password_hash from users where email = $1", [email.toLowerCase()]);
  const ok = await checkPassword(password, user?.password_hash ?? DUMMY); // same work either way, so timing doesn't reveal accounts
  if (!ok || !user?.password_hash) throw new TwiggyError("UNAUTHENTICATED", "That email and password don't match");
  return user.id;
}
/** POST /api/eval/token: a brand-new user with exactly this profile. It can never return an existing user. */
export async function createEvalUser(profile: ProfileInput) {
  return transaction(async (db) => {
    const user = await one<{ id: string }>(db, "insert into users (email, name, is_eval) values ($1, 'Eval user', true) returning id", [`eval-${randomUUID()}@eval.invalid`]);
    await saveProfile(db, user!.id, profile);
    return { userId: user!.id, token: (await createMcpToken(db, user!.id, "eval", 24 * 3600)).token };
  });
}
