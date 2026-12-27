# Backup and recovery

**Render deletes the free database about 25 January 2027.** Its [free plan](https://render.com/docs/free) lasts 30 days, then allows 14 days to upgrade before the data is gone, and makes no backups. Without action, accounts and orders are lost. Restaurants and dishes aren't at risk: they are in this repository and load by themselves into an empty database.

## Make a backup

Needs Docker Desktop. On Windows, double-click `backup.bat`. Anywhere else, run `npm run backup`.

1. Paste the database's address. On Render: `twiggy-db` > Connect > External > External Database URL. What you paste stays hidden.
2. Choose a passphrase of 12 characters or more, and keep it apart from the file. **Nobody can open the backup without it.**
3. The program copies the database, encrypts the copy, then tests it by restoring it into a throwaway database and comparing every table.

The file goes to `twiggy-backups` in your home folder. The program refuses to save inside this project, and `.gitignore` blocks backup files as a second net. Keep another copy somewhere private.

**When:** once before the submission, weekly while people use the site, and just before a move. A backup holds only what existed when it was made.

| Protection | How |
|---|---|
| Unreadable if copied | AES-256-GCM, with a key made from the passphrase by scrypt. The readable copy never touches the disk |
| Damage or tampering | Refused: a wrong passphrase, one changed bit and a cut-off file each restore nothing |
| Secrets | The address and passphrase aren't printed, saved, or put on a command line |
| Completeness | Row count and checksum of every table, plus its columns, keys, indexes and row security, taken from the same frozen moment as the copy |
| Overwriting | Restoring works only into an empty database, all or nothing |

A backup is personal data: names, emails, addresses, allergies, orders and chats. Passwords and assistant keys are in it only as hashes. **Delete copies after 30 days**, because they may hold accounts that were deleted since. The program lists old ones and leaves deleting to you.

## Test it

| Command | Does |
|---|---|
| `npm run backup:verify -- FILE` | Restores a real backup into a throwaway database and compares every row |
| `npm run build -w server && npm run backup:drill` | A full rehearsal with made-up data. CI runs it on every push |

The drill makes a person with a profile, cart, orders, usual dishes, a chat and an assistant key. It backs up, restores into a separate database and starts Twiggy there. That person is still signed in, sees the same things, and can place a new order.

**Not done yet:** a backup of the live database. It needs the database's address, which only the owner should handle. The connection to it was tested up to the login.

## Move to another database

Test the new database before switching. The site is read from the old one until step 5, so visitors notice only the few minutes of that step.

1. Create an empty Postgres 17 database, in Singapore if there's a choice. Use its direct address, not a "pooled" one.
2. Rehearse: make a backup, then `npm run backup:restore -- FILE` and paste the new address. It stops if anything differs.
3. Start Twiggy on your computer with that address as `DATABASE_URL` and `DATABASE_SSL=true`. Log in, open a menu, look at an old order. Then empty it: `drop schema public cascade; create schema public;`. Check twice that you're connected to the new one.
4. At a quiet time, on Render choose `twiggy` > Settings > Suspend, so nothing changes during the copy. Repeat step 2.
5. In `twiggy` > Environment, set `DATABASE_URL` to the new address and `DATABASE_SSL` to `true`. **Leave `JWT_SECRET` alone**, so everyone stays signed in and assistants' keys keep working. Resume and deploy.
6. Check `/api/health`, then `npm run eval:mcp -w server -- https://twiggy-72vi.onrender.com`.
7. In `render.yaml`, replace the `fromDatabase` lines with `sync: false` and remove the `databases` section. Otherwise the next Blueprint sync points Twiggy back at the old one.
8. Keep the old database until the new one has worked for a few days.

**To go back** before step 8, put the old address back and deploy. Orders made in between stay in the new database.

**If data doesn't matter**, skip the copy: with an empty `DATABASE_URL` target, Twiggy creates its tables and loads all 3,000 dishes itself.

## Where to move

Read on 27 December 2026; prices and limits change. **None of these has been tried with Twiggy.**

| Option | Cost | Limits |
|---|---|---|
| [Neon](https://neon.com/pricing), suggested | Free, no end date | 1 GB. Sleeps after 5 idle minutes. 100 compute hours a month |
| [Supabase](https://supabase.com/docs/guides/platform/free-project-pausing) | Free | 500 MB. Pauses after about a week with little use, and someone must wake it |
| A new free Render database | Free | Another 30 days, then the same move again. One free database at a time |
| Render's paid plan | Paid | No move needed. Keeps the same address |

Twiggy checks the database every second while it's awake, so Neon can't sleep while Twiggy is running. Twiggy itself sleeps after 15 idle minutes, which keeps the hours down.

Nothing has been moved or bought. Both need the owner's decision.

## If the database is lost

1. Create an empty database and restore the newest backup into it, as in step 2.
2. Do steps 5 to 7.
3. With no backup, point `DATABASE_URL` at the empty database. The site, all menus, test tokens and MCP tools work again. Accounts and orders don't come back.
