// What the app saves, and the example data it starts with.
import { z } from "zod";
import examplePastJobs from "../../data/examplePastJobs.json" with { type: "json" };
import { EXAMPLE_SETTINGS } from "../../data/exampleSettings.ts";
import { SAMPLE_EMAILS } from "../../data/sampleEmails.ts";
import { newQuote } from "../quotes.ts";
import { pastJobSchema, quoteSchema, settingsSchema, type Quote } from "../types.ts";

export const appDataSchema = z.object({
  quotes: z.array(quoteSchema),
  settings: settingsSchema,
  pastJobs: z.array(pastJobSchema),
  /** True until a company loads its own past jobs. */
  usingExampleJobs: z.boolean(),
});
export type AppData = z.infer<typeof appDataSchema>;

export const SAMPLE_PREFIX = "sample-";

export function sampleQuotes(): Quote[] {
  return SAMPLE_EMAILS.map(({ id, ...email }) => newQuote(SAMPLE_PREFIX + id, email, new Date(email.receivedAt)));
}

export function exampleData(): AppData {
  return { quotes: sampleQuotes(), settings: EXAMPLE_SETTINGS, pastJobs: z.array(pastJobSchema).parse(examplePastJobs), usingExampleJobs: true };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Puts my changes on top of a colleague's newer data. Where we both changed the same thing, theirs wins, and "lost" names it. */
export function merge(base: AppData, mine: AppData, theirs: AppData): { data: AppData; lost: string[] } {
  const lost = new Set<string>();
  const pick = <T>(b: T, m: T, t: T, name: string): T => {
    if (same(b, t)) return m;
    if (!same(b, m) && !same(m, t)) lost.add(name);
    return t;
  };
  const records = <T extends { id: string }>(all: (data: AppData) => T[], name: (record: T) => string): T[] => {
    const [b, m, t] = [base, mine, theirs].map((data) => new Map(all(data).map((x) => [x.id, x]))) as [Map<string, T>, Map<string, T>, Map<string, T>];
    return [...new Map([...m, ...t])].map(([id, record]) => pick(b.get(id), m.get(id), t.get(id), name(record))).filter((x) => x !== undefined);
  };
  const usingExampleJobs = pick(base.usingExampleJobs, mine.usingExampleJobs, theirs.usingExampleJobs, "the past jobs");
  const data = {
    quotes: records((d) => d.quotes, (q) => `the quote \u201c${q.details.cargo || q.email.subject || "New quote"}\u201d`).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    // Made-up example jobs and a company's real jobs are never mixed.
    pastJobs: records((d) => (d.usingExampleJobs === usingExampleJobs ? d.pastJobs : []), () => "a past job").sort((a, b) => b.date.localeCompare(a.date)),
    settings: pick(base.settings, mine.settings, theirs.settings, "the rates"),
    usingExampleJobs,
  };
  return { data, lost: [...lost] };
}
