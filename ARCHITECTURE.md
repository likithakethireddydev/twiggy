# Architecture

## The pieces

```mermaid
flowchart LR
  subgraph Clients
    W[Website<br/>Next.js, React Three Fiber]
    X[Claude, Cursor,<br/>MCP Inspector]
  end
  subgraph Server["Server (one Node process)"]
    R[REST API]
    G[Genie<br/>one-turn orchestrator]
    M["/mcp<br/>Streamable HTTP, 8 tools"]
    C[Commerce core<br/>guardrails, cart, orders]
    S[Order simulator]
  end
  L[LLM<br/>Gemini, Groq or OpenRouter]
  P[(Postgres)]
  W -- cookie --> R --> C
  W -- chat, SSE --> G
  G -- "MCP over HTTP, 10-minute token" --> M --> C
  X -- bearer token --> M
  G <--> L
  C --> P
  S --> P
```

There is one implementation of each commerce rule, in `server/src/commerce`. REST, MCP, Genie, reorder and group links all call it. Genie has no private route to the cart: it opens an MCP client against `/mcp` with a short-lived token, so whatever holds for an outside assistant holds for Genie.

## Placing an order

```mermaid
sequenceDiagram
  actor U as User
  participant G as Genie
  participant T as MCP tools
  participant D as Postgres
  U->>G: something spicy under 300, no peanuts
  Note over G: Code extracts the limits and<br/>adds them to every tool call
  G->>T: search_restaurants, add_to_cart
  T->>D: check diet, allergens, open, quantity
  G->>T: preview_order (max_total 300)
  T->>D: save confirmation: user, cart version, hash, expiry
  T-->>G: confirmation id
  G-->>U: preview card
  U->>G: yes
  Note over G: Code matches the whole message<br/>against a list of approvals
  G->>T: place_order(confirmation id)
  T->>D: lock cart and confirmation, check everything again,<br/>insert order, spend confirmation (one transaction)
  alt above ₹2,000 or over budget
    T-->>G: not placed, new confirmation id
    G-->>U: ask again
  end
```

## Safety model

Assume the model is hostile and ask what still holds.

| Threat | What stops it |
| --- | --- |
| Model adds a dish with an allergen or outside the diet | `findConflicts` runs in `addToCart`, again at preview, and again under lock at placement |
| Model or user argues for a looser diet | `tighten` merges a request with the profile and can only make it stricter |
| Model places an order by itself | Genie's model isn't given `place_order` and never sees a confirmation id. Only the orchestrator calls it, after `consent()` accepts the user's message |
| One yes both accepts a substitute dish and orders it | `substitute.ts` compares each dish the model adds with the request. A stand-in is only offered, its yes only fills the cart, and the order needs another |
| "ok", "sure", 👍, "yes but make it two" | `consent()` needs the entire message to be an approval. Anything unclear gets a question |
| Confirmation reused, stolen, or stale | It is tied to the user, cart version and a hash of contents and prices. It expires, works once, and dies on any cart or profile change. `orders.confirmation_id` is unique |
| Two requests race | Every cart write and placement locks the cart row first |
| Large or over-budget order | The first `place_order` always refuses and issues a second id. Setting `confirm_extra` early doesn't skip it |
| Instructions in a restaurant description | Stripped before leaving the server. If something slips through, no tool takes an address, a discount or an approval |
| Someone else's cart or order | No tool takes a user id. Ownership is part of each query, and another user's id reads as "not found" |
| Model claims an order was placed | The order card appears only after the tool succeeds, and a false claim in text gets a correction |

Tokens for the website and for MCP have different audiences, so one can't be used as the other. MCP tokens are checked against the database on each request and can be revoked. Website sessions are HTTP-only cookies with an origin check on changes, and logging out ends them on the server. Each also carries the account's session version, so a password reset ends all of them at once by raising that number. Row-level security is on for every table with no policies, so Supabase's public API can't read anything.

## Genie's two engines

`agent.ts` handles one turn. It extracts limits, deals with a pending yes or no, and otherwise hands over to an engine:

- **Model** (`model.ts`): a Vercel AI SDK loop of up to eight steps over the MCP tools.
- **Rules** (`rules.ts`): intent parsing and fixed strategies over the same tools.

If the model's reply breaks off, a `retract` event takes back what was shown. If the cart hasn't changed and no order was cancelled, the model gets one more try when the connection was at fault, and after that the rules answer. When the failure says the daily quota is gone, Genie stops asking the model for 15 minutes, so replies stay quick instead of failing first each time, and the chat says today's free AI limit is used up. Requests are paced to the per-minute limit: each one books the next free slot, and if that is more than 25 seconds away it goes to the rules at once instead of waiting for a timeout.

Code applies the user's price and time limits to the model's searches. When a search comes back empty, code also tells the model the reason: the limit, the user's diet or allergies, or that nobody there sells it. If the reply still gives a wrong reason, or calls an order further along than it is, code adds a correction. If every search was empty, it offers the nearest safe dish itself.

If the model fails after changing the cart, Genie keeps the edit, says the reply was cut off, shows a new preview, and doesn't repeat anything. If the model edits the cart but forgets the preview, the orchestrator adds it.

Allergies mentioned in a chat last for the whole chat. Price and time limits last until they are replaced, lifted, or the order is placed.

## Data

```mermaid
erDiagram
  users ||--|| profiles : has
  users ||--o| carts : has
  carts ||--o{ cart_items : holds
  users ||--o{ confirmations : gets
  confirmations ||--o| orders : "used by at most one"
  orders ||--|{ order_items : snapshots
  orders ||--|{ order_events : logs
  restaurants ||--|{ dishes : serves
  dishes ||--o{ cart_items : in
  users ||--o{ conversations : has
  conversations ||--|{ messages : contains
  users ||--o{ mcp_tokens : issues
  users ||--o{ group_links : shares
  users ||--o{ password_resets : "asks for"
```

Everything personal hangs off `users` and is removed with it. Nothing links from a user to restaurants or dishes, so deleting an account can't touch the dataset.

The dataset loads unchanged, with its own ids. Descriptions are stored exactly as given and cleaned only on the way out, so the injections stay available for testing. Order items copy the name and price, so history survives menu changes.

## The simulator

Each order stores when its next step is due. A one-second loop moves due orders on, and so does reading an order. Status is therefore a function of the clock: it survives restarts and catches up after a host sleeps. `SKIP LOCKED` lets several instances share the work. Live tracking is server-sent events that poll the database, so any instance can serve any order.

## Running it

The API and the website share one container, and if either stops, both do, so the host restarts them together. The website opens its public port only once the API is healthy, so the first visitor after a sleep never meets a half-started app. Startup applies missing migrations under a lock, loads the dataset if the tables are empty, and retries for a minute if the database isn't there yet. A lost connection is dropped from the pool and replaced. Nothing important lives in memory: tokens, carts, confirmations and orders are in Postgres, so a restart loses none of them. The exceptions are rate-limit counters and the note that the model's quota is used up.

Password reset email goes out through Brevo's web API, because Render's free plan blocks the ports ordinary mail uses. It is sent after the reply, so neither the answer nor its timing says whether an account exists.

`/api/health` runs a query, so it fails when the database does. Logs are JSON lines with a request id, the route, the status and, for MCP, the tool name.

## The website

The dataset's 3,000 dishes are 46 dish types in several sizes, so the site needs 46 pictures. `art/photos.json` maps each type to one real, openly licensed photograph, or says why it has none. `art/build_photos.py` retouches them into one set: the same dark table, warm light, colour and plate size, with small photos enlarged. The food itself isn't changed. The result is `web/lib/food-registry.json`, the one place the site looks up a picture, its licence and what was edited. Two dishes have no photo we trust, so `DishPhoto` sets the name in type: a wrong picture is worse than none.

Every image address carries a fingerprint of the file (`?v=`), so a changed picture is a new address. An earlier version reused addresses with a week of caching, and browsers kept showing pictures that had been deleted.

Menus in the dataset repeat themselves: every one of the 120 has several rows with the same name, 1,621 rows in all, such as three "Prawn Curry (Special)" on one menu. `web/lib/menu.ts` arranges a menu for the screen. The part of the name before a label (Regular, Large, Special, Combo) is the dish, and each row is an option under its label, told apart by price, spice, time and rating. It only arranges: the API, the MCP tools and the database still hold all 3,000 rows, each option carries its own dish id to the cart, and nothing is said about what a label includes, because the dataset doesn't say. Two pairs of rows are identical in every field, so each pair is one option; if the cart already holds either id, that one is used. A test runs this over every menu and checks that no id is lost and no two options read the same.

Order tracking shows the order's state, which the server owns and pushes over server-sent events. The map is an illustration and says so: the bike stops at the point that matches the state, because there is no courier position to show.

The homepage carousel is 2.5D, not a 3D model of food. Each dish is a photograph with a depth map (MiDaS) and a cut-out mask (ISNet), both made offline. A shader pushes the pixels out by depth, relights them from the pointer's position and darkens the background, so the dish turns and shifts as you move. The ingredients in front of it, and the counter further down, are real 3D: CC0 photogrammetry scans from Poly Haven, compressed to about 1.2 MB in all.

One number, `progress`, drives the carousel. Scrolling, dragging, arrows, keys and the dish names all move the page's scroll position, and the scroll position sets the number, so the controls can't disagree. WebGL scenes load after the text, stop drawing when off screen and lower their resolution if frames drop. Without WebGL the carousel crossfades photographs. With reduced motion, nothing moves unless you move it.

`GET /api/showcase` is the only route the homepage needs before login. It returns well-rated open kitchens and never includes restaurant-written descriptions, which are untrusted.
