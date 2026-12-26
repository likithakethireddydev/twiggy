/**
 * Hindi voice input arrives in Devanagari. Every rule (allergens, limits, consent) reads Latin letters, so the script is turned
 * into the Hinglish people type before any rule sees it. Words that matter are listed; the rest are spelled out by sound.
 */
const WORDS: Record<string, string> = Object.fromEntries(`हाँ haan|हां haan|हा haan|जी ji|नहीं nahi|नही nahi|मत mat|ना na|ठीक theek|है hai|हैं hain|हूँ hoon|हूं hoon|कर kar|करो karo|करें karo|दो do|दे de|दीजिए do|दीजिये do|कीजिए karo|कन्फर्म confirm|कंफर्म confirm|ऑर्डर order|आर्डर order|कैंसिल cancel|कैंसल cancel|रद्द cancel|हटाओ hatao|हटा hata|बदलो badlo|जोड़ो add|ऐड add
कुछ kuch|मुझे mujhe|मेरा mera|मेरी meri|मेरे mere|चाहिए chahiye|चाहिये chahiye|खाना khana|खाने khane|भूख bhookh|हल्का halka|हलका halka|तीखा teekha|तीखी teekha|मसालेदार spicy|कम kam|ज्यादा zyada|मीठा meetha|मिठाई mithai|सस्ता sasta|अच्छा accha|जल्दी jaldi|अंदर andar|के ke|का ka|की ki|से se|में mein|और aur|या ya|वाला wala|वाली wali|पहला pehla|पहली pehla|दूसरा doosra|दूसरी doosra|तीसरा teesra|कार्ट cart|दिखाओ dikhao|कहाँ kahan|कहां kahan|बिना bina
एक ek|तीन teen|चार char|पांच paanch|पाँच paanch|छह chhe|छः chhe|सात saat|आठ aath|नौ nau|दस das|सौ hundred|रुपये rupaye|रुपए rupaye|रूपये rupaye|रुपया rupaye|मिनट minute|तक tak
एलर्जी allergy|एलर्जिक allergic|अलर्जी allergy|मूंगफली moongphali|मूँगफली moongphali|पीनट peanut|काजू kaju|बादाम badam|अखरोट walnut|पिस्ता pistachio|नट्स nuts|दूध doodh|डेयरी dairy|दही dahi|ग्लूटेन gluten|गेहूं wheat|गेहूँ wheat|मैदा maida|सोया soya|झींगा jhinga|झींगे jhinga|प्रॉन prawn|केकड़ा crab|अंडा anda|अंडे anda|अण्डा anda|शाकाहारी vegetarian|वेज veg|नॉनवेज nonveg|जैन jain
बिरयानी biryani|बिरियानी biryani|पनीर paneer|चिकन chicken|मटन mutton|मछली fish|फिश fish|डोसा dosa|इडली idli|सांभर sambar|सांबर sambar|वड़ा vada|वडा vada|पाव pav|भाजी bhaji|भटूरे bhature|छोले chole|दाल dal|मखनी makhani|मखानी makhani|बटर butter|नूडल्स noodles|हक्का hakka|मंचूरियन manchurian|शेजवान schezwan|फ्राइड fried|राइस rice|चावल chawal|उपमा upma|पुरी puri|पूरी puri|पानी pani|भेल bhel|थाली thali|गुलाब gulab|जामुन jamun|रसमलाई rasmalai|खिचड़ी khichdi|सलाद salad|डेज़र्ट dessert|डेजर्ट dessert|करी curry|रोल roll|परांठा paratha|पराठा paratha|आलू aloo|मैसूर mysore|मसाला masala|चिल्ली chilli|चाइनीज chinese|रोगन rogan|जोश josh`
  .split(/[|\n]/).map((p) => p.trim().split(" ") as [string, string]).map(([h, l]) => [norm(h), l]));
const CONS = Object.fromEntries("क k ख kh ग g घ gh ङ n च ch छ chh ज j झ jh ञ n ट t ठ th ड d ढ dh ण n त t थ th द d ध dh न n प p फ ph ब b भ bh म m य y र r ल l व v श sh ष sh स s ह h".split(" ").reduce<[string, string][]>((a, x, i, all) => (i % 2 ? a : [...a, [x, all[i + 1]!]]), []));
const VOWEL: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o" };
const SIGN: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ं": "n", "ँ": "n", "ः": "", "्": "", "़": "" };
/** One spelling for letters Unicode can write two ways, such as ड़. */
function norm(w: string) { return w.normalize("NFD").replaceAll("\u093c", "").normalize("NFC"); }
function spell(word: string) {
  const c = [...word]; let out = "";
  c.forEach((x, i) => {
    if (CONS[x]) { const next = c[i + 1]; out += CONS[x] + (next === undefined || (next in SIGN && !"ंँः".includes(next)) ? "" : "a"); }
    else out += VOWEL[x] ?? SIGN[x] ?? x;
  });
  return out;
}
export function romanise(text: string): string {
  if (!/[\u0900-\u097f]/.test(text)) return text;
  return text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[।॥]/g, ".").replace(/[\u0900-\u0963\u0970-\u097f]+/g, (w) => WORDS[norm(w)] ?? spell(norm(w)));
}
