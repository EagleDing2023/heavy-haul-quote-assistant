// Everything that happens to a quote after the email arrives: filling in the form, what still needs a person, follow-ups.
import { knownDistance } from "./pastJobs.ts";
import type { QuoteResult } from "./quote.ts";
import { EMPTY_DETAILS, EMPTY_PRICING, type Details, type Email, type PastJob, type Quote, type Reading } from "./types.ts";

export const SIZE_KEYS = ["lengthM", "widthM", "heightM", "weightKg"] as const;
export const WORD_KEYS = ["cargo", "pickup", "delivery", "readyDate", "loading", "contactName", "company", "phone"] as const;
export type SizeKey = (typeof SIZE_KEYS)[number];
export type WordKey = (typeof WORD_KEYS)[number];
export type DetailKey = SizeKey | WordKey;

export const DETAIL_NAMES: Record<DetailKey, string> = {
  cargo: "Cargo", pickup: "Pickup", delivery: "Delivery", readyDate: "Ready date", loading: "Loading", contactName: "Contact", company: "Company",
  phone: "Phone", lengthM: "Length", widthM: "Width", heightM: "Height", weightKg: "Weight",
};

/** A wrong value here changes the price, so these must be settled before a price can go out. */
const PRICE_KEYS: DetailKey[] = ["pickup", "delivery", ...SIZE_KEYS];

export function newQuote(id: string, email: Email, now: Date): Quote {
  return {
    id, createdAt: now.toISOString(), updatedAt: now.toISOString(), status: "new", followUpOn: null, email, reading: null, confirmed: [],
    details: { ...EMPTY_DETAILS, contactName: email.fromName }, pricing: EMPTY_PRICING, finalPriceCents: null, reply: null,
  };
}

/** Copies the checked answers into the form. What a person typed always wins, also when they typed it while the AI was still reading. */
export function applyReading(quote: Quote, reading: Reading, pastJobs: PastJob[]): Quote {
  const typed = (key: DetailKey) => detailState(quote, key) === "typed";
  const word = (key: WordKey) => (typed(key) ? quote.details[key] : (reading[key].value ?? ""));
  const size = (key: SizeKey) => (typed(key) ? quote.details.size[key] : reading[key].value);
  const details: Details = {
    contactName: word("contactName") || quote.email.fromName, company: word("company"), phone: word("phone"),
    pickup: word("pickup"), delivery: word("delivery"), readyDate: word("readyDate"), cargo: word("cargo"), loading: word("loading"),
    size: { lengthM: size("lengthM"), widthM: size("widthM"), heightM: size("heightM"), weightKg: size("weightKg") },
  };
  const known = ({ pickup, delivery }: Details) => knownDistance(pickup, delivery, pastJobs)?.km ?? null;
  const { loadedKm } = quote.pricing;
  // A distance that didn't come from the past jobs was typed in.
  const pricing = { ...quote.pricing, loadedKm: loadedKm === null || loadedKm === known(quote.details) ? known(details) : loadedKm };
  return { ...quote, reading, details, confirmed: [], pricing, finalPriceCents: null, reply: null };
}

export const detailValue = (details: Details, key: DetailKey): string | number | null =>
  (SIZE_KEYS as readonly string[]).includes(key) ? details.size[key as SizeKey] : details[key as WordKey];

export type DetailState =
  | "empty" // nobody knows
  | "found" // copied from the email, nothing suspicious
  | "check" // a person must look
  | "confirmed" // a person looked and agreed
  | "typed"; // a person typed it in

export function detailState(quote: Quote, key: DetailKey): DetailState {
  const value = detailValue(quote.details, key);
  const found = quote.reading?.[key] ?? null;
  const same = found !== null && (found.value ?? (typeof value === "string" ? "" : null)) === value;
  if (quote.confirmed.includes(key)) return value === null || value === "" ? "empty" : "confirmed";
  if (found && same && (found.status === "check" || found.status === "rejected")) return "check";
  if (value === null || value === "") return "empty";
  if (found && same) return "found";
  // The sender's name comes from the email's header, so nobody typed it.
  return key === "contactName" && value === quote.email.fromName ? "found" : "typed";
}

export const thingsToCheck = (quote: Quote): DetailKey[] => PRICE_KEYS.filter((k) => detailState(quote, k) === "check");

/** The price covers one piece of cargo on one truck. Says so when the email asks for more. */
export function moreThanOneLoad(reading: Reading | null): string | null {
  if (reading === null) return null;
  const pieces = reading.pieces.value?.trim() ?? "";
  if (pieces && !/^(?:x?\s*1(?!\d|[.,]\d)|(?:one|an?|une?|single)\b)/i.test(pieces)) return `The email mentions ${pieces} pieces. This price is for one piece on one truck.`;
  if (reading.otherItems.value) return `The email also asks about: ${reading.otherItems.value}. This price is only for the main cargo.`;
  return null;
}

/** An older open quote from the same person. This email may be the answer to a question about it. */
export function earlierQuote(quote: Quote, all: Quote[]): Quote | null {
  const sender = quote.email.fromEmail.trim().toLowerCase();
  if (sender === "" || quote.status !== "new") return null;
  return all.find((q) => q.id !== quote.id && q.email.fromEmail.trim().toLowerCase() === sender && (q.status === "waiting" || q.status === "sent") && q.email.receivedAt < quote.email.receivedAt) ?? null;
}

export type NextStep = "read" | "check" | "ask" | "distance" | "price" | "reply" | "follow up" | "done";

/** The one thing to do next, so nobody has to work it out. */
export function nextStep(quote: Quote, result: QuoteResult): NextStep {
  if (quote.status === "won" || quote.status === "lost" || quote.status === "ignored") return "done";
  if (quote.status === "sent" || quote.status === "waiting") return "follow up";
  if (quote.reading === null && quote.details.cargo === "" && quote.details.size.weightKg === null) return "read";
  if (thingsToCheck(quote).length > 0) return "check";
  if (result.early) return "ask";
  if (quote.finalPriceCents !== null) return "reply";
  return quote.pricing.loadedKm === null ? "distance" : "price";
}

/** Skips Saturdays and Sundays. Returns a date such as 2026-12-24. */
export function addWorkingDays(from: Date, days: number): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let left = days; left > 0; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) left--;
  }
  return isoDay(date);
}

/** The local date, not the UTC one, which can already be tomorrow in the evening. */
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export const needsFollowUp = (quote: Quote, today: string): boolean =>
  (quote.status === "waiting" || quote.status === "sent") && quote.followUpOn !== null && quote.followUpOn <= today;

/** A won quote becomes a past job, so the next comparison learns from it. Null when something needed is missing. */
export function toPastJob(quote: Quote, today: string): PastJob | null {
  const { size, pickup, delivery, company, contactName } = quote.details;
  const km = quote.pricing.loadedKm;
  if (!km || size.widthM === null || size.weightKg === null || !quote.finalPriceCents) return null;
  return {
    id: `quote-${quote.id}`, date: today, customer: company || contactName, pickup, delivery, km, lengthM: size.lengthM, widthM: size.widthM,
    heightM: size.heightM, weightKg: size.weightKg, priceCents: quote.finalPriceCents, outcome: quote.status === "lost" ? "lost" : "done",
  };
}

/** Splits the email into pieces so each found detail can be highlighted. */
export interface Piece {
  text: string;
  keys: DetailKey[];
}
export function highlight(email: Email, reading: Reading | null): Piece[] {
  const marks = reading === null ? [] : [...SIZE_KEYS, ...WORD_KEYS].flatMap((key) => {
    const place = reading[key].place;
    return place?.part === "body" ? [{ key, start: place.start, end: place.end }] : [];
  });
  const cuts = [...new Set([0, email.body.length, ...marks.flatMap((m) => [m.start, m.end])])].filter((c) => c <= email.body.length).sort((a, b) => a - b);
  return cuts.slice(0, -1).map((start, i) => {
    const end = cuts[i + 1]!;
    return { text: email.body.slice(start, end), keys: marks.filter((m) => m.start <= start && m.end >= end).map((m) => m.key) };
  });
}
