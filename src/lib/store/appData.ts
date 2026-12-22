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
