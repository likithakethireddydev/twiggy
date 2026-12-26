# MCP tools

Endpoint: `POST /mcp`, Streamable HTTP, stateless. Send `Authorization: Bearer TOKEN` on every request. A missing, expired or revoked token gets `401` with `WWW-Authenticate`.

Every tool has a typed input and output schema (`tools/list`). A refusal comes back with `isError: true` and JSON text: `{"error":{"code","message","details"}}`.

| Tool | Input | Returns |
| --- | --- | --- |
| `search_restaurants` | all optional: `query`, `cuisine`, `veg_only`, `diet`, `avoid_allergens`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `max_spice`, `include_closed`, `sort`, `limit`, `dishes_per_restaurant` | `results` with matching dishes, `withheld` (how many matches were unsafe, and why), `closed_matches` |
| `get_menu` | `restaurant_id`, optional `diet`, `avoid_allergens`, `only_safe` | the restaurant, and every dish with `safe_for_you` and `conflicts` |
| `add_to_cart` | `dish_id`, optional `quantity` (1), `mode` (`add` or `set`), `replace_dish_id`, `replace_cart`, `diet`, `avoid_allergens` | `cart` |
| `view_cart` | none | `cart` |
| `preview_order` | optional `max_total`, `max_eta_minutes`, `diet`, `avoid_allergens` | `confirmation_id`, `expires_at`, `cart`, `total`, `eta_minutes`, `deliver_to`, `extra_confirmation_required` |
| `place_order` | `confirmation_id`, optional `confirm_extra` | `order` |
| `track_order` | optional `order_id` (default: latest) | `order` with its timeline |
| `cancel_order` | optional `order_id` (default: latest) | `order` |

To change a quantity, use `mode: "set"`. Quantity 0 removes the dish. To swap, pass the old dish as `replace_dish_id`.

## Protocol errors

These come back as JSON-RPC errors with an HTTP status: `400` broken JSON (`-32700`) or an unknown `mcp-protocol-version`, `401` bad token, `405` anything but POST, `406` an `Accept` without both JSON and event-stream, `413` over 200 KB, `415` not JSON, `403` a request from another website's page, `429` more than 600 calls a minute for one account, with `Retry-After`. Each call in a batch counts, and a batch holds at most 100. The server speaks protocol versions 2024-10-07 to 2025-11-25.

Assistants, scripts and tools on your own computer can call `/mcp` freely. A web page on another site can't: the `Origin` check follows the MCP specification's advice.

## Confirming

1. `preview_order` gives a `confirmation_id`, valid for ten minutes.
2. Show the preview and wait for the user's yes.
3. `place_order` with that id. It works once. Any change to the cart, profile, prices or a newer preview cancels it.

If the total is above ₹2,000 or the user's budget, step 3 answers `EXTRA_CONFIRMATION_REQUIRED` and places nothing. `details.confirmation_id` is a new id. Ask the user again, then call `place_order` with the new id and `confirm_extra: true`. Sending `confirm_extra` the first time doesn't skip this.

## Error codes

| Code | Meaning |
| --- | --- |
| `ALLERGEN_CONFLICT`, `DIET_CONFLICT` | The dish or cart breaks the user's rules |
| `RESTAURANT_CLOSED`, `OUT_OF_DELIVERY_AREA` | It can't take or deliver this order |
| `DIFFERENT_RESTAURANT` | The cart is from another restaurant. Use `replace_cart` |
| `QUANTITY_LIMIT` | More than 20 of one dish |
| `CART_EMPTY` | Nothing to preview |
| `OVER_MAX_TOTAL`, `OVER_MAX_ETA` | Breaks a limit you passed to the preview |
| `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_USED`, `CART_CHANGED` | Preview again |
| `EXTRA_CONFIRMATION_REQUIRED` | Ask the user a second time |
| `NOT_CANCELLABLE` | Cooking has started, or it's already finished or cancelled |
| `INVALID_INPUT` | The input has a character that can't be stored |
| `NOT_FOUND` | No such dish, restaurant or order for this user |
