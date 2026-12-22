import { describe, expect, it } from "vitest";
import { addUpCost, priceForMargin, type JobInputs, type Rates } from "../src/lib/cost.ts";
import { feetInchesToMetres, toKilograms, toMetres } from "../src/lib/units.ts";

// Made-up rates, except diesel: Ontario average for the week of Dec 14, 2026.
const rates: Rates = {
  truckAndDriverPerHourCents: 15_000,
  dieselPerLitreCents: 198.8,
  litresPer100Km: 60,
  escortPerKmCents: 200,
  waitingPerHourCents: 15_000,
};
const job: JobInputs = {
  loadedKm: 450, emptyKm: 450, drivingHours: 14, waitingHours: 3, escorts: 2, permitCents: 20_400, otherCents: 0,
};

describe("cost", () => {
  it("matches a total worked out by hand", () => {
    const result = addUpCost(job, rates);
    expect(result.lines.map((l) => l.cents)).toEqual([210_000, 107_352, 20_400, 180_000, 45_000, 0]);
    expect(result.totalCents).toBe(562_752);
  });
  it("gives no total when something is missing", () => {
    const result = addUpCost({ ...job, waitingHours: null }, rates);
    expect(result.totalCents).toBeNull();
    expect(result.missing).toEqual(["Waiting"]);
  });
  it("accepts a real zero", () => {
    expect(addUpCost({ ...job, escorts: 0 }, rates).totalCents).toBe(382_752);
  });
  it("rejects negative numbers", () => {
    expect(() => addUpCost({ ...job, loadedKm: -1 }, rates)).toThrow(RangeError);
  });
});

describe("price", () => {
  it("treats margin as a share of the price", () => {
    expect(priceForMargin(800_000, 0.2)).toBe(1_000_000);
    expect(priceForMargin(800_000, 0)).toBe(800_000);
  });
  it("rejects impossible margins", () => {
    for (const bad of [1, 1.5, -0.1, Number.NaN]) expect(() => priceForMargin(100, bad)).toThrow(RangeError);
  });
});

describe("units", () => {
  it("converts lengths", () => {
    expect(feetInchesToMetres(15, 6)).toBeCloseTo(4.7244, 6);
    expect(toMetres(470, "cm")).toBeCloseTo(4.7, 9);
    expect(toMetres(4700, "mm")).toBeCloseTo(4.7, 9);
  });
  it("converts weights", () => {
    expect(toKilograms(100_000, "lb").kg).toBeCloseTo(45_359.237, 3);
    expect(toKilograms(60, "tonne")).toEqual({ kg: 60_000, warning: null });
    expect(toKilograms(1, "short ton").kg).toBeCloseTo(907.18474, 5);
  });
  it("warns that 'ton' has two meanings and uses the heavier", () => {
    const result = toKilograms(195, "ton");
    expect(result.kg).toBe(195_000);
    expect(result.warning).toContain("176901 kg");
  });
});
