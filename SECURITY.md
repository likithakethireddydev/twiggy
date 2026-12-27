# Security

Twiggy is a student demo. It takes no payments and delivers no food. It was hardened and tested as if it did, but no scan or test proves that software is secure, and nobody independent has reviewed it. What was tested, what was found and what remains is in [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

## Reporting a problem

Open an issue on [the repository](https://github.com/likithakethireddydev/twiggy/issues) that says only that you've found a security problem and how to reach you. Please don't put the details, tokens or anyone's data in the issue. Test on your own copy (`docker compose up --build`), not on the shared live site. There is no bounty, and one student answers.

## How it's built

```
browser ──cookie──> website ──> API ──> commerce rules ──> Postgres
assistants ──bearer token──> /mcp ──────────^
Genie (model or built-in rules) ──its own 10-minute token──> /mcp
```

- **The commerce code decides.** Diet, allergies, prices, ownership and approval are checked there, inside the database transaction that places the order. The website, assistants and the model all go through it.
- **The language model isn't a security boundary.** It has seven of the eight tools and no `place_order`. It never sees a confirmation id, a token, an email address or another person's data.
- **One address, one container.** The API listens only inside it. The website's process isn't given the database address or any key.

## Threat model

| Who | Wants | What stops them |
|---|---|---|
| Anyone on the internet | To get in, or use up the database or AI quota | Limits per address, per account and per day. Size limits, timeouts, hourly clean-up |
| Another signed-in user | Someone else's cart, order or chat | The owner is part of every query. Another person's id reads as "not found" |
| Another website | To act as a signed-in visitor | SameSite cookie, `Origin` check, JSON only, no framing. A link can fill Genie's box but can't press Send |
| A restaurant's text | To instruct the assistant | Suspicious sentences are removed. No tool takes an address, an approval or a price |
| A model or assistant that has been fooled | To order, or serve an allergen | Checks at add, preview and placement. A confirmation id tied to one user and one exact cart |
| A group-order guest | The host's account | The link opens one menu and one "add". It is random, stored as a hash and ends in three hours |
| A stolen cookie or token | To keep using it | Log out ends that session on the server. MCP tokens can be revoked |

Out of scope: someone who controls the hosting, GitHub or Google account, or the user's own device.

## What's in place

- **Passwords**: salted scrypt at OWASP's recommended cost. Common, repetitive and personal ones are refused. Older hashes are upgraded at the next login.
- **Sessions**: signed, `HttpOnly`, `Secure` and `SameSite=Lax`, for seven days. Website sessions and MCP tokens can't stand in for each other.
- **Password reset**: a random link, stored only as a hash, that works once and expires in 30 minutes. The same answer whether or not the account exists. At most three working links and three requests an hour per account. It signs out every browser and assistant, and closes group links. The link's secret sits after the `#`, so it reaches no server log.
- **Account deletion**: needs a session, the password and the word DELETE. The account comes from the session, never from the request, so nobody can name someone else's.
- **Backups**: encrypted, tested by restoring, and refused inside this project. See [docs/BACKUP.md](docs/BACKUP.md).
- **Guessing**: ten wrong passwords per account and address, or 100 per account, in 15 minutes.
- **Requests**: 1,200 a minute per address on the API. 600 MCP calls a minute per account, counting each call in a batch. 40 chat messages a minute and 60 AI replies a day per person, 24 tool calls per message, 12 live trackers per person.
- **`/api/eval/token`** stays open, as the assignment requires: 600 a minute and 10,000 a day per address. Test users with no working token are deleted after two days.
- **Database**: parameters everywhere, constraints on quantities and prices, unique confirmations, row-level security with no public policies, a time limit per query.
- **Browser**: a content security policy, HSTS, `nosniff`, no framing, a narrow permissions policy, and no storing of private replies.
- **Logs**: one JSON line per request with an id, plus sign-ins, refusals and orders. Emails, passwords, tokens, confirmation ids, addresses and messages are left out, and a filter removes any that arrive inside a library's error.
- **Supply chain**: a lock file, CI actions pinned to exact commits, a read-only CI token, and a small Alpine container that takes security updates when it is built, and runs as an ordinary user with no npm.

## What is kept, and for how long

| Data | Kept |
|---|---|
| Account, profile, cart, orders, chats, assistant keys | Until the account is deleted. Then all of it goes at once |
| Orders at the moment of deletion | Not yet started: cancelled and deleted. Being cooked or delivered: deletion waits until it arrives |
| A group order | The host's link and cart go with the host. A name a guest typed into someone else's cart stays in that cart |
| Reset links | Removed when used, or by the hourly clean-up once expired |
| Logs on the host | Internal ids, no names, emails or messages. Kept as long as the host keeps them |
| Backups | Should be deleted after 30 days. Until then they may hold a deleted account |

## Known limitations

- Sign-up says when an email already has an account. Hiding that needs email verification, which Twiggy doesn't have. The login and reset pages don't reveal it.
- Password reset needs an email service. The live site doesn't have one yet, and says so. Delivery to a real inbox is untested.
- Emails aren't verified at sign-up, so a mistyped address can't be used to recover the account.
- There's no separate "log out everywhere" button. A password reset does it.
- Someone who knows an email address can slow that person's logins with wrong guesses, at most for 15 minutes.
- An outside assistant can send a confirmation without asking its user. The server can't see that conversation. It guarantees a preview came first, nothing changed, and that large orders take two steps.
- Allergies are matched against the dataset's seven labels. Others bring a warning, not a block. Labels can be wrong: this is no substitute for asking the kitchen.
- A model can still say something untrue about food. Prices and allergens on the cards come from the database, and a false "I've ordered it" is corrected, but not every sentence can be checked.
- A group-order guest may guess the host's allergies from which dishes are missing.
- Limits live in memory: they reset on restart and assume one copy of the server.
- The content security policy allows inline scripts, because Next.js puts its start-up data there.
- Render's free database has one login, which owns the tables, and no automatic backups. It is deleted 30 days after it was made.

## For a real service

Verify emails and add passkeys. Give the app a database login that can't change tables. Use a paid database with point-in-time recovery. Keep limits in a shared store. Send the audit log somewhere it can't be edited, with alerts. Serve scripts with nonces. Rebuild the container weekly for system updates. Add OAuth to `/mcp`. Get an independent penetration test.
