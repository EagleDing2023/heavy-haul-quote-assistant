// Checks every answer from the AI against the email. If the words are not there, the answer is not used.
import { parseLength, parseWeight, plain, type Parsed } from "../measure.ts";
import type { Email, Finding, Place, Reading } from "../types.ts";
import type { Answer } from "./answer.ts";
import { labelledSizes, startsWithRating, type Kind } from "./labels.ts";
import { textAimedAtAi } from "./trickCheck.ts";

/** Simplifies text for comparing, and remembers where each character came from so the email can be highlighted. */
function simplify(text: string): { simple: string; origin: number[] } {
  let simple = "";
  const origin: number[] = [];
  const chars = plain(text).toLowerCase();
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    // Skip the ">" marks that email programs add to older messages.
    if (c === ">" && /(^|\n)[> ]*$/.test(chars.slice(Math.max(0, i - 8), i))) continue;
    // Punctuation does not matter, except inside a number such as 4.7 or 60,000.
    if (/[.,;:]/.test(c) && !(/\d/.test(chars[i - 1] ?? "") && /\d/.test(chars[i + 1] ?? ""))) continue;
    if (/\s/.test(c)) {
      if (simple === "" || simple.endsWith(" ")) continue;
      simple += " ";
    } else simple += c;
    origin.push(i);
  }
  return { simple, origin };
}

/** Finds copied words in the email, ignoring capitals, line breaks and curly quotes. `within` limits the search to one place. */
export function findInEmail(email: Email, words: string, within?: Place): Place | null {
  const wanted = simplify(words).simple.trim();
  if (wanted === "") return null;
  for (const [part, whole] of [["body", email.body], ["subject", email.subject], ["from", email.fromName]] as const) {
    if (within && within.part !== part) continue;
    const { simple, origin } = simplify(within ? whole.slice(within.start, within.end) : whole);
    let at = simple.indexOf(wanted);
    while (at >= 0 && isPartOfMore(simple, at, wanted)) at = simple.indexOf(wanted, at + 1);
    if (at >= 0) return { part, start: origin[at]! + (within?.start ?? 0), end: origin[at + wanted.length - 1]! + 1 + (within?.start ?? 0) };
  }
  return null;
}

const joins = (a: string | undefined, b: string | undefined) =>
  a !== undefined && b !== undefined && ((/\p{L}/u.test(a) && /\p{L}/u.test(b)) || (/\d/.test(a) && /\d/.test(b)));

/** "1 m" must not match inside "11 mm" or "5.1 m". */
function isPartOfMore(text: string, at: number, wanted: string): boolean {
  const before = text[at - 1];
  const after = text[at + wanted.length];
  if (joins(before, wanted[0]) || joins(wanted.at(-1), after)) return true;
  const digit = (c: string | undefined) => c !== undefined && /\d/.test(c);
  const point = (c: string | undefined) => c === "." || c === ",";
  return (digit(wanted[0]) && point(before) && digit(text[at - 2])) || (digit(wanted.at(-1)) && point(after) && digit(text[at + wanted.length + 1]));
}

const nothing = (): Finding<never> => ({ value: null, place: null, status: "missing", note: null });
const isBlank = (text: string | null) => text === null || /^\s*(|null|none|n\/a|not (stated|provided|specified|mentioned|given))\s*$/i.test(text);

function rejected(said: string): Finding<never> {
  const short = said.length > 80 ? `${said.slice(0, 80)}…` : said;
  return { value: null, place: null, status: "rejected", note: `The AI answered "${short}", but the email does not say that.` };
}

/** Names, places, dates and phone numbers must be word for word. */
export function checkWords(email: Email, answer: string | null): Finding<string> {
  if (answer === null || isBlank(answer)) return nothing();
  const place = findInEmail(email, answer);
  if (place === null) return rejected(answer);
  const exact = textAt(email, place).replace(/\s*\n[>\s]*/g, " ").trim();
  return { value: exact, place, status: "found", note: null };
}

/** Descriptions may be reworded a little, but a person is told to check them. */
export function checkDescription(email: Email, answer: string | null): Finding<string> {
  const strict = checkWords(email, answer);
  if (strict.status !== "rejected" || answer === null) return strict;
  const known = new Set(wordsOf(`${email.subject} ${email.body}`));
  const said = wordsOf(answer);
  const share = said.filter((w) => known.has(w)).length / Math.max(1, said.length);
  if (share < 0.8) return strict;
  return { value: answer.trim(), place: null, status: "check", note: "These are not the email's exact words." };
}

const wordsOf = (text: string) => plain(text).toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

export function textAt(email: Email, { part, start, end }: Place): string {
  return (part === "body" ? email.body : part === "subject" ? email.subject : email.fromName).slice(start, end);
}

const LABELS = /\b(l|w|h|long|length|wide|width|high|height|tall|deep|depth|diameter|dia|longueur|largeur|hauteur|large|haut)\b/;
const UNLABELLED_LIST = /\d[\d.,'"/\s]*(?:ft|feet|in|m|cm|mm)?\s*(?:x|×|\*|by)\s*\d[\d.,'"/\s]*(?:ft|feet|in|m|cm|mm)?\s*(?:x|×|\*|by)\s*\d/;
const ROUGH = /(~|≈|\b(approx\w*|about|around|roughly|estimated|est|between|up to|no more than|at least|max\w*|environ|or so)\b)/;

const UNIT_SIGNS: Record<string, RegExp> = {
  mm: /(\d|\b)mm\b|millim/, cm: /(\d|\b)cm\b|centim/, m: /(\d|\b)m\b|met(er|re)s?\b|mètre/, ft: /'|(\d|\b)ft\b|\bfeet\b|\bfoot\b|pied/,
  in: /"|(\d|\b)in\b|inch|pouce/, "ft and in": /'|(\d|\b)ft\b|feet|foot/, kg: /(\d|\b)kgs?\b|kilo/, lb: /(\d|\b)lbs?\b|pound|#|livre/,
  tonne: /(\d|\b)t\b|tonne|metric ton/, ton: /(\d|\b)t\b|\btons?\b/,
};

type Measure = Answer["length"];

function checkMeasure(
  email: Email,
  answer: Measure,
  kind: Kind,
  limits: { low: number; high: number },
): Finding<number> {
  const parse: (text: string, unit: string | null) => Parsed = kind === "weight" ? parseWeight : parseLength;
  if (isBlank(answer.written)) return nothing();
  const { written, unit } = answer;
  // The line it points to must exist, and must contain the number. If the line is wrong but the number is real, use the number's own place.
  const quotePlace = findInEmail(email, answer.quote);
  const line = quotePlace ? textAt(email, quotePlace) : null;
  const numberInLine = line !== null && contains(line, written);
  const numberPlace = numberInLine ? quotePlace : findInEmail(email, written);
  if (numberPlace === null) return rejected(written);
  const source = numberInLine ? line! : lineAround(email, numberPlace);

  const besideIt = unitBeside(source, written);
  const usualUnit = unit === "not stated" ? null : unit;
  const parsed = parse(besideIt ? `${written} ${besideIt}` : written, usualUnit);
  const place = (numberInLine ? findInEmail(email, written, quotePlace!) : null) ?? numberPlace;
  if (!parsed.ok) return { value: null, place, status: "check", note: `${parsed.reason}. Please type it in.` };

  const notes: string[] = [];
  if (parsed.warning) notes.push(parsed.warning);
  const simpleSource = plain(source).toLowerCase();
  if (kind === "weight" && startsWithRating(simpleSource.slice(simpleSource.indexOf(plain(written).toLowerCase().trim())))) notes.push("This is probably what the machine can do, not what it weighs. Ask the customer.");
  const unitShown = unit === "not stated" || besideIt !== null || UNIT_SIGNS[unit]?.test(plain(written).toLowerCase()) || UNIT_SIGNS[unit]?.test(simpleSource);
  if (!unitShown && !UNIT_SIGNS[unit]?.test(plain(email.body).toLowerCase())) notes.push(`The email does not give a unit. The AI assumed ${unit}.`);
  if (UNLABELLED_LIST.test(simpleSource) && !LABELS.test(simpleSource)) notes.push("The email does not say which size is which. This assumes length x width x height.");
  if (isRough(simpleSource, plain(written).toLowerCase())) notes.push("The email says this is approximate.");
  const others = labelledSizes(`${email.subject}\n${email.body}`, kind).filter((size) => {
    const other = parse(size, usualUnit);
    return other.ok && Math.abs(other.value - parsed.value) > parsed.value * 0.015;
  });
  if (others.length) {
    const list = others.slice(0, 3).join(" and ");
    notes.push(kind === "weight" ? `The email also mentions ${list}. Check which weight is right.` : `The email also gives the ${kind} as ${list}. Check which is right.`);
  }
  if (parsed.value < limits.low || parsed.value > limits.high) notes.push("This looks unusual for a heavy load.");
  return { value: parsed.value, place, status: notes.length ? "check" : "found", note: notes.join(" ") || null };
}

/** Like findInEmail, but also ignores spaces, because "8.2m" and "8.2 m" are the same number. */
function contains(line: string, written: string): boolean {
  const squash = (text: string) => plain(text).toLowerCase().replace(/\s+/g, "");
  const [a, b] = [squash(line), squash(written)];
  let at = a.indexOf(b);
  while (at >= 0 && isPartOfMore(a, at, b) && /\d/.test(b[0]!)) at = a.indexOf(b, at + 1);
  return at >= 0;
}

function lineAround(email: Email, { part, start, end }: Place): string {
  const text = part === "body" ? email.body : part === "subject" ? email.subject : email.fromName;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const to = text.indexOf("\n", end);
  return text.slice(from, to < 0 ? undefined : to);
}

/** Reads the unit written right after the number, so "35 ton" is not turned into metric tonnes by the AI. */
function unitBeside(line: string, written: string): string | null {
  if (/[a-z'"#]\s*\.?$/i.test(plain(written).trim())) return null;
  const s = plain(line).toLowerCase();
  const at = s.indexOf(plain(written).toLowerCase().trim());
  if (at < 0) return null;
  const after = s.slice(at + written.trim().length).match(/^\s*(metric tons?|short tons?|millimet(?:er|re)s?|centimet(?:er|re)s?|met(?:er|re)s?|mm|cm|m|feet|foot|ft|inch(?:es)?|in|'|"|kgs?|lbs?|pounds?|kips?|tonnes?|tons?|t)(?![a-z'"])/);
  return after ? after[1]! : null;
}

function isRough(line: string, written: string): boolean {
  const at = line.indexOf(written.trim());
  return at >= 0 && ROUGH.test(line.slice(Math.max(0, at - 28), at) + " " + line.slice(at + written.length, at + written.length + 10));
}

const SIZE = { low: 0.2, high: 12 };

export function checkAnswer(email: Email, a: Answer, readBy: string): Reading {
  const aimedAtAi = textAimedAtAi(email);
  const reading: Reading = {
    // An email that tries to steer the AI is never filed away. A person must see it.
    isQuoteRequest: a.isQuoteRequest || aimedAtAi !== null,
    contactName: checkWords(email, a.contactName),
    company: checkWords(email, a.company),
    phone: checkWords(email, a.phone),
    pickup: checkWords(email, a.pickup),
    delivery: checkWords(email, a.delivery),
    readyDate: checkWords(email, a.readyDate),
    cargo: checkDescription(email, a.cargo),
    pieces: checkWords(email, a.pieces),
    otherItems: checkDescription(email, a.otherItems),
    loading: checkDescription(email, a.loading),
    lengthM: checkMeasure(email, a.length, "length", { low: 0.5, high: 80 }),
    widthM: checkMeasure(email, a.width, "width", SIZE),
    heightM: checkMeasure(email, a.height, "height", SIZE),
    weightKg: checkMeasure(email, a.weight, "weight", { low: 500, high: 1_000_000 }),
    aimedAtAi,
    readBy,
  };
  if (aimedAtAi !== null) {
    for (const part of Object.values(reading)) {
      if (part === null || typeof part !== "object") continue;
      const warning = "This email tries to give orders to an AI. Compare this with the email yourself.";
      if (part.status === "found" || part.status === "check") Object.assign(part, { status: "check", note: part.note ? `${part.note} ${warning}` : warning });
      if (part.status === "missing") Object.assign(part, { status: "check", note: "The AI found nothing here, but this email tries to give it orders. Check the email yourself." });
    }
  }
  return reading;
}
