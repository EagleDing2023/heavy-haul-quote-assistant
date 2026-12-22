// What happens to my unsaved work when a colleague changed something first.
import { describe, expect, it } from "vitest";
import { exampleData, merge, type AppData } from "../src/lib/store/appData.ts";
import type { PastJob, Quote } from "../src/lib/types.ts";

const base = exampleData();
const [first, second] = base.quotes as [Quote, Quote];
const priced = (data: AppData, id: string, cents: number): AppData => ({ ...data, quotes: data.quotes.map((q) => (q.id === id ? { ...q, finalPriceCents: cents } : q)) });
const without = (data: AppData, id: string): AppData => ({ ...data, quotes: data.quotes.filter((q) => q.id !== id) });
const price = (data: AppData, id: string) => data.quotes.find((q) => q.id === id)?.finalPriceCents;
const fuel = (data: AppData, cents: number): AppData => ({ ...data, settings: { ...data.settings, rates: { ...data.settings.rates, dieselPerLitreCents: cents } } });
const jobs = (...ids: string[]): PastJob[] => ids.map((id) => ({ ...base.pastJobs[0]!, id }));
const imported = (data: AppData, ...ids: string[]): AppData => ({ ...data, usingExampleJobs: false, pastJobs: jobs(...ids) });

describe("putting my changes on top of a colleague's", () => {
  it("keeps both when we changed different things, and mentions nothing", () => {
    const added = { ...first, id: "new", createdAt: "2027-01-05T09:00:00Z" };
    const mine = fuel(priced({ ...base, quotes: [...base.quotes, added] }, first.id, 700_000), 210);
    const { data, lost } = merge(base, mine, priced(base, second.id, 900_000));
    expect([price(data, first.id), price(data, second.id), data.settings.rates.dieselPerLitreCents]).toEqual([700_000, 900_000, 210]);
    expect(data.quotes.map((q) => q.id)).toEqual(["new", ...base.quotes.map((q) => q.id)]);
    expect(lost).toEqual([]);
  });
  it("takes theirs when we changed the same thing, and names it", () => {
    const { data, lost } = merge(base, fuel(priced(base, first.id, 1), 1), fuel(priced(base, first.id, 700_000), 199));
    expect([price(data, first.id), data.settings.rates.dieselPerLitreCents]).toEqual([700_000, 199]);
    expect(lost).toEqual(["the quote \u201cQuote - transformer to Sudbury\u201d", "the rates"]);
  });
  it("mentions nothing when we both made the very same change", () => {
    expect(merge(base, fuel(base, 199), fuel(base, 199)).lost).toEqual([]);
  });
  it("follows a deletion by either of us", () => {
    const both = merge(base, without(base, first.id), without(base, second.id));
    expect(both.data.quotes).toHaveLength(base.quotes.length - 2);
    expect(both.lost).toEqual([]);
    expect(merge(base, priced(base, first.id, 1), without(base, first.id)).lost).toHaveLength(1);
    expect(price(merge(base, without(base, first.id), priced(base, first.id, 700_000)).data, first.id)).toBe(700_000);
  });
  it("keeps my imported jobs and their new rates, or the other way around", () => {
    for (const [mine, theirs] of [[imported(base, "a", "b"), fuel(base, 199)], [fuel(base, 199), imported(base, "a", "b")]] as const) {
      const { data, lost } = merge(base, mine, theirs);
      expect(data.pastJobs.map((j) => j.id).sort()).toEqual(["a", "b"]);
      expect([data.usingExampleJobs, data.settings.rates.dieselPerLitreCents, lost]).toEqual([false, 199, []]);
    }
  });
  it("never mixes made-up example jobs with a company's real ones", () => {
    const madeUp = { ...base, pastJobs: [...base.pastJobs, ...jobs("made-up")] };
    expect(merge(base, madeUp, imported(base, "real")).data.pastJobs.map((j) => j.id)).toEqual(["real"]);
    const real = imported(base, "real");
    const undone = merge(real, base, imported(base, "real", "another")).data;
    expect(undone.usingExampleJobs).toBe(true);
    expect(undone.pastJobs.map((j) => j.id).sort()).toEqual(base.pastJobs.map((j) => j.id).sort());
  });
});
