// Compares a new job with past ones: "what have we charged for jobs like this?"
import { fitLine, hideOneCheck, leverage, predictNext, type Fit } from "./stats.ts";
import type { PastJob } from "./types.ts";

export const FEWEST_JOBS = 15;
/** The range should hold 8 out of 10 jobs. */
export const COVERAGE = 0.8;

export interface NewJob {
  km: number;
  widthM: number;
  weightKg: number;
}

export interface SimilarJob {
  job: PastJob;
  /** 0 means identical. 0.1 means the differences would change the price by about 10%. */
  distance: number;
}

export type Comparison =
  | { status: "not enough"; reason: string }
  | { status: "ready"; lowCents: number; middleCents: number; highCents: number; similar: SimilarJob[]; jobsUsed: number };

interface Model {
  jobs: PastJob[];
  fit: Fit;
  toRow: (job: NewJob) => number[];
}

const NUMBERS: { name: string; more: string; less: string; of: (j: NewJob) => number }[] = [
  { name: "distance", more: "longer", less: "shorter", of: (j) => Math.log(j.km) },
  { name: "weight", more: "heavier", less: "lighter", of: (j) => Math.log(j.weightKg) },
  { name: "width", more: "wider", less: "narrower", of: (j) => j.widthM },
];

const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Uses logs because a 10% change matters about the same on a $2,000 job and a $40,000 job. */
function buildModel(all: PastJob[]): Model | null {
  const jobs = all.filter((j) => j.outcome === "done");
  if (jobs.length < FEWEST_JOBS) return null;
  const scale = NUMBERS.map(({ of }) => {
    const xs = jobs.map(of);
    const mean = average(xs);
    return { mean, sd: Math.sqrt(average(xs.map((x) => (x - mean) ** 2))) };
  });
  if (scale.some(({ sd }) => sd < 1e-9)) return null;
  const toRow = (job: NewJob) => [1, ...NUMBERS.map(({ of }, i) => (of(job) - scale[i]!.mean) / scale[i]!.sd)];
  const fit = fitLine(jobs.map(toRow), jobs.map((j) => Math.log(j.priceCents)));
  return fit === null ? null : { jobs, fit, toRow };
}

export function comparePastJobs(job: NewJob, all: PastJob[]): Comparison {
  const done = all.filter((j) => j.outcome === "done").length;
  if (done < FEWEST_JOBS) {
    return { status: "not enough", reason: `Needs at least ${FEWEST_JOBS} finished jobs. You have ${done}.` };
  }
  const model = buildModel(all);
  if (model === null) return { status: "not enough", reason: "Your past jobs are too alike to learn from." };

  for (const { name, more, less, of } of NUMBERS) {
    const xs = model.jobs.map(of);
    const side = of(job) > Math.max(...xs) ? more : of(job) < Math.min(...xs) ? less : null;
    if (side) return { status: "not enough", reason: `This job is ${side} than every past job, so its ${name} can't be compared.` };
  }
  const row = model.toRow(job);
  if (leverage(model.fit.inverse, row) > Math.max(...model.fit.leverages)) {
    return { status: "not enough", reason: "No past job has a similar mix of distance, weight and width." };
  }

  const range = predictNext(model.fit, row, COVERAGE);
  // Each difference counts by how much it moves the price. Otherwise a short trip could look "similar" to a long one.
  const effect = model.fit.coefficients;
  const similar = model.jobs
    .map((past) => ({ job: past, distance: Math.hypot(...model.toRow(past).map((x, i) => (x - row[i]!) * effect[i]!)) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5);
  return {
    status: "ready",
    lowCents: Math.round(Math.exp(range.low)),
    middleCents: Math.round(Math.exp(range.middle)),
    highCents: Math.round(Math.exp(range.high)),
    similar,
    jobsUsed: model.jobs.length,
  };
}

export interface MethodCheck {
  jobs: number;
  /** Half of the guesses were closer than this. 0.12 means 12%. */
  typicalMiss: number;
  /** How many real prices landed inside the range. About 8 in 10 is the goal. */
  inside: number;
}

/** Hides each past job in turn, guesses its price from the others, and reports how close the guesses were. */
export function checkMethod(all: PastJob[]): MethodCheck | null {
  const model = buildModel(all);
  if (model === null) return null;
  const results = hideOneCheck(model.fit, COVERAGE);
  const misses = results.map((r) => Math.abs(Math.exp(-r.error) - 1)).sort((a, b) => a - b);
  const mid = Math.floor(misses.length / 2);
  return {
    jobs: misses.length,
    typicalMiss: misses.length % 2 ? misses[mid]! : (misses[mid - 1]! + misses[mid]!) / 2,
    inside: results.filter((r) => r.inside).length,
  };
}

const REGION = "canada|usa|on|ont|ontario|qc|pq|quebec|québec|mb|manitoba|sk|saskatchewan|ab|alberta|bc|nb|ns|pe|pei|nl|[a-z][0-9][a-z] ?[0-9][a-z][0-9]";
const ONLY_REGION = new RegExp(`^(${REGION}| )+$`, "i");
const REGION_AT_END = new RegExp(`( +(${REGION}))+$`, "i");

/** "12 Main St, Hamilton, ON L8H 3Y2" and "Hamilton ON" are both "hamilton". */
function cityOf(place: string): string {
  const parts = place.split(",").map((p) => p.trim()).filter((p, i) => p !== "" && (i === 0 || !ONLY_REGION.test(p)));
  return (parts.at(-1) ?? "").replace(REGION_AT_END, "").toLowerCase();
}

export interface KnownDistance {
  km: number;
  /** How many past jobs were on this route. */
  jobs: number;
}

/** Looks for past jobs on the same route, in either direction. Null when they disagree: a wrong distance would change the whole price. */
export function knownDistance(pickup: string, delivery: string, jobs: PastJob[]): KnownDistance | null {
  const mentions = (place: string, city: string) =>
    city.length > 2 && new RegExp(`(^|[^\\p{L}])${city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(place);
  const matches = (j: PastJob) => {
    const [from, to] = [cityOf(j.pickup), cityOf(j.delivery)];
    return (mentions(pickup, from) && mentions(delivery, to)) || (mentions(pickup, to) && mentions(delivery, from));
  };
  const found = jobs.filter(matches).map((j) => j.km).sort((a, b) => a - b);
  if (found.length === 0) return null;
  const middle = found[Math.floor((found.length - 1) / 2)]!;
  const agree = found.filter((km) => Math.abs(km - middle) <= middle * 0.1).length;
  return agree >= found.length * 0.75 ? { km: Math.round(middle), jobs: found.length } : null;
}
