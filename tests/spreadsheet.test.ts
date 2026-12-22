import { describe, expect, it } from "vitest";
import { findHeadingRow, guessColumns, guessUnit, toPastJobs, type Cell } from "../src/lib/spreadsheet.ts";

const load = (table: Cell[][]) => toPastJobs(table, guessColumns(table[0]!));

describe("importing a company's own spreadsheet", () => {
  it("understands metric headings", () => {
    const { jobs, problems } = load([
      ["Date", "Customer", "Pickup", "Delivery", "Distance (km)", "Length (m)", "Width (m)", "Height (m)", "Weight (kg)", "Price", "Outcome"],
      [new Date(Date.UTC(2026, 2, 14)), "A", "Hamilton", "Sudbury", 450, 8.2, 4.7, 3.4, 60_000, 6_800, "Won"],
      ["2026-04-02", "B", "Guelph", "Ottawa", "460 km", "7.0", "3.5", "", "30,000", "$4,125.50", "Lost"],
    ]);
    expect(problems).toEqual([]);
    expect(jobs[0]).toMatchObject({ date: "2026-03-14", km: 450, widthM: 4.7, weightKg: 60_000, priceCents: 680_000, outcome: "done" });
    expect(jobs[1]).toMatchObject({ km: 460, heightM: null, weightKg: 30_000, priceCents: 412_550, outcome: "lost" });
  });
  it("understands other names and imperial units", () => {
    const { jobs } = load([["Origin", "Destination", "Miles", "Wide (ft)", "Wt lbs", "Quoted total"], ["Hamilton", "Sudbury", 280, 15.5, 132_000, 6800]]);
    expect(jobs[0]!.km).toBeCloseTo(450.6, 1);
    expect(jobs[0]!.widthM).toBeCloseTo(4.7244, 4);
    expect(jobs[0]!.weightKg).toBeCloseTo(59_874, 0);
    expect(jobs[0]).toMatchObject({ pickup: "Hamilton", delivery: "Sudbury", priceCents: 680_000 });
  });
  it("lists bad rows instead of guessing or hiding them", () => {
    const { jobs, problems } = load([["km", "width (m)", "weight (kg)", "price"], [450, "wide", 60_000, 5000], [450, 4, 60_000, null], [], [450, 4, 60_000, 5000], [0, 4, 1, 1]]);
    expect(jobs).toHaveLength(1);
    expect(problems).toEqual([
      { row: 2, text: "Width missing or not a number above zero" },
      { row: 3, text: "Price charged missing or not a number above zero" },
      { row: 6, text: "Distance missing or not a number above zero" },
    ]);
  });
  it("copes with a sheet that has the wrong columns or nothing in it", () => {
    expect(load([["Name", "Notes"], ["x", "y"]]).jobs).toEqual([]);
    expect(toPastJobs([], {})).toEqual({ jobs: [], problems: [] });
  });
  it("skips a title above the headings and still reports real row numbers", () => {
    const table: Cell[][] = [["Moves 2026"], [], ["Pickup", "Delivery", "km", "width (m)", "weight (kg)", "price"], ["A", "B", 100, 3, 20_000, 1_500], ["A", "B", 100, "?", 20_000, 1_500]];
    const row = findHeadingRow(table);
    expect(row).toBe(2);
    const { jobs, problems } = toPastJobs(table, guessColumns(table[row]!), row);
    expect(jobs).toHaveLength(1);
    expect(problems[0]!.row).toBe(5);
  });
  it("tells tonnes from tons", () => {
    expect(guessUnit("weightKg", "Weight (tonnes)")).toEqual({ unit: "tonnes", sure: true });
    expect(guessUnit("weightKg", "Weight (metric tons)")).toEqual({ unit: "tonnes", sure: true });
    expect(guessUnit("weightKg", "Weight (tons)")).toEqual({ unit: "US tons", sure: true });
  });
  it("asks a person when the heading has no unit, and uses what they pick", () => {
    expect(guessUnit("widthM", "Width")).toEqual({ unit: "m", sure: false });
    expect(guessUnit("widthM", "Width'")).toEqual({ unit: "ft", sure: true });
    expect(guessUnit("customer", "Customer")).toBeNull();
    const table: Cell[][] = [["km", "Width", "Weight", "Price"], [100, 12, 40, 1_500]];
    const { jobs } = toPastJobs(table, guessColumns(table[0]!), 0, { widthM: "ft", weightKg: "tonnes" });
    expect(jobs[0]!.widthM).toBeCloseTo(3.6576, 4);
    expect(jobs[0]!.weightKg).toBe(40_000);
  });
  it("a unit written in the cell beats the one in the heading", () => {
    const { jobs, problems } = load([
      ["Miles", "Width (m)", "Weight (kg)", "Price"],
      ["450 km", `12'6"`, "30,000 lbs", "$4,125.50"],
      ["280", "12 ft 6 in", "20 tonnes", "4 125,50 $"],
      ["280 mi", "3.81", "44,000 lb", "5,000.00 CAD"],
      ["280 mi", `12'14"`, "44,000 lb", "5000"],
      ["280 mi", "3.81", "44,000 lb", "5000 each"],
    ]);
    expect(jobs.map((j) => [Math.round(j.km), j.widthM.toFixed(2), Math.round(j.weightKg), j.priceCents])).toEqual([[450, "3.81", 13_608, 412_550], [451, "3.81", 20_000, 412_550], [451, "3.81", 19_958, 500_000]]);
    expect(problems.map((p) => p.row)).toEqual([5, 6]);
  });
  it("lets the picked unit settle what a ton is", () => {
    const table: Cell[][] = [["km", "Width (m)", "Weight (tons)", "Price"], [100, 3, "40 tons", 1_500]];
    expect(toPastJobs(table, guessColumns(table[0]!)).jobs[0]!.weightKg).toBeCloseTo(36_287, 0);
    expect(toPastJobs(table, guessColumns(table[0]!), 0, { weightKg: "tonnes" }).jobs[0]!.weightKg).toBe(40_000);
  });
});
