import { describe, expect, it } from "vitest";
import { formatLength, formatWeight, parseLength, parseNumber, parseWeight } from "../src/lib/measure.ts";

const metres = (text: string, unit: string | null = null) => {
  const r = parseLength(text, unit);
  return r.ok ? r.value : r.reason;
};
const kilos = (text: string, unit: string | null = null) => {
  const r = parseWeight(text, unit);
  return r.ok ? r.value : r.reason;
};

describe("numbers", () => {
  it.each([
    ["4.7", 4.7], ["4,7", 4.7], ["7,200", 7200], ["47 500", 47_500], ["1,284,000", 1_284_000], ["15 1/2", 15.5], ["1/2", 0.5],
  ])("%s", (text, value) => expect(parseNumber(text)).toBe(value));
  it.each(["", "abc", "1.2.3", "5/0", "-4"])("refuses %j", (text) => expect(parseNumber(text)).toBeNull());
});

describe("sizes, however people write them", () => {
  it.each([
    [`15'6"`, 4.7244], ["15’6”", 4.7244], [`15' 6"`, 4.7244], [`15'-6"`, 4.7244], ["15 ft 6 in", 4.7244], ["15 feet 6 inches", 4.7244],
    ["33'", 10.0584], ["186 in", 4.7244], ["4.7 m", 4.7], ["4,7 m", 4.7], ["470 cm", 4.7], ["4,700 mm", 4.7], ["4.7m", 4.7], ["10' 6 1/2\"", 3.2131],
  ])("%s", (text, value) => expect(metres(text)).toBeCloseTo(value, 6));
  it("uses the given unit only when the text has none", () => {
    expect(metres("15.5", "ft")).toBeCloseTo(4.7244, 6);
    expect(metres("4.7 m", "ft")).toBe(4.7);
    expect(metres("15-6", "ft and in")).toBeCloseTo(4.7244, 6);
  });
  it("refuses what it can't be sure of", () => {
    expect(metres("15.5")).toContain("no unit");
    expect(metres("pretty wide")).toContain("not a clear size");
    expect(metres(`5'14"`)).toContain("not a clear size");
    expect(metres("0 m")).toContain("more than zero");
  });
});

describe("weights, however people write them", () => {
  it.each([
    ["60 tonnes", 60_000], ["47 500 kg", 47_500], ["88,000 lbs", 39_916.12856], ["130k lbs", 58_967.0081], ["132 kips", 59_874.19284], ["60 metric tons", 60_000],
  ])("%s", (text, value) => expect(kilos(text)).toBeCloseTo(value, 3));
  it("warns about 'ton' and 't'", () => {
    for (const text of ["35 ton", "35 tons", "35 T"]) {
      const r = parseWeight(text);
      expect(r).toMatchObject({ ok: true, value: 35_000 });
      expect(r.ok && r.warning).toContain("unclear");
    }
  });
  it("refuses a weight with no unit", () => expect(kilos("60")).toContain("no unit"));
});

describe("showing sizes both ways", () => {
  it("shows metric and imperial", () => {
    expect(formatLength(4.7244)).toBe("4.72 m (15′ 6″)");
    expect(formatWeight(60_000)).toBe("60,000 kg (132,277 lb)");
  });
  it("never shows 12 inches", () => expect(formatLength(3.6575)).toBe("3.66 m (12′ 0″)"));
});
