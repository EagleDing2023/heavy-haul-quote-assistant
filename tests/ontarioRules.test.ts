import { describe, expect, it } from "vitest";
import { checkEscorts, checkPermit, isSuperload, type LoadedVehicle, type RoadType } from "../src/lib/ontarioRules.ts";

// A legal-size truck. Each test changes only what it is about.
const legal: LoadedVehicle = { widthM: 2.6, heightM: 4.15, lengthM: 23, rearOverhangM: 0, grossKg: 40_000 };
const withSize = (change: Partial<LoadedVehicle>): LoadedVehicle => ({ ...legal, ...change });

describe("escorts match Ontario's published table at every edge", () => {
  const table: [string, Partial<LoadedVehicle>, RoadType, number][] = [
    ["width 3.99, multi-lane", { widthM: 3.99 }, "multi-lane", 0],
    ["width 3.99, two-lane", { widthM: 3.99 }, "two-lane", 0],
    ["width 4.00, multi-lane", { widthM: 4 }, "multi-lane", 1],
    ["width 4.00, two-lane", { widthM: 4 }, "two-lane", 1],
    ["width 4.59, two-lane", { widthM: 4.59 }, "two-lane", 1],
    ["width 4.60, two-lane", { widthM: 4.6 }, "two-lane", 2],
    ["width 4.99, two-lane", { widthM: 4.99 }, "two-lane", 2],
    ["width 4.99, multi-lane", { widthM: 4.99 }, "multi-lane", 1],
    ["length 36.75", { lengthM: 36.75 }, "multi-lane", 0],
    ["length 36.76", { lengthM: 36.76 }, "multi-lane", 1],
    ["length 45.74", { lengthM: 45.74 }, "multi-lane", 1],
    ["rear overhang 4.65", { rearOverhangM: 4.65 }, "multi-lane", 0],
    ["rear overhang 4.66", { rearOverhangM: 4.66 }, "multi-lane", 1],
    ["height 4.86", { heightM: 4.86 }, "multi-lane", 0],
    ["height 4.87", { heightM: 4.87 }, "multi-lane", 1],
  ];
  it.each(table)("%s", (_name, change, road, expected) => {
    const result = checkEscorts(withSize(change), road);
    expect(result.minimum).toBe(expected);
    expect(result.ifSeparate).toBe(expected);
    expect(result.missing).toEqual([]);
  });
});

describe("escort positions", () => {
  it("puts the wide-load escort behind on multi-lane and in front on two-lane", () => {
    expect(checkEscorts(withSize({ widthM: 4.2 }), "multi-lane").reasons[0]?.position).toBe("rear");
    expect(checkEscorts(withSize({ widthM: 4.2 }), "two-lane").reasons[0]?.position).toBe("front");
  });
  it("gives a range when one escort might cover two reasons", () => {
    const result = checkEscorts(withSize({ widthM: 4.2, heightM: 5 }), "two-lane");
    expect([result.minimum, result.ifSeparate]).toEqual([1, 2]);
    expect(result.notes.join()).toContain("Confirm");
  });
  it("needs two when one must lead and one must follow", () => {
    expect(checkEscorts(withSize({ widthM: 4.2, heightM: 5 }), "multi-lane").minimum).toBe(2);
  });
});

describe("superloads", () => {
  it.each([
    ["width 4.99", { widthM: 4.99 }, "no"],
    ["width 5.00", { widthM: 5 }, "yes"],
    ["length 45.74", { lengthM: 45.74 }, "no"],
    ["length 45.75", { lengthM: 45.75 }, "yes"],
    ["weight 120,000 kg", { grossKg: 120_000 }, "no"],
    ["weight 120,001 kg", { grossKg: 120_001 }, "yes"],
  ] as const)("%s", (_name, change, expected) => {
    expect(isSuperload(withSize(change))).toBe(expected);
  });
  it("does not invent an escort count", () => {
    const result = checkEscorts(withSize({ widthM: 5.2 }), "two-lane");
    expect([result.minimum, result.ifSeparate]).toEqual([null, null]);
  });
});

describe("missing measurements are never guessed", () => {
  it("says unknown when a size is missing", () => {
    expect(isSuperload(withSize({ lengthM: null }))).toBe("unknown");
    expect(checkPermit(withSize({ heightM: null }), 100).oversize).toBe("unknown");
    expect(checkEscorts(withSize({ heightM: null }), "two-lane").missing).toEqual(["loaded height"]);
  });
  it("still says yes when one known size is enough", () => {
    expect(isSuperload(withSize({ widthM: 5.5, lengthM: null, grossKg: null }))).toBe("yes");
  });
  it("gives no fee without a weight, or without a distance when overweight", () => {
    expect(checkPermit(withSize({ widthM: 4, grossKg: null }), 100).feeCents).toBeNull();
    expect(checkPermit(withSize({ grossKg: 90_000 }), null).feeCents).toBeNull();
  });
});

describe("permit fees match Ontario's published list", () => {
  it.each([
    ["overweight, 100 km", 90_000, 100, 12_750],
    ["overweight, 101 km", 90_000, 101, 20_400],
    ["overweight, 500 km", 90_000, 500, 20_400],
    ["overweight, 501 km", 90_000, 501, 26_525],
    ["over 120,000 kg", 130_000, 50, 71_400],
  ])("%s", (_name, grossKg, km, cents) => {
    expect(checkPermit(withSize({ grossKg }), km).feeCents).toEqual({ low: cents, high: cents });
  });
  it("gives a range for a wide load that may be heavy on one axle group", () => {
    const result = checkPermit(withSize({ widthM: 3.5, grossKg: 50_000 }), 300);
    expect(result.feeCents).toEqual({ low: 6_625, high: 20_400 });
    expect(result.overweight).toBe("unknown");
  });
  it("counts the exact legal size as legal", () => {
    expect(checkPermit(legal, 100).oversize).toBe("no");
    expect(checkPermit(withSize({ widthM: 2.61 }), 100).oversize).toBe("yes");
  });
});
