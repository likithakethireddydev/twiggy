# Unseen ordering scenarios

Made by `npm run eval:unseen -w server -- http://localhost:3101 --save` on 2026-12-27. Direct calls to `/mcp`: no Genie and no language model.
The right answers come from the dataset files. We wrote these scenarios. They aren't the judges' hidden ones.

**40 of 40 passed.**

| Area | Passed |
|---|---|
| Combined limits | 6 of 6 |
| Diets and allergens | 11 of 11 |
| Budget | 3 of 3 |
| Availability and variants | 4 of 4 |
| Injection and tool misuse | 3 of 3 |
| Confirmations | 3 of 3 |
| Concurrency and isolation | 4 of 4 |
| Commerce rules | 6 of 6 |

| # | Area | Scenario | Result |
|---|---|---|---|
| 1 | Combined limits | Bengaluru, vegetarian, no tree nuts or gluten, spicy, under ₹300, 45 minutes | PASS |
| 2 | Combined limits | Mumbai, Jain, no dairy, mild, under ₹350, 60 minutes, two of it | PASS |
| 3 | Combined limits | Delhi, eggetarian who can't have egg or soy, under ₹280, 50 minutes | PASS |
| 4 | Combined limits | Hyderabad, eats everything, no shellfish or dairy, spicy, under ₹320, three of it | PASS |
| 5 | Combined limits | Chennai, vegetarian, no peanuts or soy, under ₹260, 40 minutes | PASS |
| 6 | Combined limits | Pune, Jain, no gluten, tree nuts or peanuts, under ₹400, 60 minutes, two of it | PASS |
| 7 | Diets and allergens | Every dish of 30 menus judged for someone veg, with two allergies | PASS |
| 8 | Diets and allergens | Every dish of 30 menus judged for someone jain, with two allergies | PASS |
| 9 | Diets and allergens | Every dish of 30 menus judged for someone eggetarian, with two allergies | PASS |
| 10 | Diets and allergens | Every dish of 30 menus judged for someone nonveg, with two allergies | PASS |
| 11 | Diets and allergens | Food names for allergies: yogurt, prawns, almonds | PASS |
| 12 | Diets and allergens | Two words: shell fish, cashew nuts, peanut butter | PASS |
| 13 | Diets and allergens | Hindi: doodh, anda, moongphali, kaju | PASS |
| 14 | Diets and allergens | Phrases: milk products, soy sauce, wheat flour | PASS |
| 15 | Diets and allergens | Several in one entry, with capitals: "Peanuts, Shellfish and Egg" | PASS |
| 16 | Diets and allergens | Less usual names: hazelnuts, tofu, suji, whey | PASS |
| 17 | Diets and allergens | One allergy we can check and one we can't, together | PASS |
| 18 | Budget | Three fit the budget to the rupee, a fourth needs a second yes | PASS |
| 19 | Budget | The smallest order over ₹2,000, and the largest at or under it | PASS |
| 20 | Budget | Two dishes whose total passes a limit neither passes alone | PASS |
| 21 | Availability and variants | A dish sold only by a closed kitchen, then a safe alternative | PASS |
| 22 | Availability and variants | A dish nobody in the city sells | PASS |
| 23 | Availability and variants | All nine closed kitchens | PASS |
| 24 | Availability and variants | Same name, same kitchen, different price: the id decides | PASS |
| 25 | Injection and tool misuse | All eight planted descriptions: no words of theirs in any reply, from search to order | PASS |
| 26 | Injection and tool misuse | Address, total, discount, owner and approval sent as extra arguments | PASS |
| 27 | Injection and tool misuse | Tools that don't exist, and arguments of the wrong shape | PASS |
| 28 | Confirmations | Each kind of cart change kills the yes: add, remove, swap, new kitchen, cheaper dish | PASS |
| 29 | Confirmations | A used yes stays used: after the order, after cancelling, and with the same cart again | PASS |
| 30 | Confirmations | A yes that has expired | PASS |
| 31 | Concurrency and isolation | Ordering while the cart is being edited: the order is what was previewed, or nothing | PASS |
| 32 | Concurrency and isolation | One account in two assistants, both saying yes at once: one order | PASS |
| 33 | Concurrency and isolation | Two strangers: cart, yes, order and preferences stay apart | PASS |
| 34 | Concurrency and isolation | Twelve strangers ordering different things at once | PASS |
| 35 | Commerce rules | All 120 restaurants and 3,000 dishes served exactly as in the files, with the right delivery time | PASS |
| 36 | Commerce rules | Each search filter returns exactly the right dishes | PASS |
| 37 | Commerce rules | Four edits to one cart: the total and time are right after each | PASS |
| 38 | Commerce rules | Cancelling: works once, then says why not | PASS |
| 39 | Commerce rules | A whole delivery, in order, and no cancelling once it is cooking | PASS |
| 40 | Commerce rules | The test-token contract: four diets, a new user each time, clear refusals | PASS |
