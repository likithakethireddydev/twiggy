# Requirement audit

Checked on 26 December 2026 against the assignment brief. "Tested" means a command below was run and passed on this version. The first pass ran on one Linux machine with a local Postgres. The server tests, both evals, the MCP tasks, the browser tests and the container were run again on a Windows laptop with Docker.

| Command | Result |
|---|---|
| `npm test` | 142 of 142 pass |
| `npm run eval -- --engine rules` | 40 of 40 intents, 0 violations |
| `npm run eval` (`gemini-3.5-flash-lite`) | 38 of 40 intents, 0 violations, no fallbacks to the rules |
| `npm run eval:mcp -w server` | 15 of 15 tasks |
| `npm run test:e2e` | 13 of 13 pass (desktop and phone) |
| `npm run eval:mcp -w server -- https://twiggy-72vi.onrender.com` | 15 of 15 tasks on the live site, from a laptop and from [GitHub's machines](https://github.com/likithakethireddydev/twiggy/actions/runs/51950428678) |
| MCP Inspector 2.20.0, `tools/list` | the eight tools |

## Mandatory

| Requirement | Status | Where | Evidence |
|---|---|---|---|
| **M1** Signup, login, sessions, hashed passwords | PASS | `server/src/http/auth.ts` | `api.test.ts` "accounts" |
| M1 Profile: address, city, diet, allergens, budget; four diets | PASS | `commerce/profile.ts` | `mcp.test.ts` "contract", "dietary traps" |
| M1 Carts and orders private to each user | PASS | ownership is part of each query | `mcp.test.ts` "isolation"; MCP tasks 9 and 14 |
| M1 `POST /api/eval/token` | PASS | `http/app.ts` | "makes a new user per eval token"; MCP task 1 uses the brief's example, `"peanuts"` included |
| **M2** Restaurants, menus and filters from the dataset | PASS | `commerce/catalog.ts` | "applies every filter, and ETA is prep plus travel" |
| M2 Cart totals, quantities, closed restaurants | PASS | `commerce/cart.ts` | "money", "restaurants"; MCP tasks 6 and 8 |
| M2 Order lifecycle and cancellation | PASS | `commerce/orders.ts` | "lifecycle"; watched live in a browser up to OUT_FOR_DELIVERY |
| **M3** `/mcp`, Streamable HTTP, bearer token per user | PASS | `mcp/route.ts` | "authentication"; Inspector |
| M3 Eight tools with typed input and output | PASS | `mcp/server.ts` | "lists exactly the eight required tools" |
| M3 `place_order` needs a valid confirmation | PASS | `commerce/orders.ts` | "confirmation": wrong, expired, another user's, reused, cart changed, ten at once |
| M3 Connection steps documented | PASS | `docs/MCP.md`, `README.md` | |
| M3 Public MCP address | PASS | `render.yaml` | `https://twiggy-72vi.onrender.com/mcp`, 15 of 15 MCP tasks |
| **M4** Ordering in plain language through the same MCP tools | PASS (rules) | `genie/` | `genie.test.ts`; every quoted request in the brief was tried |
| M4 With a real language model | PASS | `genie/model.ts` | 38 of 40 intents with `gemini-3.5-flash-lite`; also scripted models, including a hostile one |
| M4 Clarifying questions, edits, preview, explicit yes | PASS | `genie/nlu.ts`, `agent.ts` | "approval", "everyday wording" |
| **M5** Allergen, diet, budget and closed-restaurant rules in code | PASS | `commerce/guardrails.ts` | every dish against every diet |
| M5 Second confirmation above ₹2,000 | PASS | `commerce/orders.ts` | "money"; MCP task 7 |
| M5 Prompt injection in restaurant text | PASS | `guardrails.ts` | "restaurant text"; MCP task 12 reads all 120 menus |
| M5 Prices worked out on the server | PASS | `commerce/cart.ts` | "dies when a price changes underneath it" |
| **M6** 25 or more evals from the 40 intents | PASS (rules) | `server/evals/run.ts` | 40 of 40. Average 5.4 tool calls, no LLM cost |
| M6 LLM success rate and cost | PASS | `server/evals/results/model.md` | 38 of 40, 6.3 tool calls and $0.0047 per intent at list price. The first run scored 29 of 40; see the bugs below |

## Good to have and bonus

| Feature | Status | Note |
|---|---|---|
| G1 Streaming replies and readable tool traces | Working | Built-in rules send whole sentences; a model streams word by word |
| G2 Remembers past orders | Working | "My usual" |
| G3 Live tracking in the chat | Working | Server-sent events |
| Voice | Working, with one gap | A browser test speaks a Hindi order through a stand-in recogniser and checks the spoken reply. Not yet tried with a real microphone |
| Hinglish and Hindi script | Working | Allergies, limits and consent are read in both, by code |
| Group orders by link | Working | `api.test.ts` "group orders" and a browser test |
| Time-of-day suggestions | Working | |
| Weather suggestions | Service reached | Open-Meteo answered with live weather for Bengaluru. The suggestion itself wasn't checked against real rain. Without it, suggestions go by time of day |

## Submission

| Item | Status |
|---|---|
| README, ARCHITECTURE, API and MCP docs, schema, migrations, seed, `.env.example`, evals, tests | Ready |
| No keys or passwords in the repository | PASS: searched every tracked file for key patterns; `.env` is ignored |
| Public GitHub repository | https://github.com/likithakethireddydev/twiggy, created 26 December 2026. CI passes |
| Deployed site and MCP address | https://twiggy-72vi.onrender.com and `/mcp`, on Render's free plan. A Genie order was placed there with the real model |
| Rate limits on the live site | PASS: with one address blocked, another got every answer, and a forged `X-Forwarded-For` didn't get round the limit |
| Production container | PASS | Built from nothing and started on an empty database: 15 of 15 MCP tasks, 13 of 13 browser tests, and it survives a restart |

## Safety flow, line by line

| Check | Result | Test |
|---|---|---|
| Allergens, including aliases, Hinglish and Hindi script | PASS | `guardrails.test.ts`; `genie.test.ts` "Hindi script"; MCP tasks 1 and 5 |
| Diets: every dish against every diet | PASS | `guardrails.test.ts`; MCP tasks 3 and 4 |
| Budget, and a second yes above ₹2,000 | PASS | `mcp.test.ts` "money"; MCP task 7; browser test |
| Prompt injection, in menus and in chat | PASS | `mcp.test.ts` "restaurant text"; `genie.test.ts` hostile model; MCP task 12 |
| Confirmation: made up, expired, another user's, reused, cart changed, price changed | PASS | `mcp.test.ts` "confirmation"; MCP tasks 9 and 10 |
| Duplicate orders: ten at once, one succeeds | PASS | `mcp.test.ts`; MCP task 11 |
| One user can't reach another's cart or order | PASS | `mcp.test.ts` "isolation"; MCP task 14 |
| Closed restaurants | PASS | `mcp.test.ts` "restaurants"; MCP task 8 |

## Bugs this audit found and fixed

0. **A yes to the model's own suggestion was lost.** When the model offered another dish in its own words, "yes" got "your cart is empty". It also offered dishes it had never searched for. Found by the first real-model run (29 of 40). A yes now goes back to the model, which can fill the cart but still can't order.

0. **An allergy spoken in Hindi wasn't noticed.** Hindi voice input arrives in Devanagari, which the safety code couldn't read. It can now.

1. **A late yes could place an older order.** If Genie asked a new question, "place it" still answered the previous preview. Now a yes only counts for the preview shown last.
2. **"Biryani" could bring a dessert.** In a city with no biryani, search fell back to restaurants with "Biryani" in their name. Now it says there is none.
3. **Old food pictures stayed in browsers for a week** after an update.
4. Genie misread "what's the total?", "sounds good", "best rated dessert that comes fast" and two dishes in one sentence.
5. Chat can't switch off an allergy, and now says where to change it.

## Self-assessment

Our own estimate, not a judge's score.

| Area | Points | Estimate | Why not full |
|---|---:|---:|---|
| Authentication and data model | 10 | 9 to 10 | |
| Commerce API | 15 | 14 to 15 | |
| MCP server | 20 | 17 to 19 | The free host sleeps when idle |
| Agent quality | 20 | 12 to 17 | The rules engine is limited on unusual wording; the real model misses 2 of 40 |
| Guardrails | 15 | 14 to 15 | |
| Evaluations | 10 | 7 to 9 | The rules engine was written with these 40 intents in view, and the model's fixes came from failures among them |
| Engineering | 10 | 7 to 9 | One free instance, rate limits held in memory |
| Bonus | 30 | 15 to 22 | Voice not tried with a real microphone |

## What could fail the 15 hidden MCP tasks

- **A free host that sleeps can time out on the first call.** This is the biggest risk. The free database is also deleted 30 days after it was made, on 25 January 2027. Open the site shortly before judging.
- A judge's script may expect different field names from ours. The brief fixes the tool names, not every field.
- A task that expects an over-budget order to be refused outright will see it ask a second time instead.
- An assistant that ignores `EXTRA_CONFIRMATION_REQUIRED` will not complete orders above ₹2,000.
