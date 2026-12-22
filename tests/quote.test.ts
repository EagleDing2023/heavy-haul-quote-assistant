import { describe, expect, it } from "vitest";
import { EXAMPLE_SETTINGS as settings } from "../src/data/exampleSettings.ts";
import { buildQuote, leavesOntario } from "../src/lib/quote.ts";
import { writeReply } from "../src/lib/reply.ts";
import { loadOnTrailer, suggestTrailer, trailerNotes, trailerProblems } from "../src/lib/trailers.ts";
import { EMPTY_DETAILS, EMPTY_PRICING, settingsSchema, type Cargo, type Details, type Email, type Pricing } from "../src/lib/types.ts";

const trailer = (id: string) => settings.trailers.find((t) => t.id === id)!;
const cargo = (c: Partial<Cargo>): Cargo => ({ lengthM: 8, widthM: 3, heightM: 3, weightKg: 20_000, ...c });
const transformer: Details = {
  ...EMPTY_DETAILS, contactName: "Dana Whitlock", cargo: "transformer", pickup: "Hamilton, ON", delivery: "Sudbury, ON",
  size: { lengthM: 8.2, widthM: 4.7, heightM: 3.4, weightKg: 60_000 },
};
const pricing = { ...EMPTY_PRICING, loadedKm: 450 };
const email: Email = { fromName: "Dana Whitlock", fromEmail: "d@x.example", subject: "Quote", body: "", receivedAt: "2026-12-21T09:00:00Z", messageId: null };

describe("putting cargo on a trailer", () => {
  it("adds the deck height and the truck's weight", () => {
    expect(loadOnTrailer(cargo({ lengthM: 8, heightM: 3.6, weightKg: 30_000, widthM: 4 }), trailer("lowboy"))).toEqual({
      widthM: 4, heightM: 4.15, lengthM: 24, rearOverhangM: 0.8, grossKg: 51_000,
    });
  });
  it("lets long cargo reach over a lowboy's wheels before it hangs off the back", () => {
    expect(loadOnTrailer(cargo({ lengthM: 13 }), trailer("lowboy"))).toMatchObject({ lengthM: 24, rearOverhangM: 0.8 });
    expect(loadOnTrailer(cargo({ lengthM: 15 }), trailer("lowboy"))).toMatchObject({ lengthM: 26, rearOverhangM: 2.8 });
    expect(trailerNotes(cargo({ lengthM: 9 }), trailer("lowboy"))[0]).toContain("above the wheels");
    expect(trailerNotes(cargo({ lengthM: 8.8 }), trailer("lowboy"))).toEqual([]);
  });
  it("hangs long cargo off the back of a flatbed", () => {
    expect(loadOnTrailer(cargo({ lengthM: 18.3 }), trailer("flatbed"))).toMatchObject({ lengthM: 26.2, rearOverhangM: 4.7 });
    expect(trailerNotes(cargo({ lengthM: 18.3 }), trailer("flatbed"))[0]).toContain("off the back");
  });
  it("counts narrow cargo as the trailer's own width", () => expect(loadOnTrailer(cargo({ widthM: 0.6 }), trailer("flatbed")).widthM).toBe(2.6));
  it("keeps unknown sizes unknown", () => {
    expect(loadOnTrailer(cargo({ heightM: null, weightKg: null }), trailer("lowboy"))).toMatchObject({ heightM: null, grossKg: null });
    expect(loadOnTrailer(cargo({}), null)).toMatchObject({ heightM: null, lengthM: null });
  });
  it("warns about a load that is too heavy, or too tall for a flatbed", () => {
    expect(trailerProblems(cargo({ weightKg: 41_000 }), trailer("lowboy"))).toHaveLength(1);
    expect(trailerProblems(cargo({ heightM: 2.76 }), trailer("flatbed"))).toEqual([]);
    expect(trailerProblems(cargo({ heightM: 2.77 }), trailer("flatbed"))[0]).toContain("4.26 m");
  });
  it.each([
    ["small and light", { heightM: 2.5 }, "flatbed"], ["taller", { heightM: 3.1 }, "step-deck"], ["very long", { lengthM: 22.5, heightM: 2 }, "stretch"], ["heavy", { weightKg: 36_000 }, "lowboy"],
    ["very heavy", { weightKg: 60_000 }, "multi-axle"], ["superload", { weightKg: 142_000 }, "platform"],
  ])("suggests a trailer for %s cargo", (_name, change, id) => expect(suggestTrailer(cargo(change), settings.trailers)?.id).toBe(id));
  it("suggests nothing when it can't", () => {
    expect(suggestTrailer(cargo({ weightKg: null }), settings.trailers)).toBeNull();
    expect(suggestTrailer(cargo({ weightKg: 500_000 }), settings.trailers)).toBeNull();
  });
});

describe("a whole quote", () => {
  it("matches a quote worked out by hand", () => {
    const q = buildQuote(transformer, pricing, settings, []);
    // 60 t on the 38 t multi-axle. 450/60 + 450/80 = 13.1 h. 900 km x 0.6 L x $1.988. Permit for 101-500 km. 2 escorts x 450 km x $2. 3 h waiting.
    expect(q.trailer?.id).toBe("multi-axle");
    expect(q.loaded).toMatchObject({ heightM: 4.1, grossKg: 98_000, lengthM: 32 });
    expect(q.cost.lines.map((l) => l.cents)).toEqual([196_500, 107_352, 20_400, 180_000, 45_000, 0]);
    expect(q.cost.totalCents).toBe(549_252);
    expect(q.priceCents).toBe(686_565);
    expect([q.early, q.trailerSuggested]).toEqual([false, true]);
  });
  it("is only an early estimate when a size is missing", () => {
    const q = buildQuote({ ...transformer, size: { ...transformer.size, heightM: null } }, pricing, settings, []);
    expect(q.early).toBe(true);
    expect(q.priceCents).not.toBeNull();
    expect(q.ask.filter((a) => a.neededForPrice).map((a) => a.what)).toEqual(["Height of the cargo at its tallest point"]);
  });
  it("gives no price without a distance or weight", () => {
    expect(buildQuote(transformer, EMPTY_PRICING, settings, []).priceCents).toBeNull();
    expect(buildQuote({ ...transformer, size: { ...transformer.size, weightKg: null } }, pricing, settings, []).priceCents).toBeNull();
  });
  it("names exactly what is still needed", () => {
    const needs = (size: Partial<Cargo>, price: Partial<Pricing> = {}) => buildQuote({ ...transformer, size: { ...transformer.size, ...size } }, { ...pricing, ...price }, settings, []).needs;
    expect(needs({})).toEqual({ fee: [], price: [], comparison: [] });
    expect(needs({}, { loadedKm: null })).toEqual({ fee: ["the distance"], price: ["the distance"], comparison: ["the distance"] });
    expect(needs({ weightKg: null })).toEqual({ fee: ["the weight"], price: ["the weight"], comparison: ["the weight"] });
    expect(needs({ widthM: 5.4 })).toEqual({ fee: [], price: ["the number of escorts"], comparison: [] });
    expect(needs({ lengthM: null, widthM: null, heightM: null, weightKg: 20_000 }, { axlesWithinLimits: true }).price).toEqual(["the size"]);
  });
  it("always gives an answer or says what it needs, whatever is missing", () => {
    for (let known = 0; known < 32; known++) {
      const has = (bit: number, value: number) => (known & (1 << bit) ? value : null);
      const size = { lengthM: has(0, 8.2), widthM: has(1, 4.7), heightM: has(2, 3.4), weightKg: has(3, 30_000) };
      for (const axlesWithinLimits of [true, false, null]) {
        const q = buildQuote({ ...transformer, size }, { ...pricing, loadedKm: has(4, 450), axlesWithinLimits }, settings, []);
        expect([q.needs.fee.length > 0, q.needs.price.length > 0, q.needs.comparison.length > 0], JSON.stringify(size)).toEqual([q.permit.feeCents === null, q.priceCents === null, q.comparison === null]);
      }
    }
  });
  it("gives no price for a superload until staff choose the escorts", () => {
    const reactor = { ...transformer, size: { lengthM: 14, widthM: 5.4, heightM: 5.6, weightKg: 142_000 } };
    expect(buildQuote(reactor, pricing, settings, []).cost.missing).toEqual(["Escorts"]);
    const decided = buildQuote(reactor, { ...pricing, escorts: 4 }, settings, []);
    expect(decided.priceCents).toBeGreaterThan(0);
    expect(decided.cost.lines[2]?.cents).toBe(71_400);
  });
  it("lets staff replace any number, including with zero", () => {
    const q = buildQuote(transformer, { ...pricing, emptyKm: 0, escorts: 0, permitCents: 0, waitingHours: 0, margin: 0 }, settings, []);
    expect(q.used).toMatchObject({ emptyKm: 0, escorts: 0, permitCents: 0, waitingHours: 0, margin: 0 });
    expect(q.priceCents).toBe(q.cost.totalCents);
  });
  it("drops the overweight fee once staff confirm the axle weights", () => {
    const light = { ...transformer, size: { lengthM: 8, widthM: 3.2, heightM: 3, weightKg: 20_000 } };
    expect(buildQuote(light, pricing, settings, []).used.permitCents).toBe(20_400);
    expect(buildQuote(light, { ...pricing, axlesWithinLimits: true }, settings, []).used.permitCents).toBe(6_625);
    expect(buildQuote(light, { ...pricing, axlesWithinLimits: false }, settings, []).used.permitCents).toBe(20_400);
  });
  it("cannot be talked out of an overweight permit above 63,500 kg", () => {
    expect(buildQuote(transformer, { ...pricing, axlesWithinLimits: true }, settings, []).permit.overweight).toBe("yes");
  });
});

describe("routes that leave Ontario", () => {
  it.each(["Buffalo, NY", "Montréal, Québec", "Detroit, Michigan", "Calgary (AB)", "Gary, IN"])("%s", (p) => expect(leavesOntario(p)).toBe(true));
  it.each(["Hamilton, ON", "Sudbury", "the soo", "Washington, ON", "Cornwall (Ontario)", "", "Delaware, Ontario"])("%j stays", (p) => expect(leavesOntario(p)).toBe(false));
});

describe("replies", () => {
  const reply = (kind: "ask" | "price", details: Details, finalPriceCents: number | null) =>
    writeReply(kind, { email, details, settings, result: buildQuote(details, pricing, settings, []), finalPriceCents }).body;

  it("asks only for what is missing", () => {
    const body = reply("ask", { ...transformer, size: { ...transformer.size, heightM: null }, loading: "crane at both ends", readyDate: "January 18" }, null);
    expect(body).toContain("Hi Dana,");
    expect(body).toContain("Height of the cargo");
    expect(body).not.toContain("Weight of the cargo");
    expect(body).toContain("Width: 4.70 m (15′ 5″)");
    expect(body).not.toMatch(/\$\d/);
  });
  it("shows exactly the price a person set, never the suggested one", () => {
    const body = reply("price", transformer, 712_345);
    expect(body).toContain("$7,123.45 plus tax");
    expect(body).not.toContain("6,865");
    expect(body).toContain("2 escort vehicles");
  });
  it("calls it an estimate while a size is missing", () => {
    expect(reply("price", { ...transformer, size: { ...transformer.size, heightM: null } }, 700_000)).toContain("early estimate");
  });
  it("refuses to write a price nobody set", () => expect(() => reply("price", transformer, null)).toThrow());
  it("does not stack Re: Re:", () => {
    const again = { ...email, subject: "Re: Quote" };
    expect(writeReply("ask", { email: again, details: transformer, settings, result: buildQuote(transformer, pricing, settings, []), finalPriceCents: null }).subject).toBe("Re: Quote");
  });
});

it("the example settings are valid", () => expect(settingsSchema.safeParse(settings).success).toBe(true));
