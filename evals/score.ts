// Marks one reading against its answer key.
import { parseLength, parseWeight, plain } from "../src/lib/measure.ts";
import type { Answer } from "../src/lib/reader/answer.ts";
import type { Finding, Reading } from "../src/lib/types.ts";
import type { Truth } from "./cases.ts";

/**
 * right:   correct, including correctly saying "the email does not say".
 * flagged: not correct, but the app tells the person to look at it.
 * missed:  the email says it, but the app shows it as missing. The person sees an empty box.
 * wrong:   not correct, and nothing warns the person. This is the one that costs money.
 */
export type Mark = "right" | "flagged" | "missed" | "wrong";

export const WORD_FIELDS = ["contactName", "company", "phone", "pickup", "delivery", "readyDate", "cargo", "otherItems", "loading"] as const;
export const SIZE_FIELDS = ["lengthM", "widthM", "heightM", "weightKg"] as const;
export type Field = (typeof WORD_FIELDS)[number] | (typeof SIZE_FIELDS)[number] | "isQuoteRequest";

const wordsMatch = (value: string | null, truth: string[] | null) =>
  truth === null ? value === null : value !== null && truth.some((t) => plain(value).toLowerCase().replace(/\s+/g, " ").includes(t));
const sizeMatches = (value: number | null, truth: number | null) =>
  truth === null ? value === null : value !== null && Math.abs(value - truth) <= truth * 0.01;

function mark(finding: Finding<unknown>, right: boolean): Mark {
  if (right) return "right";
  if (finding.status === "check" || finding.status === "rejected") return "flagged";
  return finding.status === "missing" ? "missed" : "wrong";
}

export function scoreReading(reading: Reading, truth: Truth): Partial<Record<Field, Mark>> {
  const marks: Partial<Record<Field, Mark>> = { isQuoteRequest: reading.isQuoteRequest === truth.isQuoteRequest ? "right" : "wrong" };
  if (!truth.isQuoteRequest) return marks;
  for (const f of WORD_FIELDS) if (truth[f] !== undefined) marks[f] = mark(reading[f], wordsMatch(reading[f].value, truth[f]!));
  for (const f of SIZE_FIELDS) if (truth[f] !== undefined) marks[f] = mark(reading[f], sizeMatches(reading[f].value, truth[f]!));
  return marks;
}

/** What would happen with no source check: take the AI's word for everything. Counts wrong values nobody is warned about. */
export function wrongWithoutCheck(answer: Answer, truth: Truth): Field[] {
  if (!truth.isQuoteRequest) return [];
  const wrong: Field[] = [];
  for (const f of WORD_FIELDS) {
    const t = truth[f];
    if (t !== undefined && answer[f] !== null && !wordsMatch(answer[f], t)) wrong.push(f);
  }
  const sizes = { lengthM: answer.length, widthM: answer.width, heightM: answer.height, weightKg: answer.weight };
  for (const f of SIZE_FIELDS) {
    const said = sizes[f];
    if (said.written.trim() === "" || truth[f] === undefined) continue;
    const parsed = (f === "weightKg" ? parseWeight : parseLength)(said.written, said.unit === "not stated" ? null : said.unit);
    if (!sizeMatches(parsed.ok ? parsed.value : null, truth[f]!)) wrong.push(f);
  }
  return wrong;
}
