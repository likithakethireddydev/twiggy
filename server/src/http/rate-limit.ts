import type { NextFunction, Request, Response } from "express";
import { TwiggyError } from "../errors.js";

const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
/** Tests switch limits off. Production ignores the switch, so a stray setting can't open the door. */
const off = () => process.env.RATE_LIMIT === "off" && process.env.NODE_ENV !== "production";

/** Counts per key in a fixed window, held in memory. Enough for one instance; use a shared store before running several. */
export class Counter {
  private hits = new Map<string, { count: number; reset: number }>();
  constructor(private readonly max: number, private readonly windowMs = MINUTE) {}
  private entry(key: string) {
    const now = Date.now();
    let e = this.hits.get(key);
    if (!e || e.reset < now) {
      if (this.hits.size >= 5000) for (const [k, v] of this.hits) if (v.reset < now) this.hits.delete(k);
      if (this.hits.size >= 20_000) this.hits.delete(this.hits.keys().next().value!); // a flood of new keys can't fill the memory
      this.hits.delete(key); this.hits.set(key, (e = { count: 0, reset: now + this.windowMs }));
    }
    return e;
  }
  /** Adds to the count. False when that goes over the limit. */
  take(key: string, cost = 1) { return off() || (this.entry(key).count += cost) <= this.max; }
  full(key: string) { return !off() && this.entry(key).count >= this.max; }
  clear(key: string) { this.hits.delete(key); }
  retryAfter(key: string) { return Math.max(1, Math.ceil((this.entry(key).reset - Date.now()) / 1000)); }
}

export function tooMany(res: Response, seconds: number, message = "Too many requests. Wait a minute and try again.") {
  res.setHeader("Retry-After", seconds);
  return new TwiggyError("RATE_LIMITED", message);
}
export const address = (req: Request) => req.ip ?? "unknown";

/** Requests by address. Limits per person are counted after sign-in, by account, because a caller can vary any header it sends. */
export function rateLimit(max: number, windowMs = MINUTE) {
  const counter = new Counter(max, windowMs);
  return (req: Request, res: Response, next: NextFunction) => {
    const key = address(req);
    next(counter.take(key) ? undefined : tooMany(res, counter.retryAfter(key)));
  };
}
