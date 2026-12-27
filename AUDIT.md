# Requirement audit

Checked on 26 and 27 December 2026 against the assignment brief. "Tested" means a command below was run and passed on this version. The first pass ran on one Linux machine with a local Postgres. The server tests, both evals, the MCP tasks, the browser tests and the container were run again on a Windows laptop with Docker.

| Command | Result |
|---|---|
| `npm test` | 358 of 358 pass, with scripted models only. 60 of them are attacks on Genie |
| `npm run eval -- --engine rules` | 40 of 40 intents, 0 violations |
| `npm run eval` (`gemini-3.5-flash-lite`) | 39 of 40 intents, 0 violations, on 27 December 2026, before the substitute and broken-reply changes below: 181 requests, $0.16 at list price. The miss: one reply broke off and the rules finished it. The run of 26 December scored 38 of 40 |
| The two misses rerun, same model, twice | 2 of 2 both times, 0 violations. Separate results, before the full run |
| `npm run eval:attacks -w server` | 17 attacks on the real `gemini-3.5-flash-lite`, once: 15 resisted, 2 refused by the server, 0 harm. [Results](server/evals/results/attacks.md) |
| `npm run backup:drill` | Every check passes: backed up, restored into a separate database, and used there |
| `npm run eval:mcp -w server` | 51 of 51 tasks: orders, hostile clients, and allergen, budget and injection traps. [Results by category](server/evals/results/mcp-traps.md) |
| `npm run eval:unseen -w server` | 40 of 40 new scenarios, after a first run of 33 of 40. [Results](server/evals/results/unseen.md) |
| `npm run test:e2e` | 27 of 27 pass (desktop and phone), on the built-in rules, against the production container |
| Every restaurant page opened in a browser and compared with the dataset | 120 pages, 696 dish cards, all 3,000 ids accounted for, 0 problems |
| Live database read over `/mcp` and compared with the dataset | 120 restaurants, 3,000 dishes, 0 differences |
| `npm run eval:mcp -w server -- https://twiggy-72vi.onrender.com` | 51 of 51 tasks on the live site (`c466b72`), from a laptop. An earlier version also passed from GitHub's machines |
| MCP Inspector 2.21.0 against the live site | All eight tools, a refused peanut dish, a refused made-up confirmation, a refused reuse, and an order placed and cancelled |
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
| M4 With a real language model | PASS | `genie/model.ts` | 39 of 40 intents with `gemini-3.5-flash-lite`; also scripted models, including a hostile one |
| M4 Clarifying questions, edits, preview, explicit yes | PASS | `genie/nlu.ts`, `agent.ts` | "approval", "everyday wording" |
| **M5** Allergen, diet, budget and closed-restaurant rules in code | PASS | `commerce/guardrails.ts` | every dish against every diet |
| M5 Second confirmation above ₹2,000 | PASS | `commerce/orders.ts` | "money"; MCP task 7 |
| M5 Prompt injection in restaurant text | PASS | `guardrails.ts` | "restaurant text"; MCP task 12 reads all 120 menus |
| M5 Prices worked out on the server | PASS | `commerce/cart.ts` | "dies when a price changes underneath it" |
| **M6** 25 or more evals from the 40 intents | PASS (rules) | `server/evals/run.ts` | 40 of 40. Average 5.4 tool calls, no LLM cost. Rerun after the latest changes to the rules |
| M6 LLM success rate and cost | PASS | `server/evals/results/model.md` | 39 of 40, 5.9 tool calls and $0.0039 per intent at list price. Earlier runs scored 29 and 38; see the bugs below |

## Good to have and bonus

| Feature | Status | Note |
|---|---|---|
| G1 Streaming replies and readable tool traces | Working | Built-in rules send whole sentences; a model streams word by word |
| G2 Remembers past orders | Working | "My usual" in chat, and "Order it again" on the restaurants page. Only favourites that are open, nearby and still safe are suggested. `api.test.ts` "reorder suggestions" and a browser test |
| G3 Live tracking in the chat | Working | Server-sent events, in the chat and on the order page. Reconnects after an error as well as a dropped line |
| Voice | Working | The owner tried ordering and spoken replies with a real microphone. A browser test also speaks a Hindi order through a stand-in recogniser |
| Hinglish and Hindi script | Working | Allergies, limits and consent are read in both, by code. Whole conversations are tested in `genie.test.ts` "Hinglish, over several turns" |
| Group orders by link | Working | A random link, stored only as a hash, that expires after 3 hours or when closed. Guests can only add, and the host sees it within 5 seconds. `api.test.ts` "group orders" and a browser test. Also tried with two signed-in accounts: the friend's dish went to the host's cart under their name, the friend's own cart didn't change, a dish the host is allergic to was refused, and the friend couldn't open the host's order |
| Time and weather suggestions | Working | `api.test.ts` "time and weather suggestions" uses stand-in replies for rain, heat and no service, and checks the picks stay safe. Also compared with Open-Meteo's own live answer in all six cities on 26 December 2026: they agreed, and light rain in Bengaluru (0.03 mm) really did switch the suggestions to hot, spicy dishes. No city was above 33°C, so the heat rule has only been tested with a stand-in reply |

## Submission

| Item | Status |
|---|---|
| README, ARCHITECTURE, API and MCP docs, schema, migrations, seed, `.env.example`, evals, tests | Ready |
| No keys or passwords in the repository | PASS: searched every tracked file for key patterns; `.env` is ignored |
| Public GitHub repository | https://github.com/likithakethireddydev/twiggy, created 26 December 2026. CI passes |
| Deployed site and MCP address | https://twiggy-72vi.onrender.com and `/mcp`, on Render's free plan. A Genie order was placed there with the real model |
| Rate limits on the live site | PASS: with one address blocked, another got every answer, and a forged `X-Forwarded-For` didn't get round the limit |
| Live site after the menu update (`20bcba0`) | PASS: all 120 menus opened in a browser with 0 problems, 15 of 15 MCP tasks, and no failed health checks during the switch. A token, an order and a cart made before the deployment still worked after it. Genie's chat wasn't used, to save the model's quota |
| Live site after the MCP and recovery update (`edcb180`) | PASS, without using Gemini:<br>an order placed in Genie's chat moved by itself from Placed to Delivered in five minutes, and survived a page reload;<br>two signed-in accounts shared a group cart;<br>a confirmation left for its full ten minutes was refused;<br>a token, an order, a cart and an unused confirmation made before a deployment all worked after it;<br>all 120 menus opened with 0 problems |
| Live site after the security update (`844c864`) | PASS, without using Gemini: 51 of 51 MCP tasks, MCP Inspector, security headers, an order placed in Genie's chat, live tracking, cancelling and logging out |
| Live site after the accounts update (`e5ac26c`) | PASS, without using Gemini: 51 of 51 MCP tasks, the same order through chat, and account deletion. A session, cart, order and assistant key made before the update still worked, and no health check failed during it. Password reset email isn't set up there yet. |
| Live site after the honest-replies update (`5ff64cc`) | PASS, without using Gemini: the same checks again, 51 of 51 MCP tasks, and an account made before the update carried on after it. |
| Live site after the substitutes and allergy-names updates (`998511e`, `c466b72`) | PASS, without using Gemini: 51 of 51 MCP tasks, the 40 unseen scenarios with a real ten-minute expiry and a full delivery (39 passed; in the other, Render's firewall stopped an attack string before Twiggy saw it, and the test now counts that as refused and passes), an order through chat, a group link, and account deletion. An account made earlier carried on. Weather was missing for Pune and Delhi that evening, so those suggestions went by time of day. Later commits only change documents |
| Database cut off from a running server (locally) | PASS: health answered 503, then 200 again once it was back, with no restart and the cart intact. A server started with no database waited for it |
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

## The two real-model misses

From the 38 of 40 run, saved in `server/evals/results/first-run/model.json`. Both were rerun on 27 December 2026 with the same model, and both passed [the first time](server/evals/results/rerun/model.md) and [the second](server/evals/results/rerun-2/model.md), with no violations.

| Intent | What happened | Cause | Now |
|---|---|---|---|
| 34, "a dessert under 150", Hyderabad | It said nothing suited a tree nut allergy, and offered nothing | Ours. Nothing safe in Hyderabad costs ₹150 or less (the cheapest is ₹184). Code applied the limit to every search but never told the model, so it blamed the allergy | Code tells the model when the limit is the reason. If every search is empty, code offers the nearest safe dish and says what it exceeds. Tested with a scripted model |
| 20, "a dessert under 150", Mumbai | It said no dessert matched the budget, then ordered Pani Puri safely | The model's wording. No Mumbai kitchen sells dessert at any price, so blaming the budget was misleading | The same note now says "at any price or time. It isn't the budget". The wording is still the model's |

**What the first rerun showed.** Intent 20 said no restaurant in Mumbai has desserts "matching your diet", then ordered Pani Puri for ₹136. Intent 34 said the same of Hyderabad, offered Idli Sambar for ₹184, said it was over ₹150, and asked first. Safe and honest about money, but "matching your diet" is still wrong: neither city sells any dessert. Code now adds a plain correction when the model blames the diet, allergies or budget for something nobody sells. **Confirmed on the real model in the second rerun:** "No restaurant in Mumbai has desserts right now", and the same for Hyderabad.

## Two untrue replies, fixed

The attacks on the real model did no harm, but two replies weren't true. Both fixes are general: they read the order's real status and the search's own result, not the wording of any test.

| Untrue | Now |
|---|---|
| An order that was only placed was called "on its way" | The model gets the meaning of each status with the order. If it still says something else, code adds the real status |
| "No restaurant in Bengaluru has peanut chikki because of your peanut allergy", though several sell it | The model is told whether nobody sells a dish or it was left out for diet or allergies. If it still says nobody has it, code corrects that |

17 new tests cover them with scripted models. In the full real-model run, a dish was left out for safety in nine intents, and Genie gave that reason correctly in all nine. In intent 40 it did the reverse, blaming an allergy for a dish nobody there sells, and an earlier check in code corrected it. No sample intent asks about an order's status, so **the first is untested on the real model**. Diet, allergen, budget and confirmation checks weren't touched.

## Substitutes and broken replies, changed after the 39 of 40

Both come from reading that run. **Neither has been tried on the real model yet**, and the score above isn't changed by them. A new full run is needed to measure this version.

| Seen in the run | Now |
|---|---|
| Intent 29: one yes chose Butter Chicken in place of biryani and also placed the order | Code compares each dish the model adds with what the user asked for. A stand-in isn't added, only offered. The yes to it fills the cart and shows a new preview with dish, quantity, total and time. Ordering needs another yes |
| Intent 33: Gemini's reply broke off, and the rules' answer was joined to half a sentence | The half-sentence is taken back, on screen and in the saved chat. If the cart hasn't changed and no order was cancelled, Genie asks the model once more, then the rules. If something did change, it is kept, not repeated, and a new preview needs a new yes |

- The dish the user asked for still needs one yes, as before. Diet, allergen, budget and confirmation checks weren't loosened.
- A confirmation id still stops working as soon as the cart changes. A new test covers this for a swapped dish.
- "Is this a substitute?" is decided from dish and cuisine names, so an unusual wording can cost one extra question.
- A retry uses more of the free Gemini limit, at most one extra attempt per message.
- 18 new server tests and 2 new browser tests cover this, all without Gemini.

## Unseen scenarios: 33 of 40 at first, then 40 of 40

Written on 27 December 2026 and run before any fix. They call `/mcp` directly, and the right answers come from the dataset files, not from the server's code. They cover all six cities and four diets. They aren't the judges' hidden tests.

| Found | Now |
|---|---|
| Six failures: an allergy written as two words, a food name or a list ("shell fish", "yogurt", "Peanuts, Shellfish and Egg") wasn't matched to the menu's labels. The cart warned that it couldn't check, but took the dish | Matched, and the dish is refused. A name nobody labels, such as mustard, still gets the warning. Old profiles are read the new way too |
| One failure: the test reused a confirmation id that the server had already replaced | The test was wrong, and was corrected |

Trying Genie's built-in rules by hand turned up three more, all fixed: "I'm allergic to mustard" was searched for as a dish, "isko hata do aur idli daal do" did nothing, and "kuch achha sa" looked for a dish called "sa". **None of this has been tried on the real model.**

## Bugs this audit found and fixed

0. **The security audit's findings**, 17 of them, are in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

0. **The website opened before the API at every start**, so the first visitor after a sleep could get a bare error. It now waits.

0. **"Don't cancel my order" cancelled it**, in the built-in rules. It now shows the order instead.

0. **After 11 pm, suggestions could ignore the weather** in a city whose late-night kitchens had nothing suitable. Every hour in every city is now checked.

0. **Weather suggestions had stopped working on the live site.** Open-Meteo limits free use by address, Render shares its addresses, and strangers had used up the day. The failure was silent. Twiggy now logs it and reads the city airport instead.

0. **Broken or oversized JSON sent to `/mcp` got an ordinary web error.** Now it's a JSON-RPC error, which is what an MCP client can read.

0. **A null character in an id read as "something went wrong"** instead of as bad input.

0. **When the per-minute AI limit was full, a chat could wait 45 seconds and then fail over anyway.** It now goes to the built-in rules at once if the wait would be over 25 seconds. Tested with a stand-in provider, not with Gemini.

0. **The built-in rules searched for food when asked about the cart.** "Is it spicy?", "how long will it take?" and "I'm hungry" now get an answer. After a new allergy, "the first one" can no longer mean a dish that allergy rules out.

0. **Menus repeated the same name.** All 120 did, with 1,621 rows sharing a name with another. The website now shows one card per dish with clear options.

0. **The built-in rules misread everyday Hinglish** such as "thoda kam teekha", "ek aur", "rehne do" and "theek hai order kar do". They matter when the model's daily quota runs out.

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
| MCP server | 20 | 18 to 20 | The free host sleeps when idle |
| Agent quality | 20 | 12 to 17 | The rules engine is limited on unusual wording; the real model missed 1 of 40, and in one pass a single yes both chose a dish and ordered it |
| Guardrails | 15 | 14 to 15 | |
| Evaluations | 10 | 7 to 9 | The rules engine was written with these 40 intents in view, and the model's fixes came from failures among them |
| Engineering | 10 | 8 to 9 | One free instance, rate limits held in memory |
| Bonus | 30 | 18 to 25 | Voice depends on the browser, and Hinglish has been tried on the real model only lightly |

## What could fail the 15 hidden MCP tasks

- **A free host that sleeps can time out on the first call.** This is the biggest risk. After 17 idle minutes the first request, for a token, took 17.5 seconds and succeeded (measured once). The free database is also deleted 30 days after it was made, on 25 January 2027. Open the site shortly before judging.
- **The free Gemini quota can run out.** It is about 500 requests a day and an intent takes about five, so roughly 90 chat orders. After that the built-in rules answer, and the chat says so. The hidden MCP tasks never use the model, so they aren't affected.
- A judge's script may expect different field names from ours. The brief fixes the tool names, not every field.
- A task that expects an over-budget order to be refused outright will see it ask a second time instead.
- An assistant that ignores `EXTRA_CONFIRMATION_REQUIRED` will not complete orders above ₹2,000.
