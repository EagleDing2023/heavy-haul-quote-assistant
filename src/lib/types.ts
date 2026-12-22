// The shape of everything the app saves. Zod checks saved data and imported files against these shapes.
import { z } from "zod";

const positive = z.number().finite().positive();
const zeroOrMore = z.number().finite().nonnegative();
const cents = z.number().int().nonnegative();

export const cargoSchema = z.object({
  lengthM: positive.nullable(),
  widthM: positive.nullable(),
  heightM: positive.nullable(),
  weightKg: positive.nullable(),
});
export type Cargo = z.infer<typeof cargoSchema>;

export const trailerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  deckHeightM: zeroOrMore,
  deckLengthM: positive,
  /** Truck and trailer together, with no cargo. */
  emptyWeightKg: positive,
  /** Truck and trailer together. */
  totalLengthM: positive,
  /** Trailer behind the deck. A lowboy's wheels are there. Zero when the deck sits over the wheels. */
  behindDeckM: zeroOrMore,
  /** From the centre of the last axle to the back end of the trailer. */
  lastAxleToEndM: zeroOrMore,
  maxCargoKg: positive,
  isFlatbed: z.boolean(),
});
export type Trailer = z.infer<typeof trailerSchema>;

export const settingsSchema = z.object({
  companyName: z.string(),
  senderName: z.string(),
  quoteValidDays: z.number().int().positive(),
  /** Working days to wait before reminding staff to follow up. */
  followUpDays: z.number().int().positive(),
  rates: z.object({
    truckAndDriverPerHourCents: cents,
    dieselPerLitreCents: zeroOrMore,
    litresPer100Km: zeroOrMore,
    escortPerKmCents: cents,
    waitingPerHourCents: cents,
  }),
  loadedSpeedKmh: positive,
  emptySpeedKmh: positive,
  waitingHours: zeroOrMore,
  /** Profit as a share of the price: 0.2 is 20%. */
  margin: z.number().min(0).max(0.95),
  trailers: z.array(trailerSchema).min(1),
  /** True until someone saves their own rates. The app shows a warning while it is true. */
  usingExampleRates: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const pastJobSchema = z.object({
  id: z.string().min(1),
  date: z.string(),
  customer: z.string(),
  pickup: z.string(),
  delivery: z.string(),
  km: positive,
  lengthM: positive.nullable(),
  widthM: positive,
  heightM: positive.nullable(),
  weightKg: positive,
  priceCents: z.number().int().positive(),
  /** Lost quotes are kept, but not used to work out prices. */
  outcome: z.enum(["done", "lost"]),
});
export type PastJob = z.infer<typeof pastJobSchema>;

export const emailSchema = z.object({
  fromName: z.string(),
  fromEmail: z.string(),
  subject: z.string(),
  body: z.string(),
  receivedAt: z.string(),
  /** The email's own id, so a reply can join the same thread. Pasted emails have none. */
  messageId: z.string().nullable(),
});
export type Email = z.infer<typeof emailSchema>;

/**
 * found:    in the email, and the code could read it.
 * check:    used, but a person should confirm it. The note says why.
 * rejected: the AI gave something that is not in the email. It is not used.
 * missing:  the email does not say.
 */
export const findingStatus = z.enum(["found", "check", "rejected", "missing"]);
export type FindingStatus = z.infer<typeof findingStatus>;

/** Where in the email something was found, so it can be highlighted. */
export const placeSchema = z.object({ part: z.enum(["from", "subject", "body"]), start: z.number().int().nonnegative(), end: z.number().int().nonnegative() });
export type Place = z.infer<typeof placeSchema>;

const finding = <T extends z.ZodType>(value: T) =>
  z.object({ value: value.nullable(), place: placeSchema.nullable(), status: findingStatus, note: z.string().nullable() });

export const readingSchema = z.object({
  isQuoteRequest: z.boolean(),
  contactName: finding(z.string()),
  company: finding(z.string()),
  phone: finding(z.string()),
  pickup: finding(z.string()),
  delivery: finding(z.string()),
  readyDate: finding(z.string()),
  cargo: finding(z.string()),
  pieces: finding(z.string()),
  otherItems: finding(z.string()),
  loading: finding(z.string()),
  lengthM: finding(z.number()),
  widthM: finding(z.number()),
  heightM: finding(z.number()),
  weightKg: finding(z.number()),
  /** Text in the email that is aimed at an AI, not at a person. Null when there is none. */
  aimedAtAi: z.string().nullable(),
  /** Which AI read it, so nobody mistakes a recorded answer for a live one. */
  readBy: z.string(),
});
export type Reading = z.infer<typeof readingSchema>;
export type Finding<T> = { value: T | null; place: Place | null; status: FindingStatus; note: string | null };

export const detailsSchema = z.object({
  contactName: z.string(),
  company: z.string(),
  phone: z.string(),
  pickup: z.string(),
  delivery: z.string(),
  readyDate: z.string(),
  cargo: z.string(),
  loading: z.string(),
  size: cargoSchema,
});
export type Details = z.infer<typeof detailsSchema>;

/** Null means "work it out for me". A number means a person typed it in. */
export const pricingSchema = z.object({
  trailerId: z.string().nullable(),
  loadedKm: zeroOrMore.nullable(),
  emptyKm: zeroOrMore.nullable(),
  drivingHours: zeroOrMore.nullable(),
  waitingHours: zeroOrMore.nullable(),
  escorts: z.number().int().nonnegative().nullable(),
  permitCents: cents.nullable(),
  otherCents: cents,
  margin: z.number().min(0).max(0.95).nullable(),
  road: z.enum(["two-lane", "multi-lane"]),
  axlesWithinLimits: z.boolean().nullable(),
});
export type Pricing = z.infer<typeof pricingSchema>;

export const quoteStatus = z.enum(["new", "waiting", "sent", "won", "lost", "ignored"]);
export type QuoteStatus = z.infer<typeof quoteStatus>;

export const quoteSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: quoteStatus,
  followUpOn: z.string().nullable(),
  email: emailSchema,
  reading: readingSchema.nullable(),
  /** Names of the details a person has checked against the email. */
  confirmed: z.array(z.string()),
  details: detailsSchema,
  pricing: pricingSchema,
  /** Only a person can set this. */
  finalPriceCents: cents.nullable(),
  /** Set once a person edits a reply. `basedOn` is what the template said then, so an old price can't slip out later. */
  reply: z.object({ kind: z.enum(["ask", "price"]), subject: z.string(), body: z.string(), basedOn: z.string() }).nullable(),
});
export type Quote = z.infer<typeof quoteSchema>;

export const EMPTY_DETAILS: Details = {
  contactName: "", company: "", phone: "", pickup: "", delivery: "", readyDate: "", cargo: "", loading: "",
  size: { lengthM: null, widthM: null, heightM: null, weightKg: null },
};

export const EMPTY_PRICING: Pricing = {
  trailerId: null, loadedKm: null, emptyKm: null, drivingHours: null, waitingHours: null, escorts: null,
  permitCents: null, otherCents: 0, margin: null, road: "two-lane", axlesWithinLimits: null,
};
