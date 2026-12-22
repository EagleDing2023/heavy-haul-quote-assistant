// What we ask the AI for. It may only COPY words from the email. It never converts, calculates or prices.
import { z } from "zod";

const words = (about: string) => z.string().nullable().describe(about);
/** Never null. Small models skip a whole size when null is allowed, so they leave "written" empty instead. */
const measure = (about: string, units: [string, ...string[]]) =>
  z.object({ quote: z.string(), written: z.string(), unit: z.enum(units) }).describe(about);

const LENGTHS: [string, ...string[]] = ["mm", "cm", "m", "ft", "in", "ft and in", "not stated"];
const WEIGHTS: [string, ...string[]] = ["kg", "lb", "tonne", "ton", "not stated"];

export const answerSchema = z.object({
  isQuoteRequest: z.boolean().describe("true only if the sender wants something moved or wants a price for moving it"),
  contactName: words("the sender's name"),
  company: words("the sender's company"),
  phone: words("the sender's phone number"),
  pickup: words("where the cargo is picked up"),
  delivery: words("where the cargo goes"),
  readyDate: words("any date or time for the move: when the cargo is ready, when it must arrive, or a season"),
  cargo: words("what the main cargo is"),
  pieces: words("how many of the main cargo"),
  length: measure("length of the main cargo", LENGTHS),
  width: measure("width or diameter of the main cargo", LENGTHS),
  height: measure("height of the main cargo", LENGTHS),
  weight: measure("weight of one piece of the main cargo", WEIGHTS),
  otherItems: words("other cargo to be moved in the same request, if any (not cranes or trucks)"),
  loading: words("who loads or unloads it and how, such as a crane, or driving it on"),
});
export type Answer = z.infer<typeof answerSchema>;

const { $schema: _unused, ...jsonSchema } = z.toJSONSchema(answerSchema);
export const ANSWER_JSON_SCHEMA = jsonSchema;

/** The same descriptions as plain text. Ollama enforces the shape of the answer but never shows the model what each part means. */
export const FIELD_GUIDE = [
  "Answer in JSON with these parts:",
  ...Object.entries(answerSchema.shape).map(([name, part]) => `- ${name}: ${part.description}`),
  'Each size and weight has three parts: "quote" is the line or sentence it comes from, copied exactly. "written" is only the number and its unit, copied exactly. "unit" is the unit the email uses. If the email does not give that size or weight, leave "quote" and "written" empty and use "not stated".',
  "For everything else, use null if the email does not say.",
].join("\n");
