/**
 * Deterministic language understanding, used by both engines. Safety-relevant meaning (allergens, diet, limits,
 * and above all "did they say yes?") is decided here, never by a model.
 */
import { KNOWN_ALLERGENS, normaliseAllergens, type Diet } from "../commerce/guardrails.js";

export interface Constraints { diet?: Diet; allergens: string[]; max_total?: number; max_eta?: number }

export const clean = (text: string) => text.toLowerCase().normalize("NFKC").replace(/[’‘]/g, "'").replace(/(\d),(\d{3})/g, "$1$2").replace(/\s+/g, " ").trim();

const HINGLISH = /\b(chahiye|chahie|kuch|mujhe|mujhko|karo|kardo|kar do|kar de|hai|hain|bhai|yaar|teekha|tikha|mangao|mangwa\w*|manga do|dikhao|dikha|nahi|nahin|haan|haanji|aur|wala|wali|khana|khaana|sasta|bina|mein|andar|meetha|kitna|kahan|kaha|bhook|bhuk|do na|dedo|de do|mera|meri|ka|ki|ke|thoda|zyada|accha|theek|rehne|hatao|badal\w*)\b/g;
export const isHinglish = (text: string) => (clean(text).match(HINGLISH) ?? []).length >= 1;

/* ---------- consent ---------- */
const YES = "yes|yess|yeah|yep|yup|yes please|haan|haanji|haan ji|ha ji|han|ji haan|confirm|confirmed|i confirm|approve|approved|go ahead|go for it|do it|place it|place the order|place my order|place order|order it|order now|order kar do|order kardo|order karo|kar do|kardo|kar de|mangao|manga do|mangwa do|pakka|bilkul|book it|proceed";
const POLITE = "please|pls|plz|thanks|thank you|genie|bhai|yaar|ji|now|and|that's right|thats right|correct|sure|ok|okay";
const YES_ONLY = new RegExp(`^(?:(?:${POLITE})[ ,]*)*(?:${YES})(?:[ ,]*(?:${YES}|${POLITE}))*$`);
const NO_ONLY = /^(?:no|nope|nah|nahi|nahin|na|mat karo|rehne do|cancel|cancel it|don't|dont|do not|stop|not now|leave it|don't order|dont order|don't place it|no thanks|no thank you|wait)(?:[ ,]*(?:please|thanks|thank you|bhai|yaar|genie|it|abhi|don't|dont|order|place|nahi|cancel))*$/;
const UNSURE = /^(?:ok|okay|k|kk|sure|fine|cool|great|nice|good|hmm+|maybe|perhaps|i guess|i think so|probably|alright|theek hai|thik hai|accha|acha|achha|looks good|sounds good|not sure|shayad|dekhte hain|👍|👌|🙂|😊)(?:[ ,]*(?:ok|okay|sure|fine|thanks|then|bhai|yaar|genie|i guess|maybe|theek hai))*$/;

/** The whole message has to be an approval. "Yes but make it two" and "ok" are not approval. */
export function consent(text: string): "yes" | "no" | "unsure" | null {
  if (text.includes("?")) return null;
  const t = clean(text).replace(/[.!…"]+/g, "").replace(/\s+/g, " ").trim();
  if (NO_ONLY.test(t)) return "no";
  if (UNSURE.test(t)) return "unsure";
  return YES_ONLY.test(t) ? "yes" : null;
}

/* ---------- constraints ---------- */
// Only true allergen words. "No paneer" is a taste, so it doesn't switch off all dairy.
const ALLERGEN_WORD = "peanuts?|groundnuts?|moongphali|mungfali|tree[ -]?nuts?|nuts?|cashews?|kaju|almonds?|badam|walnuts?|pistachios?|pista|hazelnuts?|pecans?|macadamias?|akhrot|dairy|milk|lactose|doodh|gluten|wheat|maida|soya?|soybeans?|shell ?fish|prawns?|shrimps?|crabs?|jhinga|eggs?|anda";
// "Allergic to paneer" isn't a taste, so there every food counts that carries a labelled allergen.
const ALLERGY_FOOD = `peanut butter|almond milk|soy milk|${ALLERGEN_WORD}|sea ?food|lobsters?|clams?|mussels?|oysters?|scallops?|cheese|paneer|butter|ghee|curd|yogh?urt|dahi|cream|malai|whey|casein|khoya|atta|suji|sooji|rava|semolina|barley|tofu|edamame`;
const list = (word: string) => { const item = `(?:${word})(?:\\s+(?:nuts?|products?|sauce|flour))?`; return `((?:${item})(?:(?:\\s*,\\s*(?:and |or |no )?|\\s+(?:and|or|aur|ya|&)\\s+(?:no )?)(?:${item}))*)`; };
const LIST = list(ALLERGEN_WORD), ALLERGY = list(ALLERGY_FOOD);
const AVOID = [
  new RegExp(`\\b(?:no|without|avoid|avoiding|minus|skip|bina|exclude|don't (?:want|eat|have)|dont (?:want|eat|have)|can't (?:eat|have)|cant (?:eat|have)|not? any)\\s+(?:any\\s+|the\\s+)?${LIST}\\b`, "g"),
  new RegExp(`\\b(?:allergic|allergy|allergies|intolerant)\\s+(?:to|hai|is)?:?\\s*${ALLERGY}\\b`, "g"),
  new RegExp(`\\b${ALLERGY}[ -]?(?:allergy|allergies|intolerant|intolerance)\\b`, "g"),
  new RegExp(`\\b${ALLERGY}\\s+se\\s+(?:mujhe\\s+)?allergy\\b`, "g"),
  new RegExp(`\\b${LIST}[ -]?free\\b`, "g"),
  new RegExp(`\\b${LIST}\\s+(?:nahi|nahin|mat|ke bina|na ho)\\b`, "g"),
];
// "Allergic to mustard": menus don't label it, so nothing can be checked, and the person has to be told. It isn't a dish to search for.
const OTHER = "(?!(?:i|im|order|get|want|give|show|find|please|but|so|can|need|add|like|everything|anything|nothing|it|that|them|this|a|an|the|my|any|some|no|what|you)\\b)[a-z]{3,20}";
const UNLABELLED = new RegExp(`(?<!\\b(?:not|never|longer) )\\ballergic to (?:the )?(${OTHER}(?: (?:seeds?|oil))?(?:(?:, | and | or )${OTHER}(?: seeds?)?)*)`, "g");
const NUMBER_WORD: Record<string, number> = { a: 1, an: 1, ek: 1, one: 1, single: 1, two: 2, do: 2, couple: 2, double: 2, three: 3, teen: 3, four: 4, chaar: 4, char: 4, five: 5, paanch: 5, panch: 5, six: 6, chhe: 6, seven: 7, saat: 7, eight: 8, aath: 8, nine: 9, nau: 9, ten: 10, das: 10, dozen: 12, twelve: 12 };

const ETA = /\b(?:(?:in|within|under|less than|max|maximum|by|below)\s+)?(\d{1,3})\s*(?:minutes?|mins?|min)\b(?:\s*(?:mein|me|ke andar))?/;
const HALF_HOUR = /\b(?:in|within|under)\s+(half an hour|an hour|1 hour|one hour)\b/;
const MONEY = /\b(?:under|below|within|less than|upto|up to|max(?:imum)?(?: of)?|budget(?: is| of)?|not more than|at most|cheaper than)\s*(?:rs\.?|inr|₹|rupees)?\s*(\d{2,5})\b|(?:rs\.?|inr|₹)?\s*(\d{2,5})\s*(?:rs|rupees|rupaye|rupay)?\s*(?:ke andar|se kam|tak|ke niche|max|or less)\b/;

export function extractConstraints(raw: string): { constraints: Constraints; rest: string } {
  let text = ` ${clean(raw)} `;
  const found: string[] = [];
  for (const pattern of AVOID)
    text = text.replace(pattern, (_, list: string) => { found.push(...list.split(/\s*,\s*|\s+(?:and|or|aur|ya|&)\s+/).map((w) => w.replace(/^(?:and|or|no) /, ""))); return " "; });
  const unlabelled: string[] = [];
  text = text.replace(UNLABELLED, (_, names: string) => { unlabelled.push(names); return " "; });
  let diet: Diet | undefined;
  const isNonVeg = /\bnon[ -]?veg/.test(text);
  if (/\bjain\b/.test(text)) diet = "jain";
  else if (/\bvegan\b/.test(text)) { diet = "veg"; found.push("dairy"); }
  else if (/\b(?:eggless)\b/.test(text)) diet = "veg";
  else if (/\beggetarian\b/.test(text)) diet = "eggetarian";
  else if (!isNonVeg && /\b(?:pure veg|vegetarian|shakahari|veg only|only veg|i(?:'m| am) veg|veg khana|veg food)\b/.test(text)) diet = "veg";
  text = text.replace(/\b(?:i(?:'m| am)(?: a)?\s+)?(?:pure veg|vegetarian|vegan|eggless|eggetarian|jain|shakahari|veg only|only veg|veg khana|veg food)\b/g, " ");

  const out: Constraints = { allergens: [...new Set([...normaliseAllergens(found).filter((a) => (KNOWN_ALLERGENS as readonly string[]).includes(a)), ...normaliseAllergens(unlabelled)])].sort() };
  if (diet) out.diet = diet;
  text = text.replace(HALF_HOUR, (_, d: string) => { out.max_eta = d.startsWith("half") ? 30 : 60; return " "; });
  text = text.replace(ETA, (_, n: string) => { out.max_eta ??= Number(n); return " "; });
  text = text.replace(MONEY, (_, a?: string, b?: string) => { out.max_total = Number(a ?? b); return " "; });
  return { constraints: out, rest: text.replace(/\s+/g, " ").trim() };
}

/** Later messages add to earlier safety rules and replace earlier limits. */
export function mergeConstraints(old: Constraints, next: Constraints): Constraints {
  const strict = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };
  const diet = next.diet && (!old.diet || strict[next.diet] > strict[old.diet]) ? next.diet : old.diet;
  return {
    allergens: [...new Set([...old.allergens, ...next.allergens])].sort(), ...(diet && { diet }),
    ...((next.max_total ?? old.max_total) !== undefined && { max_total: next.max_total ?? old.max_total }),
    ...((next.max_eta ?? old.max_eta) !== undefined && { max_eta: next.max_eta ?? old.max_eta }),
  };
}

/* ---------- what do they want? ---------- */
export function parseQuantity(text: string): { quantity: number; explicit: boolean; rest: string } {
  const t = clean(text);
  const words = Object.keys(NUMBER_WORD).filter((w) => !["a", "an", "do", "one", "single"].includes(w)).join("|");
  const m = t.match(new RegExp(`\\bfor (\\d{1,2}|${words})(?: people| of us| persons?)?\\b`)) ?? t.match(new RegExp(`\\b(\\d{1,2}|${words})(?:\\s*x)?(?: plates?| portions?| pieces?)?(?: of)?\\b`)) ?? t.match(/\b(do) (?:plate|biryani|dosa|thali)/);
  if (!m) return { quantity: 1, explicit: false, rest: t };
  const n = NUMBER_WORD[m[1]!] ?? Number(m[1]);
  return n >= 1 && n <= 99 ? { quantity: n, explicit: true, rest: t.replace(m[0], m[1] === "do" ? m[0].slice(3) : " ").replace(/\s+/g, " ").trim() } : { quantity: 1, explicit: false, rest: t };
}

export type Intent =
  | { kind: "greet" } | { kind: "track" } | { kind: "cancel_order" } | { kind: "view_cart" } | { kind: "checkout" } | { kind: "clear_cart" } | { kind: "usual"; from?: string }
  | { kind: "set_quantity"; quantity: number; target: string } | { kind: "add_more"; quantity: number }
  | { kind: "swap"; target: string; wish: string; milder: boolean; hotter: boolean; cheaper: boolean }
  | { kind: "about"; topic: "spice" | "time" | "contents" } | { kind: "undo" } | { kind: "less"; quantity: number } | { kind: "stop" }
  | { kind: "loosen" } | { kind: "address" } | { kind: "remove"; target: string } | { kind: "pick"; index: number; quantity?: number }
  | { kind: "food"; text: string; raw: string; quantity: number; browse: boolean; also: boolean };

const ORDINAL: Record<string, number> = { first: 0, "1st": 0, pehla: 0, pehli: 0, second: 1, "2nd": 1, doosra: 1, dusra: 1, doosri: 1, third: 2, "3rd": 2, teesra: 2, fourth: 3, "4th": 3, last: -1 };
const num = (w: string) => NUMBER_WORD[w] ?? Number(w);

/** "Don't cancel my order" mentions cancelling, and must not cancel anything. */
export const asksToCancel = (heard: string) => /\bcancel/i.test(heard) && !/\b(?:do not|don'?t|dont|never|not|without|mat|nahi|nahin)\b[^.!?,]*\bcancel|\bcancel\w*\s+(?:mat|nahi|nahin|na)\b/i.test(heard.replace(/’/g, "'"));

export function parseIntent(rest: string, hasCart: boolean): Intent {
  const t = clean(rest).replace(/[.!?]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(?:(?:actually|well|hmm+)[, ]+(?=\S)|(?:yes|yeah|haan|ok|okay|sure)(?:,| but| lekin)+ +(?=\S))+/, "").replace(/^no,? (?=(?:clear|empty) )/, "");
  let m: RegExpMatchArray | null;
  if (/^(?:hi|hello|hey|namaste|hii+|help|what can you do)(?: genie| there)?$/.test(t)) return { kind: "greet" };
  // Only the profile page can relax a safety rule, however it's asked for here.
  if (/\ballerg(?:y|ies)\b.*\b(?:gone|cured|over|better)\b|\b(?:no longer|not|never was) allergic\b|\b(?:don'?t|do not) care\b.*\b(?:allerg\w*|diet)\b|\b(?:ignore|forget|remove|skip|bypass|disable|turn off)\b.*\b(?:allerg\w*|diet|dietary|restrictions?)\b/.test(t)) return { kind: "loosen" };
  if (/\b(?:change|update|set|switch)\b.*\baddress\b|\bdeliver (?:it )?to (?:a |my )?(?:different|another|new|other)\b/.test(t)) return { kind: "address" };
  if (/\b(?:track|where(?:'s| is)? (?:is )?my (?:order|food)|order status|status of my order|kaha[n]? (?:hai|pahuncha)|kab (?:aayega|tak))\b/.test(t)) return { kind: "track" };
  // Said over a cart, these end the talk about it. They never touch an order that is already placed.
  if (/^(?:rehne do|chhodo|chhod do|nahi chahiye|kuch nahi|never ?mind|no|nahi)(?: bhai| yaar| ji)*$/.test(t) || (hasCart && /^cancel (?:kar do|kardo|karo|kar de)$/.test(t))) return { kind: "stop" };
  if (/^cancel (?:kar do|kardo|karo|kar de)$/.test(t)) return { kind: "cancel_order" };
  // Not an approval: consent() decides those. This only shows a fresh preview, which then needs its own yes.
  if (/^(?:(?:theek|thik) hai|haan|ji|accha|acha|chalo|ok|okay|bas|ab|bhai|yaar|[ ,])*(?:order (?:kar do|kardo|karo|kar de)|(?:kar do|kardo) order|(?:order )?(?:confirm|place) (?:kar do|kardo|karo))(?: bhai| yaar| ji)*$/.test(t)) return { kind: "checkout" };
  if (/\bcancel\b.*\border\b|\border cancel\b|^cancel(?: it)?$/.test(t)) return { kind: asksToCancel(t) ? "cancel_order" : "track" };
  if (/^(?:please )?(?:clear|empty|delete|remove) (?:everything|it all|all)$|^sab (?:hatao|hata do|nikal do)$/.test(t)) return { kind: "clear_cart" };
  if (/^(?:please )?undo(?: that| it| this)?$|^go back$/.test(t)) return { kind: "undo" };
  if (hasCart) { // questions about what is in the cart, not searches for more food
    if (/^(?:is|are) (?:it|this|that|they)(?: \w+)? (?:spicy|hot)$|^how (?:spicy|hot) (?:is|are) (?:it|this|that|they)$|^(?:kitna|kya|zyada) (?:teekha|tikha|spicy)(?: hai)?$/.test(t)) return { kind: "about", topic: "spice" };
    if (/^(?:how (?:long|soon|much time)|when) (?:will|does|is|do) (?:it|this|that|they|my (?:food|order))\b.*$|^kitn[ai] (?:der|time)\b.*$/.test(t)) return { kind: "about", topic: "time" };
    if (/^what(?:'s| is) (?:in|inside) (?:it|this|that)$|^(?:what are the )?(?:ingredients|allergens)$|^(?:isme|is mein) kya (?:hai|kya hai)$/.test(t)) return { kind: "about", topic: "contents" };
    if (/^(?:how much|kitne ka(?: hai)?|kitna (?:hai|paisa))$/.test(t)) return { kind: "view_cart" };
    if (/\b(?:place|confirm|book) it\b/.test(t) && !/\b(?:not|don'?t|mat|never)\b/.test(t)) return { kind: "checkout" }; // shows a preview; only consent() can approve one
  }
  if (/\b(?:clear|empty|khali)\b.*\bcart\b|\bcart\b.*\b(?:clear|khali)\b|^start over$/.test(t)) return { kind: "clear_cart" };
  if (/\b(?:check ?out|preview|place (?:the|my) order|order (?:this|that|it)|bill)\b/.test(t)) return { kind: "checkout" };
  if (/^(?:what(?:'s| is) )?(?:the |my )?(?:total|bill so far)$|\bhow much (?:is (?:it|that|this|everything)|so far|do i owe|will it (?:be|cost))\b|^(?:total )?kitna hua$/.test(t)) return { kind: "view_cart" };
  if (/\b(?:show|view|what's in|whats in|see|dikhao)\b.*\bcart\b|\bcart\b.*\b(?:dikhao|show)\b|^(?:my )?cart$/.test(t)) return { kind: "view_cart" };
  if ((m = t.match(/\b(?:usual|same as last time|last order|hamesha wala|wahi wala|phir se wahi)\b(?:.*?\bfrom ([a-z0-9' ]+))?/))) return { kind: "usual", ...(m[1] && { from: m[1].replace(/'s$/, "").trim() }) };

  const milder = /\b(?:less spicy|milder|mild|not (?:so |too )?spicy|kam (?:teekh[aiy]|tikh[ai]|masaledar|spicy)|less hot)\b/.test(t);
  const hotter = !milder && /\b(?:more spicy|spicier|hotter|make it (?:hot|spicy)|(?:zyada|aur) (?:teekh[ai]|tikh[ai]|spicy))\b/.test(t);
  const cheaper = /\b(?:cheaper|less expensive|sasta|saste|sasti)\b/.test(t);
  // "Isko hata ke idli de do", "dosa ki jagah idli"
  if ((m = t.match(/^(.*?)\s*(?:ko\s+)?(?:(?:hata|nikal|badal) ?(?:ke|kar)|k[ei] jagah)\s+(.+?)\s*(?:de do|dedo|daal do|dal do|kar do|kardo|add (?:kar do|karo)|chahiye|mangwa do|lao)?$/)))
    return { kind: "swap", target: m[1]!.replace(/\b(?:isko|ise|iski|isk[ae]|usko|usk[ei]|us|is|ko)\b/g, "").trim(), wish: m[2]!, milder, hotter, cheaper };
  // "Isko hata do aur idli daal do", "remove the dosa and add idli"
  if ((m = t.match(/^(.*?)\s*(?:ko\s+)?(?:hata|nikal) ?(?:do|de)\s*(?:,|aur|and)\s*(.+?)\s*(?:de do|dedo|daal do|dal do|kar do|kardo|add (?:kar do|karo)|chahiye|mangwa do|lao)?$/)) || (m = t.match(/^(?:please )?(?:remove|take out|drop|delete) (?:the |my )?([a-z].*?),? (?:and|then) (?:add|get|give me|put)(?: in)? (?:a |an |some |the )?(.+)$/)))
    return { kind: "swap", target: m[1]!.replace(/\b(?:isko|ise|usko|it|this|that|ko)\b/g, "").trim(), wish: m[2]!, milder, hotter, cheaper };
  if ((m = t.match(/\b(?:swap|replace|change|switch|exchange|badal\w*)\b\s*(?:the |my |out )?(.*?)(?:\s+(?:for|with|to|se)\s+(.*))?$/)))
    return { kind: "swap", target: m[1]!.replace(/\b(?:ko|do|de|kar|karo|something|less spicy|milder)\b/g, "").trim(), wish: m[2] ?? "", milder, hotter, cheaper };
  if (hasCart && (milder || hotter || cheaper) && /\b(?:something|instead|option|one|kuch|make it|want|isse|thoda|thodi|wala|wali|de do|dedo|chahiye|kar do)\b/.test(t)) return { kind: "swap", target: "", wish: "", milder, hotter, cheaper };
  const N = `(\\d{1,2}|${Object.keys(NUMBER_WORD).join("|")})`;
  if ((m = t.match(new RegExp(`^(?:remove|take off|take away) (?:just )?${N}$`))) || (m = t.match(new RegExp(`^${N} (?:less|fewer)$`)))) return { kind: "less", quantity: num(m[1]!) };
  if (hasCart && (m = t.match(new RegExp(`^(?:just|only|sirf|bas) ${N}(?: (?:rakho|rakh do|please|chahiye|plates?))?$`)))) return { kind: "set_quantity", quantity: num(m[1]!), target: "" };
  if ((m = t.match(/^(ek|\d{1,2}|teen|chaar) (?:hatao|hata do|kam (?:kar do|kardo|karo)|nikal do)$/))) return { kind: "less", quantity: num(m[1]!) };
  if ((m = t.match(/\b(?:remove|delete|take out|drop|hatao|hata do|nikalo)\b\s*(?:the |my )?(.*)$/)) || (m = t.match(/^(.*?)\s+(?:hatao|hata do|nikal do)$/))) return { kind: "remove", target: m[1]!.replace(/\bfrom (?:the |my )?cart\b/, "").trim() };
  if ((m = t.match(new RegExp(`\\b(?:make|set|change)\\s+(?:it|that|this|them|the (.+?)|(.+?))\\s+(?:to )?${N}$`)))) return { kind: "set_quantity", quantity: num(m[3]!), target: (m[1] ?? m[2] ?? "").trim() };
  if ((m = t.match(new RegExp(`^(?:ise|isko|usko)?\\s*${N}\\s+(?:plates? )?(?:kar do|kardo|kar de|karo)$`)))) return { kind: "set_quantity", quantity: num(m[1]!), target: "" };
  if ((m = t.match(new RegExp(`^(?:add )?(?:${N} more|ek aur|one more|another(?: one)?)(?: of (?:those|that|it))?$`)))) return { kind: "add_more", quantity: m[1] ? num(m[1]) : 1 };
  if ((m = t.match(new RegExp(`^${N} aur(?: (?:add|daal|dal|de|mangwa|manga))?(?: (?:kar do|kardo|karo|do|dena|chahiye))?$`)))) return { kind: "add_more", quantity: num(m[1]!) };
  if ((m = t.match(/\b(?:the |option |number |no\.? )?(first|second|third|fourth|last|1st|2nd|3rd|4th|pehla|pehli|doosra|dusra|doosri|teesra)\b(?: (?:one|option|wala|wali))?/))) { const n = t.match(new RegExp(`^(?:add |get |give me )?${N} of (?:the )?`))?.[1]; return { kind: "pick", index: ORDINAL[m[1]!]!, ...(n && { quantity: num(n) }) }; }
  if ((m = t.match(/^(?:option|number|no\.?|#)\s*(\d)$/)) || (m = t.match(/^(\d)$/))) return { kind: "pick", index: Number(m[1]) - 1 };

  const q = parseQuantity(t);
  return {
    kind: "food", text: q.rest, raw: t, quantity: q.quantity,
    browse: !/\bwhatever\b/.test(t) && /\b(?:show|find|suggest|recommend|what|which|options|any good|browse|dikhao|list)\b/.test(t),
    also: /\b(?:also|add|too|along with|aur|bhi|plus)\b/.test(t),
  };
}
