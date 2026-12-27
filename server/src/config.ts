import { randomBytes } from "node:crypto";

const env = process.env;
const production = env.NODE_ENV === "production";

function secret(): Uint8Array {
  const value = env.JWT_SECRET;
  if (value && value.length >= 32) return new TextEncoder().encode(value);
  if (production) throw new Error("JWT_SECRET must be set to at least 32 characters in production");
  console.warn("[config] JWT_SECRET not set: using a random one, so sessions end when the server restarts");
  return randomBytes(48);
}
const int = (name: string, fallback: number) => {
  const n = Number(env[name] ?? fallback);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
};

export const config = {
  production,
  port: int("PORT", 4000),
  /** Which commit is running. Render sets this. */
  commit: env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null,
  databaseUrl: env.DATABASE_URL ?? "postgres://postgres@localhost:5433/twiggy",
  /** "true" verifies the certificate (add DATABASE_CA for a private authority such as Supabase's). "no-verify" only encrypts. */
  databaseSsl: env.DATABASE_SSL === "true" ? { rejectUnauthorized: true, ...(env.DATABASE_CA && { ca: env.DATABASE_CA.replaceAll("\\n", "\n") }) }
    : env.DATABASE_SSL === "no-verify" ? { rejectUnauthorized: false } : undefined,
  /** The longest one query may run. 0 turns it off, for connection poolers that refuse the setting. */
  statementTimeoutMs: int("DB_STATEMENT_TIMEOUT_MS", 15_000),
  /** How many proxies sit in front of this server. Used to find the caller's real address. */
  trustProxy: int("TRUST_PROXY", 1),
  jwtSecret: secret(),
  /** Browser origins allowed to make state-changing requests. */
  webOrigins: [env.WEB_ORIGIN, env.RENDER_EXTERNAL_URL].filter(Boolean).join(",").concat(env.WEB_ORIGIN || env.RENDER_EXTERNAL_URL ? "" : "http://localhost:3000").split(",").map((s) => s.trim()).filter(Boolean),
  /** Where Genie reaches the MCP server. It is a real MCP client, over HTTP, like any other. */
  mcpUrl: env.MCP_URL ?? `http://127.0.0.1:${int("PORT", 4000)}/mcp`,
  evalTokenEnabled: env.EVAL_TOKEN_ENABLED !== "false",
  confirmationTtlSeconds: int("CONFIRMATION_TTL_SECONDS", 600),
  extraConfirmationAbove: int("EXTRA_CONFIRMATION_ABOVE", 2000),
  /** is_open is the dataset's rule for closed restaurants. Set to true to also apply open_hours (IST). */
  enforceOpenHours: env.ENFORCE_OPEN_HOURS === "true",
  /** 1 = a full delivery takes five minutes. 10 = thirty seconds. */
  simulatorSpeed: int("SIMULATOR_SPEED", 1),
  /** Password reset mail. The key and the verified sender address are typed into the host's settings by the owner. */
  email: { url: env.EMAIL_API_URL?.trim() || "https://api.brevo.com/v3/smtp/email", apiKey: env.EMAIL_API_KEY?.trim() || undefined, from: env.EMAIL_FROM?.trim() || undefined },
  /** A web or email address that MET Norway can reach us at. It is sent to them, so the owner decides. Empty = that weather source is off. */
  weatherContact: env.WEATHER_CONTACT?.trim() || undefined,
  llm: {
    provider: (env.LLM_PROVIDER ?? "gemini") as "gemini" | "groq" | "openrouter" | "openai-compatible",
    model: env.LLM_MODEL,
    apiKey: env.LLM_API_KEY ?? env.GEMINI_API_KEY ?? env.GROQ_API_KEY ?? env.OPENROUTER_API_KEY,
    baseUrl: env.LLM_BASE_URL,
    /** Most requests we send the provider in any minute; more wait their turn. Free tiers cut you off beyond theirs. 0 = no limit. */
    requestsPerMinute: int("LLM_RPM", 10),
    /** The longest a request may wait for a free slot. Beyond this the built-in rules answer now, instead of a model that would time out. */
    maxWaitMs: int("LLM_MAX_WAIT_MS", 25_000),
    timeoutMs: int("LLM_TIMEOUT_MS", 45_000),
    /** Replies from the model one account may use in a day. After that the built-in rules answer, so one person can't use up everyone's quota. */
    turnsPerUserPerDay: int("LLM_TURNS_PER_USER", 60),
    retries: int("LLM_RETRIES", 1),
    /** USD per million tokens, used only for the cost estimate. Look these up for your model. */
    inputPrice: int("LLM_INPUT_USD_PER_MTOK", 0),
    outputPrice: int("LLM_OUTPUT_USD_PER_MTOK", 0),
  },
};
