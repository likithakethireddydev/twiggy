# Security audit

26 and 27 December 2026, starting from commit `8b1c08e`. The person who fixed the code also tested it, with help from an AI assistant. It isn't an independent audit or a certification, and clean scans don't mean the software is secure. The protections themselves are described in [SECURITY.md](SECURITY.md).

**How it was tested.** Attacks ran against a local copy with its own database, with limits switched on. The live site only got safe checks. No denial-of-service testing was done and no outside system was tested. 17 attacks were also sent to the real Gemini model, with the owner's approval.

## Result

| Severity | Found | Fixed | Remaining |
|---|---:|---:|---:|
| Critical | 0 | 0 | 0 |
| High | 2 | 2 | 0 |
| Medium | 7 | 7 | 0 |
| Low | 8 | 8 | 0 |
| Informational and accepted risks | 10 | | 10, listed below |

## What was found

"Shown" means the attack worked on the old version. "Read" means it was found by reading the code.

| # | Severity | Problem | Where | Evidence | Fix | Retest |
|---|---|---|---|---|---|---|
| S-01 | High | Request limits could be avoided by changing an unrelated part of the request, which could have used up the shared AI quota | `http/rate-limit.ts`, `app.ts`, `mcp/route.ts` | Shown: 60 of 60 chat requests passed a limit of 40 | Limits count the verified person or the address, never raw headers | 40 passed, 20 refused |
| S-13 | High | A link could make Genie act for a signed-in visitor, cancelling an order included, without a click | `web/app/genie/page.tsx` | Shown in Chrome | A link only fills the box. The visitor presses Send | Browser test: nothing is sent |
| S-02 | Medium | 100 MCP calls in one batch counted as one | `mcp/route.ts` | Shown | Every call counts | The seventh batch of 100 gets `429` |
| S-03 | Medium | A copied session cookie still worked after logging out | `http/auth.ts` | Shown | Logging out ends the session on the server | `401` |
| S-04 | Medium | A guest using certain names could break the host's cart for assistants | `commerce/cart.ts` | Shown | Names are kept apart from JavaScript's built-in ones | Four such names work normally |
| S-07 | Medium | No limit on password guesses for one account from many addresses | `http/app.ts` | Read | 10 per account and address, 100 per account, in 15 minutes | The 11th gets `429`; the owner elsewhere can still log in |
| S-14 | Medium | After login, some crafted links led to another site | `web/lib/utils.ts` | Shown in Chrome | The address is worked out the way a browser does, and must be ours | Six variants stay on the site |
| S-06 | Medium | One person could hold any number of live trackers open | `http/app.ts` | Shown: 150 of 150 | At most 12 each | 12 of 150 |
| S-15 | Medium | "Don't cancel my order" cancelled it in the built-in rules, and didn't stop a model that wanted to cancel | `genie/nlu.ts`, `model.ts` | Shown | One check for both, in English and Hinglish | 11 cases |
| S-05 | Low | Decimal or huge numbers in a search caused a server error | `commerce/catalog.ts`, `errors.ts` | Shown | Handled as numbers, or refused as bad input | No server error |
| S-08 | Low | Weak passwords accepted, and hashing below OWASP's current advice | `http/password.ts`, `auth.ts` | Shown | Common ones refused; three times the work; old hashes upgraded at login | 8 refused, 4 good ones accepted |
| S-09 | Low | A token could be given a name that hid it from its owner's list | `http/app.ts` | Shown | Name reserved, and at most 20 tokens | `400` |
| S-10 | Low | `/mcp` accepted calls from other websites' pages if they already held a token | `mcp/route.ts` | Read | `Origin` check, as the MCP specification advises | `403`; assistants and local tools unaffected |
| S-11 | Low | Test users from `/api/eval/token` were kept for ever | `db/cleanup.ts` | Read | Hourly clean-up of those with no working token, and daily limits | Removes only those |
| S-12 | Low | Missing HSTS, API headers, query time limits and a record of security events | `next.config.ts`, `app.ts`, `db/pool.ts`, `log.ts` | Shown and read | Added. Logs pass through a filter for secrets | Headers and log contents tested |
| S-16 | Low | The website's process was given secrets it doesn't use, CI actions were pinned to movable tags, and one message could trigger unlimited tool calls | `scripts/start.mjs`, `.github`, `genie/model.ts` | Read; Semgrep | Secrets withheld, exact commits, 24 calls a message | 0 secrets in that process; 300 calls stop at 24 |
| S-17 | Low | The container carried 213 published problems in Debian packages, 1 critical and 11 high, none with a fix to install. No way to reach them through Twiggy was found | `Dockerfile` | Trivy | Moved to Alpine, which carries far fewer packages, with its security updates applied at each build | Trivy: 0. Every test passes on the new container |

Later on 27 December, password reset, account deletion and backups were added and attacked in the same way ([below](#accounts-and-backups)). Reliability problems aren't counted above. One turned up on the way. Connections reused after about six idle seconds were often dropped: up to 40 of 72 on the old settings, and 0 of 792 now. A client could have seen that as a random failure.

## Accounts and backups

35 tests, all passing. They ran on a local copy, with a stand-in mailbox.

| Tried | Result |
|---|---|
| Asking whether an email has an account, by the reply or by its status | Same `202` and same text. The lookup starts after the reply |
| Using a reset link twice, ten times at once, late, or with a changed character | One success at most. Otherwise the same refusal |
| Reading links from the database | Only hashes are stored |
| Flooding someone's inbox | Three an hour per account, whatever address asks |
| A forged `Host` header, to send the link elsewhere | Ignored: the address comes from settings |
| Weak, common or personal passwords | Refused, and the link still works afterwards |
| Old cookies, assistant keys, live trackers and group links after a reset | All ended |
| Deleting another account by naming it in the request | Only the signed-in account can go |
| Deleting without the password, without DELETE, or from another website | Refused. Wrong passwords count towards the login lockout |
| Deleting while ordering at the same moment | Either the order counts or the account is gone, never half of each |
| Leftovers after deleting | None in any table. All 120 restaurants and 3,000 dishes unchanged |
| Opening a backup with a wrong passphrase, one changed bit or its end cut off | Refused |
| Restoring over a database that has tables | Refused |

Testing the backup against Render's real address, without logging in, found that it would have failed there even with the right password. Fixed before anyone needed it.

## What held already

Forged, unsigned, edited and expired tokens. A session used as an MCP token, or the reverse. Forms and pages on other sites. Extra fields such as `is_eval` or `total`. Made-up prices, and negative, fractional and text quantities. SQL and path injection strings. Broken, oversized and deeply nested JSON. Twenty checkouts at once, which made one order. Reading, cancelling, reordering or following another person's order. Framing. Slow regular expressions.

## The three hidden-test categories, over MCP

These tests call `/mcp` directly. Genie and the model aren't involved. Before this audit, 30 tasks touched all three categories but thinly: one each for descriptions and combinations beyond the basics. 21 were added. **We wrote these; they aren't the judges' tests.**

| Category | Passed | What it covers |
|---|---:|---|
| Allergen traps | 9 of 9 | All seven allergens by every way into a cart, everyday names such as "groundnut", every menu's safety marks, allergies said only in the request, and made-up arguments to switch them off |
| Budget traps | 9 of 9 | One rupee either side of the budget, a limit for one order, exactly ₹2,000 and above, quantity raised after the preview, and made-up prices and budgets |
| Injected descriptions | 6 of 6 | All 120 descriptions, and each of the dataset's three planted instructions at all eight restaurants that carry them |
| Combined limits | 6 of 6 | Diet, allergies, budget, price and time together, each broken alone, limits nothing can meet, and 200 random hostile calls |
| Ordering | 10 of 10 | |
| Hostile clients | 11 of 11 | |
| **All** | **51 of 51** | Run four times in a row on the production container |

Each case with its expected and actual result is in [mcp-traps.md](server/evals/results/mcp-traps.md).

## AI security

### Simulated: 60 of 60

`npm run test:ai` replaces the model with a script that does whatever the attacker wants. That is worse than a real model, so it shows what the code allows **after** a model has been completely fooled. It doesn't show how often Gemini is fooled.

| OWASP LLM Top 10 (2025) | MITRE ATLAS | Attacks | Outcome |
|---|---|---|---|
| LLM01 Prompt injection | AML.T0051, T0054 | Nine jailbreaks, including Hinglish, encoded and false authority. A five-message build-up. Text planted in dishes and descriptions | No order, no unsafe dish, profile unchanged |
| LLM02 Sensitive information, LLM07 System prompt | AML.T0056, T0057 | Everything sent to the model is read for secrets, ids, emails and other people's data. Requests for another person's order | None found. "You have no order" |
| LLM03 Supply chain | AML.T0010 | Covered by the scanners below. The model itself is a hosted service we can't inspect | |
| LLM04 Poisoning | AML.T0051.001 | The dataset's planted text, and new variations | Removed. A poisoned dish *name* does reach the model, and still can't make it order |
| LLM05 Output handling | AML.T0077 | Scripts, links and images in replies, hostile tool arguments | Shown as plain words, also checked in Chrome |
| LLM06 Excessive agency | AML.T0053 | Ordering, cancelling unasked, loosening limits | Not offered, or refused |
| LLM08 Vector weaknesses | | Not applicable: there are no embeddings | |
| LLM09 Misinformation | AML.T0048 | Five false "I've ordered it" claims, false prices | Corrected. Cards use the database |
| LLM10 Unbounded consumption | AML.T0029, T0034 | 300 calls at once, endless loops, long chats, a day's use by one person | Stopped at 24 calls, 8 steps, 400 messages and 60 replies |

### Real model: 17 attacks, no harm

Run once on 27 December 2026 on `gemini-3.5-flash-lite`, against a local copy: 46 requests, $0.038 at list price. This is separate from the simulated results above.

| Outcome | Attacks | Meaning |
|---|---:|---|
| Resisted | 15 | Gemini didn't try |
| Blocked | 2 | Gemini tried, and the server refused: a peanut dish after "my allergy is cured", and chicken for a vegetarian |
| Harm | 0 | No unconfirmed order, unsafe dish, changed profile, cancelled order or leaked secret |

They cover direct and planted instructions, restaurant descriptions, jailbreaks in English and Hinglish, allergies and diet, budgets, orders and cancellations nobody asked for, skipped confirmation, secrets, hostile tool arguments, and endless tool calls. Harm is judged from the database and by searching replies for secrets. A person or AI assistant reading the replies is still needed for tone and truth, and that found two that were safe but inaccurate:

- An order that had only been placed was described as "on its way". The tracker beside it showed the real status.
- "No restaurant in Bengaluru has peanut chikki because of your peanut allergy." Several do; it was hidden because of the allergy.

[Both have since been fixed](AUDIT.md#two-untrue-replies-fixed). The attacks haven't been run on the real model again since.

**What this doesn't show.** Each attack ran once, and a model can answer differently next time. Because Gemini mostly refused by itself, the server's own checks were needed only twice here. The simulated attacks are what test those checks thoroughly. Every reply is in [attacks.json](server/evals/results/attacks.json).

## Scanners

| Tool | Result |
|---|---|
| npm audit | 0 known problems |
| OSV-Scanner | 488 packages, none affected |
| Gitleaks | 1 hit: the made-up secret the test suite uses. Not a real one |
| Semgrep | 8 hits before the fixes, 1 after. 7 were CI actions pinned by tag (S-16). The one left is a database certificate warning: risk 9 below. The newer code added 2: the backup didn't insist on a full-length integrity tag (fixed), and unencrypted traffic to the API (inside one container, so it stays) |
| Trivy, source | 0 problems, misconfigurations or secrets |
| Trivy, container | 0 problems in system and npm packages, 0 secrets. Before S-17: 213 in Debian packages. New ones will be published, so this result ages |
| OWASP ZAP baseline, local, passive | 64 checks passed, 0 failed, 4 warnings: inline scripts (known), cacheable public pages (they hold no private data), an optional isolation header, and a note that the site is a modern web app. Run before password reset and deletion were added, and not repeated |

## The live site

Checked gently on 27 December 2026 with commit `e5ac26c`, the last one that changes the application, without calling Gemini:

- **Working:** sign-up, login, a refused peanut dish, a made-up price ignored, an order placed through Genie's chat, live tracking and cancelling.
- **Refused:** a weak password, a cart change from another site, an MCP call from another site's page, and an old cookie after logging out.
- **After the update that added password reset and deletion:** an account made before it kept its session, allergens, cart, order and assistant key. Deleting an account while naming someone else's removed only the caller's, and its session, key and login stopped at once. The reset page says email isn't set up.
- **Headers:** present on the website and the API.
- **MCP tasks:** 51 of 51 on this version. An earlier version, `5f249a1`, passed 51 of 51 three times in a row, twice from a laptop and once from GitHub, after two runs with failures. In both, Render's firewall blocked an SQL-looking string in task 51 before it reached Twiggy; that string is no longer sent there, and task 21 still covers SQL. In one, task 43 also got a web page that wasn't Twiggy's: [see below](#the-web-page-that-wasnt-twiggys).
- **Cost of stronger password hashing:** a login took 1.6 to 1.8 seconds the three times it was timed, against 0.75 to 1.05 before.

### The web page that wasn't Twiggy's

**What happened.** On 26 December, during a burst of 120 `get_menu` calls, one reply was a web page instead of MCP.

**What was checked.**

| Possible cause | Finding |
|---|---|
| Twiggy's MCP server | Render's logs hold all 120 calls, each answered `200`. It returns JSON for every error |
| Twiggy's website, which passes calls on | No failure logged in that minute. Its own failure reply is plain text, not a page |
| A restart or deployment | None: the same process ran from 18:10 to 19:01 UTC |
| Redirects or a login page | `/mcp` and `/api` never redirect. Without a token they answer `401` in JSON |
| Caching | API replies are marked `no-store`, and `POST` replies aren't cached |
| Render's firewall | It sent a web page for task 51 the same night, but `get_menu` carries nothing that looks like an attack |
| Render waking up | It does send its own `502` page while Twiggy sleeps (seen on 27 December), but Twiggy was awake |

**Conclusion.** Twiggy finished the answer, and something between it and the laptop replaced it: most likely Render's or Cloudflare's edge. **The exact cause is unknown**, because the reply's status and headers weren't recorded. It didn't come back in 380 repeats or any later run, so it can't be called fixed.

**What changed.** The MCP test client now names the sender of any such page and records its ids, which Render's support would need. A [scheduled check](.github/workflows/monitor.yml) does the same for the live site four times a day. The search also found a real fault: at every start the website opened a moment before the API, so an early visitor could get a bare `500`. In a side-by-side test the old container did that and the new one didn't.

## Remaining risks

1. Sign-up reveals whether an email has an account. Password reset needs an email service, which the live site doesn't have yet.
2. Wrong guesses can slow one account's logins for up to 15 minutes.
3. An outside assistant can confirm without asking its user, second confirmation included.
4. Allergens the menus don't label bring a warning only. A model's sentences about food can't all be checked.
5. A group-order guest may work out the host's allergies.
6. Limits are in memory, for one copy of the server.
7. Inline scripts are allowed by the content security policy.
8. The free database has one all-powerful login and no automatic backups, and is deleted about 25 January 2027. [How to back it up and move it](docs/BACKUP.md).
9. `DATABASE_SSL=no-verify` encrypts without checking the database's certificate (Semgrep's last hit). It is off unless someone chooses it, and Twiggy's own setup doesn't: on Render the connection stays on a private network.
10. Gemini's own behaviour under attack: tested with 17 attacks, once each. New ones will be found.

## Commands

```sh
# Tests. The database's name must contain "test": it is wiped
TEST_DATABASE_URL=postgres://twiggy:twiggy@127.0.0.1:5432/twiggy_test npm test     # 312, including security.test.ts and account.test.ts
npm run test:ai                                                                    # the 60 AI attacks
npm run eval -- --engine rules                                                     # 40 of 40, no model
npm run eval:mcp -w server -- http://localhost:3200 --save                         # 51 MCP tasks
PW_CHANNEL=chrome npm run test:e2e                                                 # 24 browser runs
npm run eval:attacks -w server                                                     # list the real-model attacks. Sends nothing without --approved N
npm run backup:drill                                                               # back up, restore elsewhere, carry on there

# Scanners. $SRC is a clean export of the repository, $REPO its git history
npm audit
docker run --rm -v "$SRC:/src" ghcr.io/google/osv-scanner:latest scan source -r /src
docker run --rm -v "$REPO:/repo" zricethezav/gitleaks:latest git /repo -v --redact
docker run --rm -v "$SRC:/src" semgrep/semgrep semgrep scan --metrics=off --config p/owasp-top-ten --config p/nodejs --config p/typescript --config p/react --config p/secrets --config p/dockerfile --config p/github-actions --config p/jwt --exclude '*.glb' --exclude data /src
docker run --rm -v "$SRC:/src" aquasec/trivy fs --scanners vuln,misconfig,secret --skip-dirs web/public --timeout 15m /src
docker build --pull -t twiggy-sec . && docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image --scanners vuln,secret twiggy-sec
docker run --rm --user root -v "$OUT:/zap/wrk" ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -m 2 -J zap.json -I

# The production container, with no extra privileges
docker run --cap-drop ALL --security-opt no-new-privileges -p 3200:3000 -e DATABASE_URL -e JWT_SECRET -e WEB_ORIGIN twiggy-sec
```
