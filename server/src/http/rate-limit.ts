import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { TwiggyError } from "../errors.js";

/** Requests per minute, held in memory: by address, or by credential where the caller has one. Enough for one instance; use a shared store before running several. */
export function rateLimit(perMinute: number, by: "address" | "credential" = "address") {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (process.env.RATE_LIMIT === "off") return next();
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const credential = by === "credential" && (req.headers.authorization ?? req.headers.cookie);
    const key = credential ? createHash("sha256").update(credential).digest("base64") : req.ip ?? "unknown";
    const entry = hits.get(key);
    if (!entry || entry.reset < now) { hits.set(key, { count: 1, reset: now + 60_000 }); return next(); }
    if (++entry.count > perMinute) {
      res.setHeader("Retry-After", Math.ceil((entry.reset - now) / 1000));
      return next(new TwiggyError("RATE_LIMITED", "Too many requests. Wait a minute and try again."));
    }
    next();
  };
}
