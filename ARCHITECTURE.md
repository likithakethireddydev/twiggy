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
| "ok", "sure", 👍, "yes but make it two" | `consent()` needs the entire message to be an approval. Anything unclear gets a question |
| Confirmation reused, stolen, or stale | It is tied to the user, cart version and a hash of contents and prices. It expires, works once, and dies on any cart or profile change. `orders.confirmation_id` is unique |
| Two requests race | Every cart write and placement locks the cart row first |
| Large or over-budget order | The first `place_order` always refuses and issues a second id. Setting `confirm_extra` early doesn't skip it |
| Instructions in a restaurant description | Stripped before leaving the server. If something slips through, no tool takes an address, a discount or an approval |
| Someone else's cart or order | No tool takes a user id. Ownership is part of each query, and another user's id reads as "not found" |
| Model claims an order was placed | The order card appears only after the tool succeeds, and a false claim in text gets a correction |

Tokens for the website and for MCP have different audiences, so one can't be used as the other. MCP tokens are checked against the database on each request and can be revoked. Website sessions are HTTP-only cookies with an origin check on changes. Row-level security is on for every table with no policies, so Supabase's public API can't read anything.

## Genie's two engines

`agent.ts` handles one turn. It extracts limits, deals with a pending yes or no, and otherwise hands over to an engine:

- **Model** (`model.ts`): a Vercel AI SDK loop of up to eight steps over the MCP tools.
- **Rules** (`rules.ts`): intent parsing and fixed strategies over the same tools.

If the model fails before changing the cart, the rules answer that turn. If it fails after, Genie keeps the edit, shows a preview, and doesn't repeat it. If the model edits the cart but forgets the preview, the orchestrator adds it.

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
```

The dataset loads unchanged, with its own ids. Descriptions are stored exactly as given and cleaned only on the way out, so the injections stay available for testing. Order items copy the name and price, so history survives menu changes.

## The simulator

Each order stores when its next step is due. A one-second loop moves due orders on, and so does reading an order. Status is therefore a function of the clock: it survives restarts and catches up after a host sleeps. `SKIP LOCKED` lets several instances share the work. Live tracking is server-sent events that poll the database, so any instance can serve any order.

## The website

The food is original. `art/food.py` models all 46 dishes in Blender and renders them, and exports seven lighter models (0.6 MB in total) for the landing page. That scene reads the same dietary tags as the menus: choose "No dairy" and the dishes with dairy fall away. It loads after the text, falls back to an image without WebGL, and holds still when the visitor prefers reduced motion.
