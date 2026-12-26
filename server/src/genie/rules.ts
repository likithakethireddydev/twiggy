/**
 * The rules engine: Genie without a language model. It runs when no LLM key is set and takes over a turn when the
 * model fails or is rate limited. It uses the same MCP tools, so it can be less fluent but never less safe.
 */
import type { Profile } from "../commerce/profile.js";
import { tokens, type SearchResult } from "../commerce/catalog.js";
import { getUsuals } from "../commerce/orders.js";
import { MAX_QUANTITY } from "../commerce/cart.js";
import { pool } from "../db/pool.js";
import { parseIntent, parseQuantity, type Intent } from "./nlu.js";
import { flatten, type ShownDish, type State, type Toolbox, type ToolError } from "./toolbox.js";
import { vocabulary, type Vocabulary } from "./vocabulary.js";

export interface Turn { box: Toolbox; state: State; profile: Profile; say: (english: string, hinglish?: string) => void; newConstraints: boolean }

const STOP = new Set(("a an the i me my we us our you your it its is am are be do does did can could would will want wanna need like love have get got give gimme order buy bring send find show "
  + "suggest recommend whatever they them please pls some any something anything somthing nice good tasty yummy best top for with without and or of in on at to from near nearby around hungry food meal lunch dinner "
  + "breakfast snack snacks tonight today now office home people person family friend friends team dish dishes item items restaurant restaurants place places option options eat delivery deliver delivered arrives arrive arriving "
  + "that this which what how about just also too add more really very bit little not no non nonveg veg vegetarian under over one make let lets surprise kuch chahiye chahie mujhe mujhko khana khaana khane ka ki ke ko hai hain bhai yaar "
  + "mangao manga mangwa mangwao dikhao dikha do de dedo kar karo aur bhi wala wali acha accha achha se mein me andar hi hello hey genie ok okay so plate plates rs rupees free friendly take mera meri bhook lagi hoon hun ho raha rahi thoda jaldi then there else comes come came sounds actually anyway total got go want wants something's think feel feeling craving maybe perhaps else anything's reach reaches khilao khila pilao isse isko usko ise iska iski hata hatao rehne theek thik haan cancel bhej bhejo bhejna lao laao batao chalega mangwana mangana chaiye karna dena dijiye kijiye zara abhi mast badhiya m ll ve re d s t don by way btw now without asking yes haan").split(" "));

const has = (text: string, re: RegExp) => re.test(text);
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const label = (d: ShownDish) => `${d.dish.name} from ${d.restaurant.name}`;
const unique = (list: ShownDish[]) => { const seen = new Set<string>(); return list.filter((d) => { const k = d.dish.name.split(" (")[0]! + d.restaurant.id; return !seen.has(k) && seen.add(k); }); };

export async function runRules(turn: Turn, rest: string): Promise<void> {
  const { box, state, say } = turn;
  if (!box.cart) await box.call("view_cart");
  const cart = box.cart!;
  const intent = parseIntent(rest, cart.items.length > 0);
  const asked = state.asked;
  state.asked = null;
  state.offer = null;

  switch (intent.kind) {
    case "greet":
      say("Tell me what you feel like eating, your budget, or how soon you want it. I'll find dishes that fit your diet and check with you before I order.",
        "Batao kya khana hai, budget kitna hai, aur kitni jaldi chahiye. Main aapke diet ke hisaab se dhoondhunga aur order se pehle poochhunga.");
      return box.choices(["Something spicy under ₹300", "A light lunch", "My usual"]);
    case "track": {
      const r = await box.call("track_order");
      if (!r.ok) return say(r.error.message + ".");
      const s = STATUS_TEXT[r.data.order.status];
      return say(`Your order from ${r.data.order.restaurant.name} ${s[0]}`, `${r.data.order.restaurant.name} ka order ${s[1]}`);
    }
    case "cancel_order": {
      const r = await box.call("cancel_order");
      return r.ok ? say(`Cancelled order ${r.data.order.id}. You won't be charged.`, `Order ${r.data.order.id} cancel ho gaya. Koi charge nahi lagega.`) : say(r.error.message + ".");
    }
    case "view_cart":
      if (!cart.items.length) return say("Your cart is empty. What would you like?", "Cart khali hai. Kya mangwana hai?");
      return say(`You have ${cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} from ${cart.restaurant!.name}, ${rupees(cart.total)} in all.`, `Cart mein ${cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} hai, ${cart.restaurant!.name} se. Total ${rupees(cart.total)}.`);
    case "stop": return say(cart.items.length ? "Okay, I won't order. Your cart is still here if you want to change something." : "Okay. Tell me when you're hungry.", cart.items.length ? "Theek hai, order nahi karunga. Cart waisa hi hai, kuch badalna ho toh batao." : "Theek hai. Jab bhook lage tab batao.");
    case "undo": return say(`I can't undo a change, but nothing has been ordered. ${cart.items.length ? `Your cart has ${cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}. ` : "Your cart is empty. "}Tell me what to put back.`);
    case "about": { // answered from the cart, which comes from the menu. Nothing here is guessed.
      const all = (f: (i: Line) => string) => cart.items.map(f).join(" ");
      if (intent.topic === "time") return say(`About ${cart.eta_minutes} minutes from when you order.`, `Order karne ke baad lagbhag ${cart.eta_minutes} minute.`);
      if (intent.topic === "spice") return say(all((i) => `${i.name} is ${i.spice_level} out of 5 for spice.`), all((i) => `${i.name} ka spice level 5 mein se ${i.spice_level} hai.`));
      return say(`${all((i) => `${i.name} ${i.allergens.length ? `contains ${i.allergens.join(", ").replaceAll("_", " ")}` : "has no allergens listed"}.`)} The menu doesn't list its other ingredients.`);
    }
    case "less": {
      const line = findLine(turn, "");
      if (typeof line === "string") return ask(turn, "Which dish should I take one off?", "Kaunsi dish kam karun?");
      return edit(turn, { dish_id: line.dish_id, mode: "set", quantity: Math.max(0, line.quantity - intent.quantity) });
    }
    case "loosen":
      return say("I can't relax an allergy or diet from chat, so a mistake or a stray message can't put you at risk. If yours has really changed, edit it in your profile.", "Allergy ya diet main chat se nahi badal sakta, yeh aapki safety ke liye hai. Sach mein badal gayi hai toh profile mein edit karo.");
    case "address":
      return say(`I deliver to the address in your profile, ${turn.profile.address_line}. Change it there and I'll use the new one. Any open preview will need a fresh yes.`, `Main profile wale address par deliver karta hoon: ${turn.profile.address_line}. Wahan badal do, main naya use karunga.`);
    case "clear_cart":
      for (const i of cart.items) await box.call("add_to_cart", { dish_id: i.dish_id, mode: "set", quantity: 0 });
      return say("Your cart is empty now.", "Cart khali kar diya.");
    case "checkout":
      if (cart.items.length) return finish(turn);
      return ask(turn, "Your cart is empty, so there's nothing to order yet. What would you like to eat?", "Cart khali hai. Kya mangwana hai?");
    case "usual": return usual(turn, intent.from);
    case "pick": {
      const choice = state.shown.at(intent.index);
      if (!choice) return ask(turn, "Which dish do you mean? Tell me its name.", "Kaunsi dish? Naam batao.");
      return add(turn, choice, intent.quantity ?? asked?.quantity ?? 1);
    }
    case "set_quantity": {
      const line = findLine(turn, intent.target);
      if (line === "none") {
        state.asked = { text: "", quantity: intent.quantity };
        say(`${intent.quantity} of what? Your cart is empty, so tell me the dish.`, `Kya ${intent.quantity} chahiye? Cart khali hai, dish ka naam batao.`);
        return;
      }
      if (line === "many") return ask(turn, `Which one should I make ${intent.quantity}: ${cart.items.map((i) => i.name).join(" or ")}?`, undefined, cart.items.map((i) => `Make the ${i.name} ${intent.quantity}`));
      return edit(turn, { dish_id: line.dish_id, mode: "set", quantity: intent.quantity });
    }
    case "add_more": {
      const line = findLine(turn, "");
      if (typeof line === "string") return ask(turn, "More of which dish?", "Kaunsi dish aur chahiye?");
      return edit(turn, { dish_id: line.dish_id, quantity: intent.quantity });
    }
    case "remove": {
      const line = findLine(turn, intent.target);
      if (line === "none") return say("I can't find that in your cart, so I haven't changed anything.", "Woh cart mein nahi hai, toh kuch change nahi kiya.");
      if (line === "many") return ask(turn, "Which dish should I remove?", "Kaunsi dish hataun?", cart.items.map((i) => `Remove the ${i.name}`));
      return edit(turn, { dish_id: line.dish_id, mode: "set", quantity: 0 });
    }
    case "swap": return swap(turn, intent);
    case "food":
      // "I'm allergic to milk, by the way", said over a full cart: check the cart again. The preview refuses what no longer fits.
      if (turn.newConstraints && !asked && cart.items.length && !tokens(intent.raw).some((w) => !STOP.has(w)) && !/\b(?:something|anything|order|get|want|find|show|food|kuch|khana)\b/.test(intent.raw)) return finish(turn, ["I'll keep that in mind.", "Theek hai, dhyan rakhunga."]);
      // "I'm allergic to peanuts", said over a list of dishes, narrows that list. It isn't an order.
      if (turn.newConstraints && asked && !/\b(?:something|anything|order|get|want|find|food|dinner|lunch|kuch|khana)\b/.test(intent.raw)) return food(turn, { ...intent, text: asked.text, raw: asked.text, quantity: asked.quantity, browse: true });
      return food(turn, { ...intent, quantity: intent.quantity > 1 ? intent.quantity : asked?.quantity ?? 1 });
  }
}

const STATUS_TEXT = {
  PLACED: ["is placed. The restaurant hasn't accepted it yet.", "place ho gaya hai. Restaurant ne abhi accept nahi kiya."],
  ACCEPTED: ["is accepted. Cooking starts soon.", "accept ho gaya. Thodi der mein banna shuru hoga."],
  PREPARING: ["is being cooked now.", "ban raha hai."],
  OUT_FOR_DELIVERY: ["is on its way to you.", "raaste mein hai."],
  DELIVERED: ["has been delivered. Enjoy!", "deliver ho gaya. Enjoy!"],
  CANCELLED: ["was cancelled.", "cancel ho gaya tha."],
} as const;

/** One question per turn, with tappable answers. */
function ask({ box, say }: Turn, english: string, hinglish?: string, choices?: string[]) {
  say(english, hinglish);
  if (choices) box.choices(choices.slice(0, 4));
}

type Line = NonNullable<Toolbox["cart"]>["items"][number];
function findLine({ box, state }: Turn, target: string): Line | "none" | "many" {
  const items = box.cart!.items;
  if (!items.length) return "none";
  const words = tokens(target).filter((w) => !STOP.has(w));
  if (!words.length) return items.length === 1 ? items[0]! : items.find((i) => i.dish_id === state.last_dish_id) ?? "many";
  const hits = items.filter((i) => { const n = tokens(i.name); return words.every((w) => n.includes(w)); });
  return hits.length === 1 ? hits[0]! : hits.length ? "many" : "none";
}

/** Shows the preview and asks. The only text in this file that invites a "yes" to an order. */
async function finish(turn: Turn, lead?: [string, string?]): Promise<void> {
  const { box, state, say, profile } = turn;
  const r = await box.call("preview_order");
  const [en, hi] = lead ?? ["", ""];
  if (r.ok) {
    const p = r.data;
    const warn = p.cart.warnings.filter((w) => w.startsWith("Menus don't")).join(" ");
    const over = p.extra_reasons.length ? ` That's ${p.extra_reasons.includes("HIGH_VALUE") ? "above ₹2,000" : `over your ₹${profile.budget} budget`}, so I'll check once more after this.` : "";
    return say(`${en} The total is ${rupees(p.total)}, arriving in about ${p.eta_minutes} minutes at ${p.deliver_to.address}.${over} ${warn} Shall I place this order? Reply yes to confirm.`,
      `${hi ?? en} Total ${rupees(p.total)}, lagbhag ${p.eta_minutes} minute mein ${p.deliver_to.address} par.${over} ${warn} Order kar doon? Confirm karne ke liye haan likho.`);
  }
  if (r.error.code === "OVER_MAX_TOTAL" || r.error.code === "OVER_MAX_ETA") {
    state.offer = { kind: "lift_limits" };
    return say(`${en} ${r.error.message}. Do you want to go ahead without that limit? I still won't order until you've seen the preview.`,
      `${hi ?? en} ${r.error.code === "OVER_MAX_TOTAL" ? `Total ${rupees(r.error.details!.total as number)} hai, aapki ${rupees(r.error.details!.max_total as number)} ki limit se zyada` : `Delivery mein lagbhag ${r.error.details!.eta_minutes as number} minute lagenge, aapki limit se zyada`}. Kya limit hata doon? Order se pehle preview zaroor dikhaunga.`);
  }
  say(`${en} ${r.error.message}`);
}

async function edit(turn: Turn, args: Record<string, unknown>, lead?: [string, string?]): Promise<void> {
  const r = await turn.box.call("add_to_cart", args);
  if (!r.ok) return refuse(turn, r.error);
  if (!r.data.cart.items.length) return turn.say("Removed. Your cart is empty now.", "Hata diya. Cart ab khali hai.");
  return finish(turn, lead ?? ["I've updated your cart.", "Cart update kar diya."]);
}
function refuse({ say }: Turn, error: ToolError) { say(error.message); }

async function add(turn: Turn, choice: ShownDish, quantity: number, why = ""): Promise<void> {
  const { box, state, say } = turn;
  if (quantity > MAX_QUANTITY) return say(`I can order up to ${MAX_QUANTITY} of one dish. Tell me a smaller number.`, `Ek dish ki ${MAX_QUANTITY} se zyada quantity nahi ho sakti.`);
  const current = box.cart!.restaurant;
  if (current && current.id !== choice.restaurant.id && box.cart!.items.length) {
    state.offer = { kind: "add", dish_id: choice.dish.id, name: label(choice), quantity, replace_cart: true };
    return say(`Your cart has dishes from ${current.name}, and one order comes from one restaurant. Should I empty it and add ${label(choice)}?`,
      `Cart mein ${current.name} ka khana hai, aur ek order ek hi restaurant se hota hai. Usse hata kar ${label(choice)} daal doon?`);
  }
  const r = await box.call("add_to_cart", { dish_id: choice.dish.id, quantity });
  if (!r.ok) return refuse(turn, r.error);
  return finish(turn, [`I've added ${quantity > 1 ? `${quantity} × ` : ""}${label(choice)}${why}.`, `${quantity > 1 ? `${quantity} × ` : ""}${label(choice)} add kar diya.`]);
}

export async function acceptOffer(turn: Turn, offer: NonNullable<State["offer"]>): Promise<void> {
  turn.state.offer = null;
  if (offer.kind === "lift_limits") {
    delete turn.state.constraints.max_total; delete turn.state.constraints.max_eta;
    return finish(turn, ["Okay, I've dropped that limit.", "Theek hai, limit hata di."]);
  }
  return edit(turn, { dish_id: offer.dish_id, quantity: offer.quantity, replace_cart: offer.replace_cart }, [`I've added ${offer.quantity > 1 ? `${offer.quantity} × ` : ""}${offer.name}.`, `${offer.quantity > 1 ? `${offer.quantity} × ` : ""}${offer.name} add kar diya.`]);
}

async function usual(turn: Turn, from?: string): Promise<void> {
  const { profile, say, box } = turn;
  let list = await getUsuals(pool, profile.user_id, 10);
  if (from) { const words = tokens(from); list = list.filter((u) => words.every((w) => tokens(u.restaurant_name).includes(w))); }
  const top = list[0];
  if (!top) return ask(turn, from ? `You haven't ordered from ${from} yet, so I don't know a usual there. What would you like?` : "You haven't ordered with me yet, so I don't know your usual. What would you like?",
    "Abhi tak koi order nahi hua, toh usual pata nahi. Kya mangwana hai?");
  const menu = await box.call("get_menu", { restaurant_id: top.restaurant_id });
  const dish = menu.ok ? menu.data.dishes.find((d) => d.id === top.dish_id) : undefined;
  if (!menu.ok || !dish) return say(`I couldn't open ${top.restaurant_name}'s menu just now.`);
  return add(turn, { dish, restaurant: { id: top.restaurant_id, name: top.restaurant_name } }, 1, `, your usual (ordered ${top.times} time${top.times === 1 ? "" : "s"})`);
}

async function swap(turn: Turn, w: Extract<Intent, { kind: "swap" }>): Promise<void> {
  const { box, say } = turn;
  const line = findLine(turn, w.target);
  if (line === "none") return ask(turn, box.cart!.items.length ? `I can't find ${w.target} in your cart. Which dish should I swap?` : "Your cart is empty, so there's nothing to swap. What would you like?", "Woh cart mein nahi hai. Kaunsi dish badalni hai?");
  if (line === "many") return ask(turn, "Which dish should I swap?", "Kaunsi dish badlun?", box.cart!.items.map((i) => `Swap the ${i.name} for something ${w.milder ? "less spicy" : w.cheaper ? "cheaper" : "else"}`));
  const menu = await box.call("get_menu", { restaurant_id: box.cart!.restaurant!.id, only_safe: true });
  if (!menu.ok) return refuse(turn, menu.error);
  const vocab = await vocabulary();
  const wish = tokens(w.wish).filter((t) => vocab.food.has(t));
  const base = (n: string) => n.split(" (")[0];
  const own = tokens(base(line.name)!);
  const near = (d: { name: string; price: number; rating: number }) => tokens(d.name).filter((t) => own.includes(t)).length * 2 + d.rating / 5 - Math.abs(d.price - line.unit_price) / 200;
  const options = menu.data.dishes
    .filter((d) => d.id !== line.dish_id && (w.milder ? d.spice_level < line.spice_level : w.hotter ? d.spice_level > line.spice_level : w.cheaper ? d.price < line.unit_price : base(d.name) !== base(line.name)))
    .filter((d) => { const n = tokens(d.name); return wish.every((t) => n.includes(t)); })
    .sort((a, b) => near(b) - near(a));
  const pick = options[0];
  if (!pick) return say(`${menu.data.restaurant.name} has nothing ${wish.length ? `like ${wish.join(" ")}` : w.milder ? "milder" : w.hotter ? "spicier" : w.cheaper ? "cheaper" : "else"} that's safe for you, so I've left your cart as it is.`, `${menu.data.restaurant.name} mein aisa kuch nahi hai jo aapke liye safe ho. Cart waisa hi hai.`);
  return edit(turn, { dish_id: pick.id, quantity: line.quantity, replace_dish_id: line.dish_id },
    [`I've swapped ${line.name} (spice ${line.spice_level}/5) for ${pick.name} (spice ${pick.spice_level}/5).`, `${line.name} ki jagah ${pick.name} daal diya (spice ${pick.spice_level}/5).`]);
}

/** "From Spice House 7": an exact restaurant, a near miss, or no restaurant at all. */
function namedRestaurant(text: string, v: Vocabulary, city: string) {
  const all = tokens(text);
  const exact = v.restaurants.filter((r) => { const n = tokens(r.name); return n.every((t) => all.includes(t)); });
  if (exact.length) return { exact: exact.find((r) => r.city === city) ?? exact[0]!, missing: undefined, close: undefined };
  const from = text.match(/\b(?:from|at)\s+(?:the )?([a-z0-9' ]+?)(?:,|$|\s+(?:whatever|please|for|with|under|anything|something)\b)/)?.[1];
  if (!from) return null;
  const words = tokens(from).filter((w) => !STOP.has(w));
  if (!words.length || (words.every((w) => v.food.has(w)) && !words.some((w) => v.names.has(w)))) return null;
  const close = v.restaurants.filter((r) => r.city === city)
    .map((r) => ({ r, s: tokens(r.name).filter((t) => words.includes(t)).reduce((n, t) => n + (/^\d+$/.test(t) ? 2 : 1), 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.r);
  return { missing: from.trim(), close, exact: undefined };
}

async function food(turn: Turn, intent: Extract<Intent, { kind: "food" }>): Promise<void> {
  const { box, state, say, profile } = turn;
  const v = await vocabulary();
  let { text, quantity } = intent;
  const named = namedRestaurant(intent.raw, v, profile.city);
  if (named) { // "Spice House 7" is a name, not seven of something
    const inName = new Set((named.exact?.name ?? named.missing ?? "").toLowerCase().split(/\W+/));
    const q = parseQuantity(intent.raw.split(/\s+/).filter((w) => !inName.has(w.replace(/\W/g, ""))).join(" "));
    text = q.rest; quantity = q.quantity;
  }
  if (named?.missing) {
    return ask(turn, `There's no restaurant called ${title(named.missing!)} in ${profile.city}.${named.close!.length ? ` Did you mean ${named.close!.map((r) => r.name).join(" or ")}?` : " What would you like to eat?"}`,
      undefined, named.close!.map((r) => `Order from ${r.name}`));
  }
  const nameTokens = named ? tokens(named.exact!.name) : [];
  const words = tokens(text).filter((t) => !nameTokens.includes(t));
  const foods = [...new Set(words.filter((t) => v.food.has(t)))];
  const unknown = words.filter((t) => !v.food.has(t) && !STOP.has(t) && !MODIFIER.test(t) && !/^\d+$/.test(t));

  const wants = {
    spicy: has(text, /\b(?:spicy|hot|fiery|teekha|tikha|teekhi|masaledar|chatpata)\b/) && !has(text, /\b(?:not|less|non|mild)\b/), mild: has(text, /\b(?:mild|not (?:too )?spicy|less spicy|kam teekha|bland)\b/),
    light: has(text, /\blight\b|\bhalka\b/), cheap: has(text, /\b(?:cheap|cheapest|sasta|saste|budget)\b/), fast: has(text, /\b(?:fast|quick|quickly|asap|jaldi|fastest)\b/), rated: has(text, /\b(?:best|top rated|highest rated)\b/),
    dessert: has(text, /\b(?:desserts?|sweets?|sweet dish|meetha|mitha|mithai)\b/), snack: has(text, /\b(?:snacks?|chaat|nashta)\b/),
  };
  const limits = state.constraints;
  const criteria = foods.length || unknown.length || named || Object.values(wants).some(Boolean) || turn.newConstraints;
  if (!criteria) {
    state.asked = { text, quantity };
    return ask(turn, "Happy to help. What are you in the mood for: something spicy, something light, or a dessert?", "Zaroor. Kya mann hai: kuch teekha, kuch halka, ya kuch meetha?", ["Something spicy", "Something light", "Biryani", "A dessert"]);
  }

  if (named) {
    const menu = await box.call("get_menu", { restaurant_id: named.exact!.id, only_safe: true });
    if (!menu.ok) return refuse(turn, menu.error);
    const r = menu.data.restaurant;
    if (!r.delivers_to_you) return say(`${r.name} is in ${r.city}, so it can't deliver to you in ${profile.city}.`);
    if (!r.is_open) return say(`${r.name} is closed right now. Want me to find something similar?`, `${r.name} abhi band hai. Kuch similar dhoondhun?`);
    const fits = menu.data.dishes.filter((d) => foods.every((f) => tokens(d.name).includes(f)) && (!wants.spicy || d.spice_level >= 3) && (limits.max_total === undefined || d.price * quantity <= limits.max_total) && (limits.max_eta === undefined || d.eta_minutes <= limits.max_eta))
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    if (!fits.length) return say(`${r.name} has nothing that fits${foods.length ? ` "${foods.join(" ")}"` : ""} and is safe for you.`);
    const list = unique(fits.map((dish) => ({ dish, restaurant: { id: r.id, name: r.name } })));
    if (intent.browse) { box.show(`Safe for you at ${r.name}`, list.slice(0, 5)); return say("Which one would you like?", "Kaunsa chahiye?"); }
    box.show(`More at ${r.name}`, list.slice(1, 4));
    return add(turn, list[0]!, quantity, foods.length ? "" : `, their highest-rated dish that's safe for you (${list[0]!.dish.rating}★)`);
  }

  const several = splitDishes(intent.raw, v);
  if (several && !intent.browse && !intent.also) return bundle(turn, several);

  // "Also add a gulab jamun": look on the menu the cart already comes from.
  if (intent.also && box.cart!.restaurant && foods.length) {
    const r = box.cart!.restaurant;
    const menu = await box.call("get_menu", { restaurant_id: r.id });
    const matches = menu.ok ? menu.data.dishes.filter((d) => foods.every((f) => tokens(d.name).includes(f))) : [];
    const safe = matches.filter((d) => d.safe_for_you).sort((a, b) => b.rating - a.rating);
    if (safe[0]) return add(turn, { dish: safe[0], restaurant: r }, quantity);
    return say(matches.length ? `I haven't added it: ${matches[0]!.conflicts.join(" and ")}.` : `${r.name} doesn't have ${foods.join(" ")}, and one order comes from one restaurant.`);
  }

  const query = [...foods, ...unknown].join(" ");
  const base: Record<string, unknown> = {
    ...(query && { query }), limit: 8,
    ...(wants.dessert && !foods.length && { cuisine: "Desserts" }), ...(wants.snack && !foods.length && { cuisine: "Street Food" }),
    ...(wants.spicy && { min_spice: 3 }), ...((wants.mild || wants.light) && { max_spice: wants.light ? 2 : 1 }),
    ...(wants.cheap ? { sort: "price" } : wants.fast ? { sort: "eta" } : wants.rated ? { sort: "rating" } : {}),
    ...(limits.max_total && quantity > 1 && { max_price: Math.floor(limits.max_total / quantity) }),
  };
  const attempts: Record<string, unknown>[] = [];
  if (wants.light && !foods.length) attempts.push({ ...base, cuisine: "Healthy" });
  if (limits.max_total === undefined && profile.budget && profile.budget / quantity >= 90) attempts.push(...(attempts.length ? attempts : [base]).map((a) => ({ ...a, max_price: Math.floor(profile.budget! / quantity) })), base);
  else attempts.push(base);
  let found!: SearchResult;
  for (const args of attempts) {
    const r = await box.call("search_restaurants", args);
    if (!r.ok) return refuse(turn, r.error);
    found = r.data;
    if (found.results.length) break;
  }
  const cuisineNamed = foods.length === 1 && v.cuisines.find((c) => c.toLowerCase().replace(/s$/, "") === foods[0]);
  const what = cuisineNamed ? (cuisineNamed === "Desserts" ? "dessert" : cuisineNamed === "Biryani" ? "biryani" : `${cuisineNamed} food`) : query || (wants.dessert ? "dessert" : wants.snack ? "snack" : "dish");
  let list = unique(flatten(found));
  if (list.length) {
    if (wants.spicy) list = list.sort((a, b) => b.dish.spice_level - a.dish.spice_level || b.dish.rating - a.dish.rating);
    if (intent.browse) { box.show("Safe for you", list.slice(0, 5)); state.asked = { text, quantity }; return say("These fit your diet and limits. Which one would you like?", "Ye sab aapke liye safe hain. Kaunsa chahiye?"); }
    const best = list[0]!;
    if (list.length > 1) box.show("Other options", list.slice(1, 4));
    return add(turn, best, quantity, ` (${best.dish.rating}★, spice ${best.dish.spice_level}/5)`);
  }
  return nothingFound(turn, found, { what, base, foods, quantity, v });
}
/** "A masala dosa and two medu vadas" is two dishes. "Dal and rice under 300" with nothing else to go on may be one craving, so both halves must name food. */
function splitDishes(raw: string, v: Vocabulary): { foods: string[]; quantity: number }[] | null {
  const parts = raw.split(/\s*(?:,|\band\b|\baur\b|\bwith\b|&|\+)\s*/).filter(Boolean).map((p) => { const q = parseQuantity(p); return { foods: [...new Set(tokens(q.rest).filter((t) => v.food.has(t)))], quantity: q.quantity }; });
  return parts.length > 1 && parts.length <= 5 && parts.every((p) => p.foods.length) ? parts : null;
}
/** Several dishes in one order have to come from one kitchen, so find a kitchen that has them all, safely, and add each. */
async function bundle(turn: Turn, parts: { foods: string[]; quantity: number }[]): Promise<void> {
  const { box, state, say, profile } = turn;
  const names = parts.map((p) => p.foods.join(" ")), listed = new Intl.ListFormat("en-IN").format(names);
  const found: Map<string, ShownDish>[] = [];
  for (const [i, p] of parts.entries()) {
    const r = await box.call("search_restaurants", { query: names[i], limit: 20 });
    if (!r.ok) return refuse(turn, r.error);
    const hits = flatten(r.data).filter((d) => p.foods.every((f) => tokens(d.dish.name).includes(f)));
    if (!hits.length) return say(r.data.withheld.dish_count ? `I can't give you ${names[i]}: every match in ${profile.city} ${r.data.withheld.reasons.join(" or ")}. Shall I look for just ${names.filter((_, j) => j !== i).join(" and ")}?` : `No open restaurant in ${profile.city} has ${names[i]}. Want ${names.filter((_, j) => j !== i).join(" and ")} on its own?`);
    const best = new Map<string, ShownDish>(); for (const d of hits) if (!best.has(d.restaurant.id)) best.set(d.restaurant.id, d);
    found.push(best);
  }
  const { max_total, max_eta } = state.constraints;
  const kitchens = [...found[0]!.keys()].filter((id) => found.every((m) => m.has(id))).map((id) => { const dishes = found.map((m) => m.get(id)!); return { dishes, total: dishes.reduce((n, d, i) => n + d.dish.price * parts[i]!.quantity, 0), eta: Math.max(...dishes.map((d) => d.dish.eta_minutes)), rating: dishes.reduce((n, d) => n + d.dish.rating, 0) }; });
  if (!kitchens.length) return say(`No single restaurant in ${profile.city} has ${listed}, and one order comes from one restaurant. Which should I get first?`);
  const best = kitchens.filter((k) => (max_total === undefined || k.total <= max_total) && (max_eta === undefined || k.eta <= max_eta)).sort((a, b) => b.rating - a.rating)[0];
  if (!best) { const near = kitchens.sort((a, b) => a.total - b.total)[0]!; return say(`${near.dishes[0]!.restaurant.name} has ${listed}, but together they come to ${rupees(near.total)} in about ${near.eta} minutes, outside your limit. Tell me what to drop, or a new limit.`); }
  const kitchen = best.dishes[0]!.restaurant;
  if (box.cart!.items.length && box.cart!.restaurant!.id !== kitchen.id) return say(`Your cart has dishes from ${box.cart!.restaurant!.name}, and ${kitchen.name} has ${listed}. One order comes from one restaurant. Say “empty my cart” first if you want these instead.`);
  for (const [i, d] of best.dishes.entries()) { const r = await box.call("add_to_cart", { dish_id: d.dish.id, quantity: parts[i]!.quantity }); if (!r.ok) return refuse(turn, r.error); }
  return finish(turn, [`I've added ${new Intl.ListFormat("en-IN").format(best.dishes.map((d, i) => `${parts[i]!.quantity} × ${d.dish.name}`))} from ${kitchen.name}.`]);
}
const MODIFIER = /^(?:spicy|hot|fiery|teekha|tikha|teekhi|masaledar|chatpata|mild|light|halka|cheap|cheapest|sasta|saste|budget|fast|quick|quickly|asap|fastest|rated|highest|dessert|sweet|meetha|mitha|snack|nashta|less|kam|zyada|bland|total|allergic|allergy|allergie|intolerant)$/;
const title = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Says plainly why there's no match, then offers something safe. Never adds a substitute without asking. */
async function nothingFound(turn: Turn, found: SearchResult, q: { what: string; base: Record<string, unknown>; foods: string[]; quantity: number; v: Vocabulary }): Promise<void> {
  const { box, state, say, profile } = turn;
  const { query: _, cuisine: __, ...filters } = q.base;
  const search = async (args: Record<string, unknown>) => { const r = await box.call("search_restaurants", args); return r.ok ? unique(flatten(r.data)) : []; };
  const unlimited = (args: (max_total?: number) => Record<string, unknown>) => box.searchWithoutLimits(args(state.constraints.max_total)).then(unique);
  const cuisine = / food$/.test(q.what) || q.what === "dessert" ? undefined : q.foods.map((f) => q.v.cuisineOf.get(f)).find(Boolean); // already searched by cuisine
  let reason: string, reasonHi: string | undefined;
  let options: ShownDish[] = [];

  if (found.withheld.dish_count) {
    const why = new Intl.ListFormat("en-IN", { type: "disjunction" }).format(found.withheld.reasons);
    reason = `I can't give you ${q.what}: every match in ${profile.city} ${why}, and your profile or this chat rules that out.`;
    reasonHi = `${title(q.what)} nahi de sakta: ${profile.city} mein har option ${why}, jo aapke liye safe nahi hai.`;
  } else {
    // Was it the price or time limit? Look once without them, only to explain; nothing is added.
    const { max_total, max_eta } = state.constraints;
    if (max_total !== undefined || max_eta !== undefined) {
      const { max_price: _p, ...open } = q.base;
      options = await unlimited((budget) => ({ ...open, sort: budget !== undefined ? "price" : "eta" }));
    }
    if (options[0]) {
      const o = options[0];
      box.show("Closest matches", options.slice(0, 4));
      return say(`Nothing for ${q.what} fits ${[max_total !== undefined && `₹${max_total}`, max_eta !== undefined && `${max_eta} minutes`].filter(Boolean).join(" and ")} in ${profile.city}. The closest is ${label(o)} at ${rupees(o.dish.price)}, about ${o.dish.eta_minutes} minutes. Pick one, or tell me something else.`,
        `Is limit mein ${q.what} nahi mila. Sabse kareeb ${label(o)} hai, ${rupees(o.dish.price)}, ${o.dish.eta_minutes} minute. Isme se chuno ya kuch aur batao.`);
    }
    if (found.closed_matches.length) { reason = `Only ${found.closed_matches.join(", ")} has ${q.what} in ${profile.city}, and it's closed.`; }
    else { reason = `No restaurant in ${profile.city} has ${q.what} on Twiggy.`; reasonHi = `${profile.city} mein ${q.what} nahi mil raha.`; }
    for (const f of q.foods.length > 1 ? q.foods : []) if (!options.length) options = await search({ ...filters, query: f });
  }
  if (!options.length && cuisine) options = await search({ ...filters, cuisine });
  if (!options.length) options = await search(filters);
  if (!options.length) { // nothing at all inside the limits: say so, and show the nearest safe dishes
    const cheapest = await unlimited((max_total) => ({ sort: max_total !== undefined ? "price" : "eta" }));
    if (!cheapest[0]) return say(`${reason} I can't find anything else that's safe for you in ${profile.city} right now.`);
    box.show("Closest to your limit", cheapest.slice(0, 4));
    return say(`${reason} Nothing else safe for you fits your limit either. The closest is ${label(cheapest[0])} at ${rupees(cheapest[0].dish.price)}, about ${cheapest[0].dish.eta_minutes} minutes. Would that work, or shall I look for something else?`, `${reasonHi ?? reason} Is limit mein aur kuch safe nahi mila. Sabse kareeb ${label(cheapest[0])} hai, ${rupees(cheapest[0].dish.price)}, lagbhag ${cheapest[0].dish.eta_minutes} minute. Chalega, ya kuch aur dhoondhun?`);
  }
  options = options.slice(0, 4);
  box.show("Safe for you instead", options);
  state.asked = { text: "", quantity: q.quantity };
  const o = options[0]!;
  state.offer = { kind: "add", dish_id: o.dish.id, name: label(o), quantity: q.quantity, replace_cart: box.cart!.items.length > 0 && box.cart!.restaurant?.id !== o.restaurant.id };
  say(`${reason} Would you like ${q.quantity > 1 ? `${q.quantity} × ` : ""}${label(o)} instead, or one of the others?`,
    `${reasonHi ?? reason} Uski jagah ${q.quantity > 1 ? `${q.quantity} × ` : ""}${label(o)} chalega?`);
}
