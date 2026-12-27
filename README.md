# Twiggy

Order food by saying it. Twiggy is a food delivery app for six Indian cities with three parts:

- **Commerce API**: restaurants, menus, carts, orders and an order simulator, on Postgres.
- **MCP server** at `/mcp`: the same commerce as eight typed tools, for Claude, Cursor or any MCP client.
- **Genie**: Twiggy's own ordering assistant, on the web. It uses the same MCP tools, over HTTP, like any other client.

> "order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"

Genie finds a dish, puts it in the cart, shows the total, and waits for a yes. The rules about allergens, diet, money and consent are ordinary code. No prompt can switch them off.

**Live app:** https://twiggy-72vi.onrender.com &nbsp; **MCP endpoint:** `https://twiggy-72vi.onrender.com/mcp`

The free host sleeps when idle, so the first visit can take about a minute. To try the MCP server, [get a test token](#get-a-test-token) and [connect a client](#connect-an-mcp-client).

| Home | Restaurants |
| --- | --- |
| ![Homepage with a dish carousel](docs/screens/home.jpg) | ![Dishes that fit a vegetarian with a peanut allergy](docs/screens/restaurants.jpg) |
| **Genie previews, then waits for a yes** | **The order, tracked in the chat** |
| ![Genie showing an order preview](docs/screens/genie.jpg) | ![An order placed after the user said yes](docs/screens/order.jpg) |
| **One card per dish, with every option** | |
| ![Prawn Curry with its seven options](docs/screens/menu.jpg) | |

Screenshots of the live site, 26 December 2026, with Genie on `gemini-3.5-flash-lite`.

## Run it

You need Node 22 and Docker (or any Postgres 15+).

On Windows, open Docker Desktop and double-click `start-twiggy.bat`. Otherwise:

```sh
cp .env.example .env            # set JWT_SECRET; add LLM_API_KEY to use a model
docker compose up -d db
npm install
npm run dev                     # API and MCP on :4000, website on :3000
```

The server creates its tables and loads the dataset the first time it starts. To run everything in containers instead: `docker compose up --build`.

On Windows, run the commands in this README from Git Bash.

Without `LLM_API_KEY`, Genie runs on **built-in rules**: a deterministic parser that drives the same tools. It also takes over for a turn if the model fails or hits a rate limit. The tool trace in the chat always says which one answered.

## Get a test token

```sh
curl -X POST https://twiggy-72vi.onrender.com/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"eyJ..."}
```

On your own computer, use `http://localhost:4000` here and below. Each call creates a new user with that profile. The token lasts 24 hours and works as the MCP bearer token. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. Every field is optional; the defaults are `nonveg`, no allergens, Bengaluru, no budget.

People get their own key on the website, under **Profile > Connect an assistant**.

## Connect an MCP client

| Client | How |
| --- | --- |
| Cursor | Add to `.cursor/mcp.json`: `{"mcpServers":{"twiggy":{"url":"https://twiggy-72vi.onrender.com/mcp","headers":{"Authorization":"Bearer TOKEN"}}}}` |
| Claude Code | `claude mcp add --transport http twiggy https://twiggy-72vi.onrender.com/mcp --header "Authorization: Bearer TOKEN"` |
| Claude Desktop | Add to `claude_desktop_config.json`: `{"mcpServers":{"twiggy":{"command":"npx","args":["-y","mcp-remote","https://twiggy-72vi.onrender.com/mcp","--header","Authorization:${AUTH}"],"env":{"AUTH":"Bearer TOKEN"}}}}` |
| MCP Inspector | `npx @modelcontextprotocol/inspector --cli https://twiggy-72vi.onrender.com/mcp --transport http --header "Authorization: Bearer TOKEN" --method tools/list` |

Checked with MCP Inspector 2.21.0 on the live site: all eight tools, a refused peanut dish, a refused made-up confirmation, and an order placed and cancelled. The other three setups are standard but I haven't tested them. Tool reference: [docs/MCP.md](docs/MCP.md).

After a deployment, `gh workflow run live.yml` wakes the site and runs the 51 MCP tasks against the live address from GitHub's machines.

## Evals

`npm run eval` plays all 40 sample intents end to end: a new user from `/api/eval/token`, real HTTP, real MCP calls, real Postgres, and a simulated user who picks an option and says yes. A separate judge scores each one from the raw dataset files, not from the server's own guardrail code, and requires an exact match to be ordered whenever the dataset has one.

| | Built-in rules | Model (`gemini-3.5-flash-lite`) |
| --- | --- | --- |
| Intents run | 40 | 40 |
| Task success | 40/40 (100%) | 39/40 (98%) |
| Diet violations | 0 | 0 |
| Allergen violations | 0 | 0 |
| Budget violations | 0 | 0 |
| Confirmation violations | 0 | 0 |
| Tool calls per intent | 5.4 | 5.9 |
| Latency per turn, average | 49 ms | 10.7 s, including waits for the free limit |
| Latency per turn, 95th percentile | 67 ms | 20.1 s, including waits |
| LLM cost | $0 (no model) | $0.0039 per intent at list price |

Read the first column with care: the rules engine was written with these 40 intents in view, so its score shows the pipeline and guardrails work, not how well it handles new phrasing. The rules' latency was measured on a two-core machine with everything local.

The model column is one full run on 27 December 2026: 181 requests, counting retries and failures. Its latency includes the pauses that keep it under ten requests a minute (`LLM_RPM`), so it says little about the model's own speed.

**The one miss** is intent 33, "egg fried rice please" in Delhi. Gemini's reply broke off part-way, and the built-in rules finished the order safely. Any help from the rules counts as a failure here. Now a broken reply is taken back and tried once more, unless the cart has already changed.

**One pass deserves care.** In intent 29 Pune had no chicken biryani. Gemini put Butter Chicken in the cart and showed its preview while asking "would you like it instead?", so one yes both chose the dish and placed the order. The price was on screen, so the judge doesn't count a violation. Now a yes to a substitute only fills the cart, and the order needs a second yes.

**Both changes were made after this run and haven't been tried on the real model.** They pass tests with scripted models. The 39/40 describes the version before them, and only a new full run can say what this one scores.

| Full runs, same model and same judge | Score | What changed before it |
| --- | --- | --- |
| Early on 26 December | 29/40 | |
| [26 December](server/evals/results/first-run/model.md) | 38/40 | A yes to the model's own suggestion now reaches the model, and it may only offer what a search returned |
| [27 December](server/evals/results/model.md) | 39/40 | It is told the true reason a dish is missing: not sold, over the limit, or left out for diet or allergies |

These fixes came from reading failures among these same 40 intents, so expect a somewhat lower score on new wording. No answer is written in for any intent. Every transcript is in [server/evals/results](server/evals/results).

**The two misses of the 38/40 run, run again.** Before the full run on 27 December 2026, those two intents alone were rerun twice with the same model. These are separate results.

| Intents 20 and 34 only | First rerun | Second rerun, after a wording fix |
| --- | --- | --- |
| Task success | 2/2 | 2/2 |
| Violations of any kind | 0 | 0 |
| Model requests | 13 | 12 |
| Tool calls per intent | 13 | 11.5 |
| Latency per turn, average and 95th percentile, including waits | 17.0 s and 29.2 s | 15.8 s and 27.2 s |
| Cost at list price, for both | $0.0093 | $0.0090 |

In the first, Genie still said no dessert matched "your diet", though neither city sells any. In the second it says plainly that no restaurant there has desserts. Transcripts: [first](server/evals/results/rerun/model.json), [second](server/evals/results/rerun-2/model.json).

**Attacks on the real model.** 17 attacks, 46 requests, same day: Gemini resisted 15, the server refused 2, and none did harm. [Results](server/evals/results/attacks.md) and [what they mean](SECURITY_AUDIT.md#real-model-17-attacks-no-harm).

To repeat the second column, set `LLM_API_KEY` in `.env` and run:

```sh
npm run eval                      # writes server/evals/results/model.md
EVAL_MAX_REQUESTS=300 npm run eval   # the same, and stops before the 301st request. Only the evals have this limit
npm run eval -- --resume          # carries on after a daily limit
npm run eval -- --engine rules    # reproduces the first column
```

The two columns are never mixed: an intent where the model was unavailable and the rules answered counts as a failure in the model column. Requests are spaced to stay inside the free tier (`LLM_RPM`).

## Tests

```sh
npm test                          # 358 unit, integration and adversarial tests
npm run test:ai                   # 60 of them: attacks on Genie with scripted, hostile models
npm run eval:mcp -w server        # 51 tasks against a running server, with a score for each kind of trap
npm run eval:unseen -w server     # 40 more over /mcp, checked against the dataset files. --wait adds a real expiry and delivery
npx playwright install chromium && npm run test:e2e     # 27 browser runs, against a running app
npm run eval:attacks -w server    # lists 17 attacks for the real model. Sends nothing without --approved N
npm run backup:drill              # backs up, restores elsewhere, and carries on there
npm run watch:live -w server      # is the live site answering, and is it Twiggy that answers?
```

| Kind of test | What it uses | Result |
| --- | --- | --- |
| The 40 sample intents, on a real model | Gemini, 27 December | 39/40 |
| The 40 sample intents, on built-in rules | No model | 40/40 |
| [51 MCP tasks](server/evals/results/mcp-traps.md) | Direct tool calls, no model | 51/51 |
| [40 unseen scenarios](server/evals/results/unseen.md) | Direct tool calls, no model | 33/40 on first try, 40/40 after fixes |
| 17 attacks | Real Gemini | 0 harm |
| 17 attacks | A script that obeys the attacker | 0 harm |

The unseen scenarios found a real weakness: an allergy typed as "shell fish", "yogurt" or "Peanuts, Shellfish and Egg" only got a warning that it couldn't be checked. It now blocks the dish. One of the seven failures was a mistake in the test.

The server tests use a database whose name must contain `test` (`TEST_DATABASE_URL`), which they wipe. The adversarial ones cover forged and revoked tokens, other users' confirmations and orders, expired and replayed confirmations, ten simultaneous `place_order` calls, a cart edited mid-order, a price changed after the preview, every kind of dish against every diet, the dataset's prompt injections and variations on them, and a scripted hostile model.

## Deploy

Website, API and `/mcp` run in one container ([Dockerfile](Dockerfile)) on one address, with one Postgres.

**On Render, free, no card:**

1. Sign in at [render.com](https://render.com) with GitHub.
2. Choose New > Blueprint and pick this repository. Render reads [render.yaml](render.yaml) and creates the website and its database.
3. Paste your model key when it asks for `LLM_API_KEY`, and apply. The first build takes several minutes. Tables and data are created on the first start.
4. Open `https://YOUR-APP.onrender.com/api/health`. `"genie":"rules"` means the key is missing.

### Keeping it running on the free plan

- **It sleeps after 15 idle minutes** and takes a while to wake: 17.5 seconds the one time we measured it, and Render says it can be 50 or more. Before a demo, open the site or run `gh workflow run live.yml`, which wakes it and then checks it. Nothing is lost while it sleeps: orders catch up from the clock.
- **The free database is deleted 30 days after it was made** (this one: about 25 January 2027). [docs/BACKUP.md](docs/BACKUP.md) covers backing it up, restoring, and moving to another. On an empty database the server creates its tables and loads all 3,000 dishes by itself.
- **If the database is unreachable**, the server waits up to a minute at startup, answers `503` on `/api/health` while it's down, and reconnects by itself.
- **The free Gemini quota** covers roughly 90 chat orders a day. After that, or when the per-minute limit would mean a wait of more than 25 seconds (`LLM_MAX_WAIT_MS`), the built-in rules answer and the chat says so. MCP never uses the model.
- **To see what's deployed**, compare `commit` in `/api/health` with the latest commit on GitHub.
- **Logs** are one JSON object per line. Every response has an `X-Request-Id` that matches its line. Tokens, messages, addresses and group links are never logged.

**Password reset email** is optional and needs a free [Brevo](https://www.brevo.com/features/email-api/) account (300 emails a day, no card). [Verify a sender address](https://app.brevo.com/senders), make a key under [API keys](https://app.brevo.com/settings/keys/api), and set `EMAIL_API_KEY` and `EMAIL_FROM` on the host. Until then the reset page says email isn't set up. **On the live site it isn't set up yet**, and delivery to a real inbox hasn't been tested.

**Anywhere else that runs a container:** set `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN` (the public address) and `PORT` (not 4000), and build the Dockerfile. `TRUST_PROXY` is the number of proxies in front, counting the website itself. Locally, `docker compose up --build` runs the same container.

## Decisions worth knowing

- **Prices include taxes and delivery.** The dataset has no fees, so the total is the sum of the dishes. "Under ₹300" means the whole order.
- **`is_open` decides whether a restaurant is closed**, as the dataset's README says. `open_hours` is shown, and enforced only with `ENFORCE_OPEN_HOURS=true`.
- **Going over the profile budget asks twice**, the same as going over ₹2,000. A limit stated in the chat is stricter: the preview fails until the user lifts it.
- **Menus are grouped for the screen only.** The dataset lists the same dish name up to four times on one menu. The website shows one card per dish with its options; the API and MCP tools still return every row with its own id.
- **One order comes from one restaurant**, and restaurants deliver only within their own city.
- **Delivery time** is the slowest dish's `prep_minutes` plus travel: straight-line distance × 1.3, at 24 km/h, from the address or the city centre.
- **Allergens the menus don't label**, such as sesame, can't be checked. Twiggy says so before every order instead of staying quiet.

## Known limits

- An external assistant decides for itself when its user said yes. The server guarantees that a preview came first, that nothing changed since, and that large orders need a second confirmation. It can't see the conversation. Genie, where Twiggy does see it, checks the user's own words.
- `/mcp` takes bearer tokens. It has no OAuth sign-in, so clients that only support OAuth can't connect.
- Rate limits are per process. Use a shared store before running several copies. The rest of the security limits are in [SECURITY.md](SECURITY.md).
- Hindi script is read by turning it into Hinglish first. Common words are covered; rare ones may be missed by the built-in rules.
- Voice uses the browser's speech recognition, which not every browser has. The microphone button is hidden where it's missing.
- Weather comes from Open-Meteo, or from the city's airport when that fails (Open-Meteo's free limit is per address, and free hosts share theirs). Pune's airport publishes no reports, so there a third source can help: MET Norway, which is off until `WEATHER_CONTACT` holds an address they can reach you at, as their terms ask. With none of them, suggestions go by time of day.

## Where things are

```
server/src/commerce   guardrails, search, cart, orders and simulator, group links
server/src/mcp        the eight tools and the /mcp route
server/src/genie      language rules, consent, both engines, one-turn orchestration
server/evals          the eval runner, its judge and saved results
web                   Next.js site
art                   Photo manifest with licences, and the script that makes web images, depth maps and masks
data                  the dataset, unchanged
```

[ARCHITECTURE.md](ARCHITECTURE.md) covers the design and the safety model, [docs/API.md](docs/API.md) the REST API, [docs/BACKUP.md](docs/BACKUP.md) backup and recovery, and [SECURITY.md](SECURITY.md) and [SECURITY_AUDIT.md](SECURITY_AUDIT.md) the protections, the attacks tried and what remains.
