# REST API

The website uses this. Sign-up and login set an HTTP-only session cookie, and everything except the first five rows and guest links needs it. Errors look like `{"error":{"code","message","details"}}`, with the codes in [MCP.md](MCP.md).

| Method and path | Does |
| --- | --- |
| `POST /api/eval/token` | Creates a test user and returns an MCP token. Off when `EVAL_TOKEN_ENABLED=false` |
| `GET /api/health` | Checks the database (`503` if it's down). `genie` is the model that is set up, `answering` is `rules` while its daily quota is used up, and `commit` is the version running |
| `POST /api/auth/signup`, `/login`, `/logout` | `{name, email, password}` or `{email, password}` |
| `POST /api/auth/forgot` | `{email}`. Always the same `202`, whether or not the account exists. `503` if no email service is set up |
| `POST /api/auth/reset` | `{token, password}`. Signs out every session and assistant key. A used or expired link gets `RESET_LINK_INVALID` |
| `POST /api/me/delete` | `{password, confirm: "DELETE"}`. Deletes the signed-in account. `ACTIVE_ORDER` (409) while an order is being cooked or delivered |
| `GET`, `PUT /api/me` | Profile: `diet`, `allergens`, `city`, `address_line`, `lat`, `lng`, `budget` |
| `GET /api/options` | Cities, diets and labelled allergens |
| `GET /api/restaurants` | Search. Takes the same filters as `search_restaurants`, as query parameters |
| `GET /api/restaurants/:id` | Menu |
| `GET /api/showcase` | Well-rated open kitchens for the homepage. No login needed |
| `GET /api/suggestions` | Ideas from the time of day, weather and past orders |
| `GET`, `POST`, `DELETE /api/cart` | View, change (same body as `add_to_cart`) or empty the cart |
| `POST /api/orders/preview` | Returns a confirmation id |
| `POST /api/orders` | `{confirmation_id, confirm_extra?}` |
| `GET /api/orders`, `/api/orders/:id` | Order history, or one order |
| `GET /api/orders/:id/stream` | Server-sent events, one for each status change |
| `POST /api/orders/:id/cancel`, `/reorder` | Cancel an order, or put it back in the cart |
| `POST`, `DELETE /api/group` | Start or end a group order link |
| `GET /api/group/:token`, `POST /api/group/:token/items` | Guests: view the menu and add a dish. No login |
| `GET`, `POST`, `DELETE /api/mcp-tokens` | Manage keys for other assistants |
| `POST /api/genie/chat` | `{message, conversation_id?, dish_id?}`. Streams `text`, `retract` (drop the text so far, and the cards if `cards` is true), `tool`, `card`, `cart`, `engine` and `done` events |
| `GET`, `DELETE /api/genie/conversations/:id` | Past chats |
