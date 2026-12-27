export type ErrorCode =
  | "UNAUTHENTICATED" | "FORBIDDEN" | "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMITED"
  | "ALLERGEN_CONFLICT" | "DIET_CONFLICT" | "RESTAURANT_CLOSED" | "DIFFERENT_RESTAURANT" | "OUT_OF_DELIVERY_AREA"
  | "QUANTITY_LIMIT" | "CART_EMPTY" | "OVER_MAX_TOTAL" | "OVER_MAX_ETA"
  | "CONFIRMATION_INVALID" | "CONFIRMATION_EXPIRED" | "CONFIRMATION_USED" | "CART_CHANGED"
  | "EXTRA_CONFIRMATION_REQUIRED" | "NOT_CANCELLABLE"
  | "RESET_LINK_INVALID" | "ACTIVE_ORDER" | "UNAVAILABLE";

const HTTP: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, INVALID_INPUT: 400, NOT_FOUND: 404, RATE_LIMITED: 429, RESET_LINK_INVALID: 400, UNAVAILABLE: 503,
  ALLERGEN_CONFLICT: 422, DIET_CONFLICT: 422, OVER_MAX_TOTAL: 422, OVER_MAX_ETA: 422,
};

/** Postgres can't store a null character. That is the caller's input, not our fault, so say so instead of "something went wrong". */
export const asRefusal = (error: unknown) => (error instanceof TwiggyError ? error
  : (error as { code?: unknown } | null)?.code === "22021" ? new TwiggyError("INVALID_INPUT", "That input has a character that isn't allowed")
  : ["22003", "22P02"].includes(String((error as { code?: unknown } | null)?.code)) ? new TwiggyError("INVALID_INPUT", "One of those values is out of range")
  // The only person or cart a new row can point to and miss is one deleted a moment ago.
  : (error as { code?: unknown; constraint?: string } | null)?.code === "23503" && /user_id/.test((error as { constraint?: string }).constraint ?? "") ? new TwiggyError("UNAUTHENTICATED", "This account no longer exists") : null);

/** An expected refusal. `details` is safe to show to the user and to a model. */
export class TwiggyError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
  get status() { return HTTP[this.code] ?? 409; }
  toJSON() { return { error: { code: this.code, message: this.message, ...(this.details && { details: this.details }) } }; }
}
