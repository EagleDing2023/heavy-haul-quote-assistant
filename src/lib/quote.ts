// Puts everything together: cargo and trailer -> rules -> cost -> price -> comparison with past jobs.
// No AI in here. The same inputs always give the same answer.
import { addUpCost, formatCents, priceForMargin, type CostResult, type JobInputs } from "./cost.ts";
import { checkEscorts, checkPermit, type EscortResult, type LoadedVehicle, type PermitResult } from "./ontarioRules.ts";
import { comparePastJobs, type Comparison } from "./pastJobs.ts";
import { loadOnTrailer, suggestTrailer, trailerNotes, trailerProblems } from "./trailers.ts";
import type { Details, PastJob, Pricing, Settings, Trailer } from "./types.ts";

export interface QuoteResult {
  trailer: Trailer | null;
  /** True when the app picked the trailer, false when a person did. */
  trailerSuggested: boolean;
  loaded: LoadedVehicle;
  permit: PermitResult;
  escorts: EscortResult;
  /** The numbers actually used, after filling in what nobody typed. */
  used: JobInputs & { margin: number };
  cost: CostResult;
  /** Cost plus profit. A suggestion only: a person sets the final price. */
  priceCents: number | null;
  comparison: Comparison | null;
  /** What the customer still has to tell us. */
  ask: Ask[];
  /** True when a missing size could still change the price. */
  early: boolean;
  /** What is still needed to work out each answer. Empty once it is worked out. */
  needs: { fee: string[]; price: string[]; comparison: string[] };
  warnings: string[];
}

export interface Ask {
  what: string;
  why: string;
  /** False for things that help planning but do not change the price here. */
  neededForPrice: boolean;
}

export function whatToAsk(d: Details): Ask[] {
  const list: [unknown, Ask][] = [
    [d.pickup, { what: "Pickup address", why: "sets the distance and route", neededForPrice: true }],
    [d.delivery, { what: "Delivery address", why: "sets the distance and route", neededForPrice: true }],
    [d.size.lengthM, { what: "Length of the cargo", why: "decides the trailer and escorts", neededForPrice: true }],
    [d.size.widthM, { what: "Width of the cargo at its widest point", why: "decides the permit and escorts", neededForPrice: true }],
    [d.size.heightM, { what: "Height of the cargo at its tallest point", why: "decides the route and whether a height pole car is needed", neededForPrice: true }],
    [d.size.weightKg, { what: "Weight of the cargo", why: "decides the trailer and permit", neededForPrice: true }],
    [d.readyDate, { what: "Date the cargo is ready", why: "permits take several business days", neededForPrice: false }],
    [d.loading, { what: "Who loads and unloads, and with what equipment", why: "a crane is a separate cost", neededForPrice: false }],
  ];
  return list.filter(([value]) => value === null || value === "").map(([, ask]) => ask);
}

export function buildQuote(details: Details, pricing: Pricing, settings: Settings, pastJobs: PastJob[]): QuoteResult {
  const cargo = details.size;
  const picked = settings.trailers.find((t) => t.id === pricing.trailerId) ?? null;
  const trailer = picked ?? suggestTrailer(cargo, settings.trailers);
  const loaded = loadOnTrailer(cargo, trailer);
  const permit = checkPermit(loaded, pricing.loadedKm, pricing.axlesWithinLimits);
  const escorts = checkEscorts(loaded, pricing.road);

  const loadedKm = pricing.loadedKm;
  const emptyKm = pricing.emptyKm ?? loadedKm;
  const drivingHours =
    pricing.drivingHours ??
    (loadedKm === null || emptyKm === null ? null : Math.round((loadedKm / settings.loadedSpeedKmh + emptyKm / settings.emptySpeedKmh) * 10) / 10);
  const used = {
    loadedKm,
    emptyKm,
    drivingHours,
    waitingHours: pricing.waitingHours ?? settings.waitingHours,
    // When rules overlap, plan for the larger number of escorts and the larger fee.
    escorts: pricing.escorts ?? escorts.ifSeparate,
    permitCents: pricing.permitCents ?? permit.feeCents?.high ?? null,
    otherCents: pricing.otherCents,
    margin: pricing.margin ?? settings.margin,
  };
  const cost = addUpCost(used, settings.rates);
  const priceCents = cost.totalCents === null ? null : priceForMargin(cost.totalCents, used.margin);

  const comparison =
    loadedKm && cargo.widthM !== null && cargo.weightKg !== null
      ? comparePastJobs({ km: loadedKm, widthM: cargo.widthM, weightKg: cargo.weightKg }, pastJobs)
      : null;

  const only = (items: Record<string, boolean>) => Object.keys(items).filter((name) => items[name]);
  const noDistance = loadedKm === null;
  const feeNeeds = permit.feeCents ? [] : permit.overweight === "no" ? ["the size"] : only({ "the weight": loaded.grossKg === null, "the distance": noDistance });
  const needs = {
    fee: feeNeeds,
    price: priceCents !== null ? [] : [...new Set([...only({ "the distance": noDistance }), ...(used.permitCents === null ? feeNeeds : []), ...only({ "the number of escorts": used.escorts === null })])],
    comparison: comparison ? [] : only({ "the distance": !loadedKm, "the width": cargo.widthM === null, "the weight": cargo.weightKg === null }),
  };

  const ask = whatToAsk(details);
  const warnings = trailer ? [...trailerProblems(cargo, trailer), ...trailerNotes(cargo, trailer)] : [];
  if (cargo.weightKg !== null && trailer === null) warnings.push("No trailer in your list can carry this. Pick one, or add a bigger one under Rates.");
  if (leavesOntario(details.pickup) || leavesOntario(details.delivery)) {
    warnings.push("This route leaves Ontario. Permits and escorts for other provinces or states are not included.");
  }
  if (priceCents !== null && comparison?.status === "ready" && (priceCents < comparison.lowCents || priceCents > comparison.highCents)) {
    const side = priceCents < comparison.lowCents ? "below" : "above";
    warnings.push(
      `Your cost-based price (${formatCents(priceCents)}) is ${side} what jobs like this were charged before (${formatCents(comparison.lowCents)} to ${formatCents(comparison.highCents)}). Check for a missing cost or a wrong size.`,
    );
  }
  return {
    trailer, trailerSuggested: picked === null, loaded, permit, escorts, used, cost, priceCents, comparison, ask,
    early: ask.some((a) => a.neededForPrice), needs, warnings,
  };
}

const ELSEWHERE =
  /\b(quebec|québec|manitoba|saskatchewan|alberta|british columbia|new brunswick|nova scotia|newfoundland|prince edward island|yukon|nunavut|usa|u\.s\.a?|united states|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming)\b/i;
const ELSEWHERE_CODE =
  /[,(]\s*(QC|MB|SK|AB|BC|NB|NS|NL|PE|PEI|YT|NT|NU|AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/;

/** Looks for the name or short code of another province or state. "Ontario" or "ON" wins, as in "Washington, ON". */
export function leavesOntario(place: string): boolean {
  if (/\bontario\b/i.test(place) || /[,(\s]ON\b/.test(place)) return false;
  return ELSEWHERE.test(place) || ELSEWHERE_CODE.test(place);
}
