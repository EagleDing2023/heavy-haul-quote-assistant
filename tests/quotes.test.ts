import { describe, expect, it } from "vitest";
import recorded from "../src/data/recordedAnswers.json" with { type: "json" };
import { EXAMPLE_SETTINGS } from "../src/data/exampleSettings.ts";
import { buildQuote } from "../src/lib/quote.ts";
import { addWorkingDays, applyReading, detailState, earlierQuote, highlight, isoDay, moreThanOneLoad, needsFollowUp, newQuote, nextStep, thingsToCheck, toPastJob } from "../src/lib/quotes.ts";
import { answerSchema } from "../src/lib/reader/answer.ts";
import { checkAnswer } from "../src/lib/reader/sourceCheck.ts";
import { writeReply } from "../src/lib/reply.ts";
import { exampleData, sampleQuotes } from "../src/lib/store/appData.ts";
import { quoteSchema, type Quote } from "../src/lib/types.ts";

const { pastJobs } = exampleData();
const sample = (id: string) => sampleQuotes().find((q) => q.id === `sample-${id}`)!;
/** A sample quote after the AI's recorded answer was checked and filled in. */
function read(id: string): Quote {
  const quote = sample(id);
  return applyReading(quote, checkAnswer(quote.email, answerSchema.parse((recorded as Record<string, unknown>)[id]), "test"), pastJobs);
}
const priced = (q: Quote) => buildQuote(q.details, q.pricing, EXAMPLE_SETTINGS, pastJobs);
const withSize = (q: Quote, size: Partial<Quote["details"]["size"]>): Quote => ({ ...q, details: { ...q.details, size: { ...q.details.size, ...size } } });

describe("filling in the form", () => {
  it("fills everything the email says, and finds the distance of a known route", () => {
    const q = read("transformer");
    expect(q.details).toMatchObject({ cargo: "transformer", contactName: "Dana Whitlock", company: "Pellworth Power", size: { lengthM: 8.2, widthM: 4.7, heightM: null, weightKg: 60_000 } });
    expect(q.pricing.loadedKm).toBe(450);
    expect(quoteSchema.safeParse(q).success).toBe(true);
  });
  it("reading again starts clean, so an old price can't survive new facts", () => {
    const q: Quote = { ...read("transformer"), finalPriceCents: 700_000, confirmed: ["widthM"], reply: { kind: "price", subject: "", body: "old", basedOn: "" } };
    expect(applyReading(q, q.reading!, pastJobs)).toMatchObject({ finalPriceCents: null, confirmed: [], reply: null });
  });
  it("never overwrites what a person typed while the AI was reading", () => {
    const before = sample("transformer");
    const reading = read("transformer").reading!;
    const typed: Quote = { ...before, details: { ...before.details, cargo: "old transformer", size: { ...before.details.size, widthM: 4.9, heightM: 3.4 } }, pricing: { ...before.pricing, loadedKm: 470, escorts: 3 } };
    const q = applyReading(typed, reading, pastJobs);
    expect(q.details).toMatchObject({ cargo: "old transformer", company: "Pellworth Power", size: { lengthM: 8.2, widthM: 4.9, heightM: 3.4, weightKg: 60_000 } });
    expect(q.pricing).toMatchObject({ loadedKm: 470, escorts: 3 });
    expect(["cargo", "widthM", "heightM", "lengthM"].map((k) => detailState(q, k as "cargo"))).toEqual(["typed", "typed", "typed", "found"]);
  });
  it("reading again replaces the AI's own old answers, but not what a person corrected", () => {
    const first = read("transformer");
    const corrected: Quote = { ...first, details: { ...first.details, delivery: "Timmins, ON", size: { ...first.details.size, heightM: 3.4 } } };
    const second = { ...first.reading!, lengthM: { ...first.reading!.lengthM, value: 8.6 }, cargo: { ...first.reading!.cargo, value: "power transformer" } };
    const q = applyReading(corrected, second, pastJobs);
    expect(q.details).toMatchObject({ cargo: "power transformer", delivery: "Timmins, ON", size: { lengthM: 8.6, widthM: 4.7, heightM: 3.4 } });
  });
  it("fills in the distance of a known route, also when a person typed the route", () => {
    const before = sample("transformer");
    const typed: Quote = { ...before, details: { ...before.details, pickup: "Hamilton, ON", delivery: "Sudbury, ON" } };
    expect(applyReading(typed, read("transformer").reading!, pastJobs).pricing.loadedKm).toBe(450);
  });
  it("every sample email's answer passes the checks and gives a quote that can be saved", () => {
    for (const { id } of sampleQuotes()) expect(quoteSchema.safeParse(read(id.slice(7))).success, id).toBe(true);
  });
});

describe("what a person must still do", () => {
  it("shows where each value came from", () => {
    let q = read("transformer");
    expect(detailState(q, "widthM")).toBe("found");
    expect(detailState(q, "heightM")).toBe("empty");
    q = withSize(q, { heightM: 3.9 });
    expect(detailState(q, "heightM")).toBe("typed");
  });
  it("asks a person to settle a contradiction, and accepts their answer", () => {
    const q = read("tank");
    const check = thingsToCheck(q);
    expect(check.length).toBeGreaterThan(0);
    expect(nextStep(q, priced(q))).toBe("check");
    const settled = { ...q, confirmed: check };
    expect(thingsToCheck(settled)).toEqual([]);
    expect(detailState(settled, check[0]!)).toBe("confirmed");
  });
  it("typing a new value also settles it", () => {
    const q = read("tank");
    expect(detailState(withSize(q, { widthM: 4.44 }), "widthM")).toBe("typed");
  });
  it("walks from reading to follow-up in order", () => {
    const fresh = sample("transformer");
    expect(nextStep(fresh, priced(fresh))).toBe("read");
    const filled = read("transformer");
    expect(nextStep(filled, priced(filled))).toBe("ask");
    const complete = withSize(filled, { heightM: 3.2 });
    expect(nextStep(complete, priced(complete))).toBe("price");
    const unknownRoute: Quote = { ...complete, pricing: { ...complete.pricing, loadedKm: null } };
    expect(nextStep(unknownRoute, priced(unknownRoute))).toBe("distance");
    const decided: Quote = { ...complete, finalPriceCents: 720_000 };
    expect(nextStep(decided, priced(decided))).toBe("reply");
    expect(nextStep({ ...decided, status: "sent" }, priced(decided))).toBe("follow up");
    expect(nextStep({ ...decided, status: "won" }, priced(decided))).toBe("done");
  });
  it("warns when the email asks for more than one load", () => {
    const { reading } = read("transformer");
    const pieces = (value: string) => ({ ...reading!, pieces: { value, place: null, status: "found" as const, note: null } });
    expect(moreThanOneLoad(pieces("3"))).toMatch(/3 pieces/);
    for (const one of ["1", "one", "a", "1x", "single"]) expect(moreThanOneLoad(pieces(one)), one).toBeNull();
    expect(moreThanOneLoad(pieces("10"))).toMatch(/10 pieces/);
    expect(moreThanOneLoad(null)).toBeNull();
  });
  it("points from a customer's answer to the quote it belongs to", () => {
    const first: Quote = { ...read("transformer"), status: "waiting" };
    const answer = newQuote("b", { ...first.email, fromEmail: "DANA.Whitlock@pellworth.example", body: "The height is 3.9 m", receivedAt: "2026-12-22T14:00:00.000Z" }, new Date());
    expect(earlierQuote(answer, [answer, first])?.id).toBe(first.id);
    expect(earlierQuote(answer, [answer, { ...first, status: "lost" }])).toBeNull();
    expect(earlierQuote({ ...answer, email: { ...answer.email, fromEmail: "" } }, [first])).toBeNull();
    expect(earlierQuote(first, [answer, first])).toBeNull();
  });
});

describe("follow-ups", () => {
  it("skips weekends", () => {
    expect(addWorkingDays(new Date(2026, 11, 21, 23, 30), 3)).toBe("2026-12-24"); // Monday night to Thursday
    expect(addWorkingDays(new Date(2026, 11, 24), 3)).toBe("2026-12-29"); // Thursday to Tuesday
    expect(addWorkingDays(new Date(2026, 11, 26), 1)).toBe("2026-12-28"); // Saturday to Monday
  });
  it("uses the local day, also late in the evening", () => expect(isoDay(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31"));
  it("reminds on the day itself and after, but only for open quotes", () => {
    const q: Quote = { ...sample("transformer"), status: "sent", followUpOn: "2026-12-24" };
    expect(needsFollowUp(q, "2026-12-23")).toBe(false);
    expect(needsFollowUp(q, "2026-12-24")).toBe(true);
    expect(needsFollowUp({ ...q, status: "won" }, "2026-12-30")).toBe(false);
  });
});

describe("a won quote", () => {
  it("becomes a past job only when nothing needed is missing", () => {
    const q: Quote = { ...read("transformer"), status: "won", finalPriceCents: 720_000 };
    expect(toPastJob(q, "2026-12-22")).toMatchObject({ km: 450, widthM: 4.7, weightKg: 60_000, priceCents: 720_000, outcome: "done", customer: "Pellworth Power" });
    expect(toPastJob({ ...q, finalPriceCents: null }, "2026-12-22")).toBeNull();
    expect(toPastJob(withSize(q, { widthM: null }), "2026-12-22")).toBeNull();
  });
});

describe("highlighting the email", () => {
  it("never loses or repeats a letter", () => {
    for (const { id } of sampleQuotes()) {
      const q = read(id.slice(7));
      expect(highlight(q.email, q.reading).map((p) => p.text).join(""), id).toBe(q.email.body);
    }
  });
  it("marks the right words", () => {
    const q = read("transformer");
    const marked = highlight(q.email, q.reading).filter((p) => p.keys.includes("widthM"));
    expect(marked.map((p) => p.text)).toEqual(["4.7 m"]);
  });
  it("shows a plain email before it is read", () => expect(highlight(sample("transformer").email, null)).toHaveLength(1));
});

describe("the reply", () => {
  const reply = (kind: "ask" | "price", q: Quote, finalPriceCents: number | null = null) => writeReply(kind, { email: q.email, details: q.details, settings: { ...EXAMPLE_SETTINGS, senderName: "Sam Lee", companyName: "Example Haulage" }, result: priced(q), finalPriceCents });
  it("asks only for what is missing", () => {
    const { subject, body } = reply("ask", read("transformer"));
    expect(subject).toBe("Re: Quote - transformer to Sudbury");
    expect(body).toMatch(/^Hi Dana,/);
    expect(body).toMatch(/- Height of the cargo/);
    expect(body).not.toMatch(/- Width of the cargo/);
    expect(body).toMatch(/Sam Lee\nExample Haulage$/);
  });
  it("gives a name its capital when the customer was in a hurry", () => {
    const q = read("transformer");
    const written = (details: Partial<Quote["details"]>) => reply("ask", { ...q, details: { ...q.details, ...details } }).body;
    const body = written({ contactName: "trish", pickup: "oshawa", delivery: "ottawa" });
    expect(body).toMatch(/^Hi Trish,/);
    expect(body).toContain("Route: Oshawa to Ottawa");
    expect(written({ contactName: "élise roy" })).toMatch(/^Hi Élise,/);
    expect(written({ contactName: "DeShawn McKay", pickup: "120 Fairlane Road, Barrie ON" })).toMatch(/^Hi DeShawn,[^]*Route: 120 Fairlane Road, Barrie ON to /);
    expect(written({ contactName: "" })).toMatch(/^Hi,/);
  });
  it("turns the customer's \"our shop\" into \"your shop\"", () => {
    const q = read("transformer");
    const { body } = reply("ask", { ...q, details: { ...q.details, pickup: "our shop in Hamilton, ON" } });
    expect(body).toContain("Route: your shop in Hamilton, ON to ");
  });
  it("never shows the customer the cost, the margin or the range of past prices", () => {
    const q = withSize(read("transformer"), { heightM: 3.2 });
    const result = priced(q);
    const { body } = reply("price", q, 725_000);
    expect(body).toContain("$7,250.00 plus tax");
    expect(body.match(/\$[\d,.]+/g)).toEqual(["$7,250.00"]);
    expect(body).not.toMatch(/profit|margin|cost/i);
    expect(result.cost.totalCents).not.toBeNull();
  });
  it("calls it an early estimate while a size is missing", () => expect(reply("price", read("transformer"), 700_000).body).toMatch(/early estimate/));
  it("refuses to write a price nobody set", () => expect(() => reply("price", read("transformer"))).toThrow(/person must set the price/));
});
