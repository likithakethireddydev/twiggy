/** Words behind the passwords attackers try first. Compared after dropping digits and symbols, so "P@ssword123!" is caught too. */
const COMMON = new Set(("password passwort passw pssword passwd qwerty qwertyuiop qwertyui asdfgh asdfghjkl zxcvbnm iloveyou welcome admin administrator letmein sunshine princess football baseball "
  + "dragon monkey superman batman master shadow michael jennifer trustno whatever computer internet starwars cricket india bharat krishna ganesh twiggy genie abcdefgh abcdefg abcd abcabc abc "
  + "changeme secret default guest login user test testing testtest hello helloworld aaaaaaaa pass word").split(" "));
const UNLEET: Record<string, string> = { "@": "a", "$": "s", "0": "o", "3": "e", "!": "i" };

/** Length first, as NIST advises, then a refusal of the passwords that are guessed first. Returns what to tell the user, or null. */
export function passwordProblem(password: string, about: string[]): string | null {
  const lower = password.toLowerCase(), letters = lower.replace(/[^a-z]/g, ""), unleet = lower.replace(/[@$03!]/g, (c) => UNLEET[c]!).replace(/[^a-z]/g, "");
  if (new Set(lower).size < 4 || /^\d+$/.test(lower)) return "That password is too easy to guess. Mix in some words.";
  if (COMMON.has(letters) || COMMON.has(unleet) || COMMON.has(unleet.replace(/i+$/, ""))) return "That's one of the first passwords people try. Pick something less common.";
  if (about.some((a) => a.length >= 4 && lower.replace(/[\d\W_]+$/, "") === a.toLowerCase())) return "Don't use your own name or email as the password.";
  return null;
}
