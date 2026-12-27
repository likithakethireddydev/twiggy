import type { ModelMessage } from "ai";
import { getProfile } from "../commerce/profile.js";
import { one, pool, rows } from "../db/pool.js";
import { config } from "../config.js";
import { allergenLabel, unverifiableAllergens } from "../commerce/guardrails.js";
import { TwiggyError } from "../errors.js";
import { Counter, DAY } from "../http/rate-limit.js";
import { log } from "../log.js";
import { consent, extractConstraints, isHinglish, mergeConstraints } from "./nlu.js";
import { romanise } from "./devanagari.js";
import { getModel, Interrupted, modelName, modelResting, noteFailure, runModel } from "./model.js";
import { acceptOffer, runRules, type Turn } from "./rules.js";
import { freshState, Toolbox, type GenieEvent, type State, type Usage } from "./toolbox.js";

export interface ChatInput { conversation_id?: string; message: string; dish_id?: string; engine?: "auto" | "rules" }
const running = new Set<string>(), turns = new Counter(config.llm.turnsPerUserPerDay, DAY);
const LONGEST_CHAT = 400;

/**
 * One turn. The order of steps is the safety argument:
 *  1. limits and allergens in the message are extracted by code and attached to every tool call;
 *  2. a "yes" is recognised by code, and only for a preview shown in an earlier turn;
 *  3. only this function ever calls place_order. The model isn't given that tool.
 */
export async function chat(userId: string, input: ChatInput, emit: (e: GenieEvent) => void): Promise<void> {
  const started = performance.now();
  const profile = await getProfile(pool, userId);
  const message = input.message.trim(), heard = romanise(message);
  const conversation = input.conversation_id
    ? await one<{ id: string; state: Partial<State> }>(pool, "select id, state from conversations where id = $1 and user_id = $2", [input.conversation_id, userId])
    : await one<{ id: string; state: Partial<State> }>(pool, "insert into conversations (user_id, title) values ($1, $2) returning id, state", [userId, message.slice(0, 60)]);
  if (!conversation) throw new TwiggyError("NOT_FOUND", "That conversation doesn't exist");
  if (running.has(conversation.id)) throw new TwiggyError("CONFLICT", "Genie is still answering your last message");
  if ((await one<{ n: number }>(pool, "select count(*) n from messages where conversation_id = $1", [conversation.id]))!.n >= LONGEST_CHAT) throw new TwiggyError("CONFLICT", "This chat has got very long. Start a new one, and your cart will still be there.");
  if (running.has(conversation.id)) throw new TwiggyError("CONFLICT", "Genie is still answering your last message");
  running.add(conversation.id);
  const state: State = { ...freshState(), ...conversation.state };
  const usage: Usage = { tool_calls: 0, model_calls: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0, latency_ms: 0 };
  const parts: GenieEvent[] = [];
  let reply = "", keep = ""; // `keep` is what code itself said first, which a broken model reply must not take away
  const send = (e: GenieEvent) => {
    if (e.type === "text") reply += e.delta;
    else if (e.type === "retract") { reply = ""; if (e.cards) for (let i = parts.length; i--;) if (parts[i]!.type === "card") parts.splice(i, 1); }
    else if (e.type === "card" || e.type === "engine" || (e.type === "tool" && e.status !== "running")) parts.push(e);
    emit(e);
    if (e.type === "retract" && keep) send({ type: "text", delta: keep });
  };
  let box: Toolbox | undefined;
  try {
    const history = (await rows<{ role: "user" | "assistant"; content: string }>(pool,
      "select role, content from (select * from messages where conversation_id = $1 order by id desc limit 12) m order by id", [conversation.id])).filter((m) => m.content) as ModelMessage[];
    await pool.query("insert into messages (conversation_id, role, content) values ($1,'user',$2)", [conversation.id, message]);
    const hinglish = heard !== message || isHinglish(heard) || (message.length < 12 && history.filter((m) => m.role === "user").slice(-1).some((m) => isHinglish(romanise(m.content as string))));
    const say = (en: string, hi?: string) => send({ type: "text", delta: `${reply && !/\s$/.test(reply) ? " " : ""}${(hinglish && hi ? hi : en).replace(/\s+/g, " ").trim()}` });
    box = await Toolbox.open(userId, send, state);

    const { constraints, rest } = extractConstraints(heard);
    const newConstraints = constraints.allergens.length > 0 || Boolean(constraints.diet) || constraints.max_total !== undefined || constraints.max_eta !== undefined;
    state.constraints = mergeConstraints(state.constraints, constraints);
    // "The first one" must not mean a dish this allergy has just ruled out.
    if (constraints.allergens.length) state.shown = state.shown.filter((s) => !s.dish.allergens.some((a) => state.constraints.allergens.includes(a)));
    const unlabelled = unverifiableAllergens(constraints.allergens).map(allergenLabel);
    if (unlabelled.length) { say(`Menus don't label ${unlabelled.join(" or ")}, so I can't check any dish for it. Please ask the restaurant before you eat.`, `Menu mein ${unlabelled.join(" ya ")} likha nahi hota, toh main check nahi kar sakta. Khane se pehle restaurant se zaroor poochho.`); send({ type: "text", delta: "\n\n" }); keep = reply; }
    const turn: Turn = { box, state, profile, say, newConstraints };
    const answer = input.dish_id ? null : consent(heard);
    const suggested = state.suggested; state.suggested = false;

    if (input.dish_id) { // a tap on a dish card: same tool, same checks
      state.pending = null;
      await tapDish(turn, input.dish_id);
    } else if (state.pending && answer === "yes") {
      await place(turn, state.pending);
    } else if (state.pending && answer === "unsure") {
      say("I want to be sure before I spend your money. Reply yes to place the order, or tell me what to change.", "Order se pehle pakka kar lun. Confirm karne ke liye haan likho, ya batao kya badalna hai.");
    } else if (answer === "no" && (state.pending || state.offer)) {
      state.pending = null; state.offer = null;
      say("Okay, I won't order. Your cart is still here if you want to change something.", "Theek hai, order nahi karunga. Cart waisa hi hai, kuch badalna ho toh batao.");
    } else if (state.offer && answer === "yes") {
      await box.call("view_cart");
      await acceptOffer(turn, state.offer);
    } else if (answer === "yes" && history.length && usesModel(input, userId) && (suggested || !await hasCart(userId))) {
      // The model offered something in its own words. Let it act on the yes: it can fill the cart, but it still can't order.
      await plan(turn, input, message, "checkout", history, hinglish, send, usage);
    } else if (answer === "yes" || (answer === "unsure" && !state.offer && await hasCart(userId))) {
      await box.call("view_cart"); // "yes" with nothing pending never orders: show a preview first
      await runRules(turn, "checkout");
    } else {
      state.pending = null; // a yes only ever answers the preview shown last. Once the talk moves on, ordering needs a fresh one
      await plan(turn, input, message, rest, history, hinglish, send, usage);
    }
    // Tappable answers whenever "yes" or "no" means something and no preview card is on screen to say it.
    if (state.offer || state.pending?.stage === "extra") box.choices(["Yes", "No"]);
    usage.tool_calls = box.calls;
    usage.latency_ms = Math.round(performance.now() - started);
    send({ type: "done", conversation_id: conversation.id, usage });
  } finally {
    running.delete(conversation.id);
    await box?.close().catch(() => {});
    await pool.query("update conversations set state = $2, updated_at = now() where id = $1", [conversation.id, JSON.stringify(state)]);
    if (reply || parts.length) await pool.query("insert into messages (conversation_id, role, content, parts) values ($1,'assistant',$2,$3)", [conversation.id, reply, JSON.stringify(parts)]);
  }
}

const UNAVAILABLE = "The AI model is unavailable, so Genie's built-in rules answered this one.";
const USED_UP = "Today's free AI limit is used up, so Genie's built-in rules are answering. Ordering still works.";
const YOURS_USED_UP = "You've used today's AI replies, so Genie's built-in rules are answering. Ordering still works.";
const usesModel = (input: ChatInput, userId: string) => input.engine !== "rules" && getModel() !== null && !modelResting() && !turns.full(userId);
async function hasCart(userId: string) { return Boolean(await one(pool, "select 1 from cart_items where user_id = $1 limit 1", [userId])); }

async function plan(turn: Turn, input: ChatInput, message: string, rest: string, history: ModelMessage[], hinglish: boolean, send: (e: GenieEvent) => void, usage: Usage) {
  const model = input.engine === "rules" ? null : getModel();
  const { box, state, say } = turn;
  if (!model) { send({ type: "engine", engine: "rules" }); return runRules(turn, rest); }
  if (modelResting()) { send({ type: "engine", engine: "rules", note: USED_UP }); return runRules(turn, rest); }
  if (!turns.take(turn.profile.user_id)) { send({ type: "engine", engine: "rules", note: YOURS_USED_UP }); return runRules(turn, rest); }
  send({ type: "engine", engine: "model", model: modelName() });
  let spoke = false;
  const shown = state.shown;
  for (let attempt = 1; ; attempt++) {
    state.offer = null; state.asked = null;
    try {
      Object.assign(usage, await runModel(model, { profile: turn.profile, box, history, message, heard: romanise(message), hinglish, onText: (delta) => { spoke = true; send({ type: "text", delta }); } }));
      break;
    } catch (error) {
      noteFailure(error);
      // A cart change or a cancelled order stands. Anything else can be thrown away and started again without doing something twice.
      const done = box.cartChanged || box.cancelled !== null, again = attempt === 1 && !done && !modelResting() && error instanceof Interrupted && error.again;
      log("warn", "model_failed", { error: (error as Error).message.slice(0, 300), resting: modelResting(), attempt, again });
      if (spoke || !done) send({ type: "retract", cards: !done });
      spoke = false;
      state.offer = null; state.pending = null; state.suggested = false; // whatever it asked has been taken back
      if (!done) state.shown = shown;
      if (again) continue;
      send({ type: "engine", engine: "rules", note: modelResting() ? USED_UP : UNAVAILABLE });
      return recover(turn, rest);
    }
  }
  // The user always sees a preview after an edit, even if the model forgot to ask for one.
  // Not while a stand-in is on offer, though: the next yes must mean one thing only.
  if (box.cartChanged && !box.previewed && box.cart?.items.length && !state.offer) {
    const r = await box.call("preview_order");
    say(r.ok ? "Here's the preview. Reply yes to place the order." : r.error.message, r.ok ? "Ye raha preview. Confirm karne ke liye haan likho." : undefined);
    if (!r.ok && ["OVER_MAX_TOTAL", "OVER_MAX_ETA"].includes(r.error.code)) {
      state.offer = { kind: "lift_limits" };
      say("Do you want to go ahead without that limit? I still won't order until you've seen the preview.", "Kya limit hata doon? Order se pehle preview zaroor dikhaunga.");
    }
  } else if (!spoke) say(box.previewed ? "Here's the preview. Reply yes to place the order." : "Here's what I found. Which one would you like?");
}

/** The model stopped part-way. Say what did happen, repeat none of it, and let the built-in rules take what is left. */
async function recover(turn: Turn, rest: string): Promise<void> {
  const { box, state, say } = turn;
  if (box.cancelled) say(`Order ${box.cancelled.id} is cancelled. You won't be charged.`, `Order ${box.cancelled.id} cancel ho gaya. Koi charge nahi lagega.`);
  if (box.cartChanged) {
    if (!box.cart?.items.length) return say("Your cart is empty now.", "Cart ab khali hai.");
    say("My reply was cut off, so please check that your cart is right.", "Mera jawab beech mein ruk gaya, toh ek baar cart dekh lo.");
    return runRules(turn, "checkout"); // only previews what is in the cart
  }
  if (box.cancelled) return;
  if (rest === "checkout" && !box.cart?.items.length) { // a yes to something the model had offered
    if (state.shown.length) box.show("Pick one to add", state.shown.slice(0, 4));
    return say(`I couldn't finish that, and nothing was added or ordered. ${state.shown.length ? "Tap a dish, or tell me its name." : "Tell me the dish you'd like."}`, "Main woh poora nahi kar paya. Kuch add ya order nahi hua. Dish ka naam batao.");
  }
  await runRules(turn, rest);
}

async function tapDish(turn: Turn, dishId: string) {
  const shown = turn.state.shown.find((s) => s.dish.id === dishId);
  if (!shown) return turn.say("That option isn't on screen any more. Tell me the dish and I'll look it up.");
  await turn.box.call("view_cart");
  const other = turn.box.cart?.restaurant && turn.box.cart.restaurant.id !== shown.restaurant.id;
  const quantity = turn.state.asked?.quantity ?? 1;
  turn.state.asked = null;
  await acceptOffer(turn, { kind: "add", dish_id: dishId, name: `${shown.dish.name} from ${shown.restaurant.name}${other ? " in place of your old cart" : ""}`, quantity, replace_cart: Boolean(other) });
}

async function place({ box, state, say }: Turn, pending: NonNullable<State["pending"]>) {
  state.pending = null; // whatever happens next, this yes is spent
  const r = await box.call("place_order", { confirmation_id: pending.confirmation_id, ...(pending.stage === "extra" && { confirm_extra: true }) });
  if (r.ok) {
    const { order } = r.data;
    return say(`Done. ${order.restaurant.name} has your order ${order.id}, ₹${order.total.toLocaleString("en-IN")}. I'll update the tracker here as it moves.`, `Ho gaya! ${order.restaurant.name} ko order ${order.id} mil gaya, ₹${order.total.toLocaleString("en-IN")}. Yahin par live track karo.`);
  }
  if (r.error.code === "EXTRA_CONFIRMATION_REQUIRED") {
    const d = r.error.details as { confirmation_id: string; total: number; reasons: string[] };
    state.pending = { confirmation_id: d.confirmation_id, stage: "extra", total: d.total };
    const why = d.reasons.includes("HIGH_VALUE") ? "above ₹2,000" : "over your usual budget";
    return say(`One more check, because this is ${why}: the total is ₹${d.total.toLocaleString("en-IN")}. Reply yes again to place it, or no to stop.`, `Ek baar aur pakka karo: total ₹${d.total.toLocaleString("en-IN")} hai (${why}). Order karne ke liye phir se haan likho, warna nahi.`);
  }
  if (r.error.code === "CONFIRMATION_EXPIRED" || r.error.code === "CART_CHANGED") {
    const again = await box.call("preview_order");
    return say(again.ok ? `${r.error.message.split(".")[0]}. Here's a fresh preview. Reply yes if it still looks right.` : again.error.message);
  }
  say(`I couldn't place it. ${r.error.message}`);
}
