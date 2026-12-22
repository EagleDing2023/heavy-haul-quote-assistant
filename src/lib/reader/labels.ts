// A second pair of eyes, with no AI: finds every size the email labels itself, such as "4.3 m in diameter" or "Width: 12 ft",
// and every weight. If the email contradicts itself, or the AI picked a different number, a person is told.
import { plain } from "../measure.ts";

export type Kind = "length" | "width" | "height" | "weight";

const NUMBER = String.raw`\d(?:[\d,.]|\s(?=\d{3}(?!\d)))*`;
const SIZE_UNIT = String.raw`(?:millimet\w+|centimet\w+|met(?:re|er)s?|mm|cm|m|feet|foot|ft|inch(?:es)?|in|'|")(?![a-z])`;
const WEIGHT_UNIT = String.raw`(?:k\s?lbs?|kgs?|kilos?|kilograms?|lbs?|pounds?|kips?|metric tons?|short tons?|us tons?|tonnes?|tons?|t)(?![a-z])`;
const FEET_INCHES = String.raw`\d+\s*(?:'|ft|feet|foot)\s*-?\s*\d+(?:\.\d+)?\s*(?:"|''|in(?:ch(?:es)?)?\b)`;
const SIZE = String.raw`(?:${FEET_INCHES}|${NUMBER}(?:\s*${SIZE_UNIT})?)`;

// What follows a weight that isn't the cargo's: a "50 ton crane" lifts that much, a "600 ton stamping press" pushes that hard, and a "200 ton chiller" cools that much.
const LINKING = "and|or|with|by|the|an?|we|is|on|in|at|to|from|for";
const RATED = String.raw`(?:(?:\s|-)*(?:cranes?|forklifts?|trucks?|trailers?|lowboys?|capacity)|(?<=tons?|tonnes?|(?:\d|\s)t)(?:(?:\s|-)+(?!(?:${LINKING})\b)[a-z]+){0,2}(?:\s|-)+(?:press|chiller|crane|hoist|jack|winch|shear|brake|mou?ld|hvac|air condition|cooling tower))`;

/** A label and its number are always on the same line, so spaces in these patterns never match a line break. */
const sameLine = (pattern: string, flags = "") => new RegExp(pattern.replaceAll(String.raw`\s`, String.raw`[^\S\n]`), flags);

/** True for text that starts with what a machine can do, such as "200 ton chiller", not with what it weighs. */
export const startsWithRating = (text: string) => sameLine(`^${NUMBER}(?:\\s|-)*${WEIGHT_UNIT}${RATED}`).test(plain(text).toLowerCase());

// Words that come before the number, words that come after it, and the single letter used in lists.
const WORDS = {
  length: { before: "length|longueur", after: "long|length|in length|de long", letter: "l" },
  width: { before: "width|diameter|largeur|diamètre", after: "wide|width|in width|in diameter|diameter|de large", letter: "w" },
  height: { before: "height|hauteur", after: "high|tall|height|in height|de haut", letter: "h" },
};

/** Every size in the text that is clearly labelled as this kind, as written. For weight: every weight. */
export function labelledSizes(text: string, kind: Kind): string[] {
  const t = plain(text).toLowerCase().replace(/[*_]+/g, "");
  const patterns: string[] = [];
  if (kind === "weight") {
    patterns.push(String.raw`(?<![\d.,])(${NUMBER}\s*${WEIGHT_UNIT})(?!${RATED})`);
  } else {
    const { before, after, letter } = WORDS[kind];
    // "Width: 4.65 m", "Height is about 3.1 m", "Width (mm) ...... 4,650"
    patterns.push(String.raw`(?<![a-zà-ü])(?:${before})(?![a-zà-ü])[^\d\n,;x×]{0,40}?(?<!\d)(${SIZE})`);
    // "4.7 m wide", "4.3 m in diameter", "40ft width"
    patterns.push(String.raw`(?<![\d.,])(${SIZE})\s*-?(?:${after})(?![a-zà-ü])(?!\s*[:=])`);
    patterns.push(String.raw`(?<![a-z0-9'"])${letter}\s*[:=]?\s*(${SIZE})`); // "W 98 in"
    patterns.push(String.raw`(?<![\d.,])(${SIZE})\s*${letter}(?![a-z0-9'])`); // "5.4 m W"
  }
  const found = patterns.flatMap((p) => [...t.matchAll(sameLine(p, "g"))].map((m) => m[1]!.trim().replace(/[.,]$/, "")));
  return [...new Set(found)];
}
