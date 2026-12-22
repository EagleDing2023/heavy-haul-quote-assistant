import { describe, expect, it } from "vitest";
import examples from "../src/data/examplePastJobs.json" with { type: "json" };
import { checkMethod, comparePastJobs, FEWEST_JOBS, knownDistance } from "../src/lib/pastJobs.ts";
import { fitLine, hideOneCheck, invert, predictNext, studentT } from "../src/lib/stats.ts";
import { pastJobSchema, type PastJob } from "../src/lib/types.ts";

const jobs: PastJob[] = examples.map((j) => pastJobSchema.parse(j));
const done = jobs.filter((j) => j.outcome === "done");
const newJob = { km: 450, widthM: 4.7, weightKg: 60_000 };

describe("statistics", () => {
  it.each([[0.9, 10, 1.3721836411], [0.975, 5, 2.5705818356], [0.95, 1, 6.3137515147], [0.9, 38, 1.3042302039], [0.999, 2, 22.327124770]])(
    "Student t at %f with %i degrees of freedom matches SciPy", (p, df, expected) => expect(studentT(p, df)).toBeCloseTo(expected, 7),
  );
  it("is symmetric", () => expect(studentT(0.1, 10)).toBeCloseTo(-studentT(0.9, 10), 10));
  it("finds an exact line", () => {
    const fit = fitLine([[1, 0], [1, 1], [1, 2], [1, 3]], [5, 7, 9, 11])!;
    expect(fit.coefficients[0]).toBeCloseTo(5, 9);
    expect(fit.coefficients[1]).toBeCloseTo(2, 9);
  });
  it("refuses data that can't give one answer", () => {
    expect(invert([[1, 2], [2, 4]])).toBeNull();
    expect(fitLine([[1, 1], [1, 1], [1, 1], [1, 1]], [1, 2, 3, 4])).toBeNull();
  });
  it("the shortcut gives the same answer as really hiding each job", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((x) => [1, x]);
    const y = [2.1, 3.9, 6.2, 7.8, 10.4, 11.7, 14.3, 15.6];
    const quick = hideOneCheck(fitLine(rows, y)!, 0.8);
    rows.forEach((row, i) => {
      const slow = predictNext(fitLine(rows.filter((_, k) => k !== i), y.filter((_, k) => k !== i))!, row, 0.8);
      expect(quick[i]!.error).toBeCloseTo(y[i]! - slow.middle, 9);
      expect(quick[i]!.inside).toBe(y[i]! >= slow.low && y[i]! <= slow.high);
    });
  });
});

describe("comparing with past jobs", () => {
  it("matches SciPy on the example jobs", () => {
    expect(comparePastJobs(newJob, jobs)).toMatchObject({ status: "ready", lowCents: 490_210, middleCents: 600_437, highCents: 735_450, jobsUsed: 42 });
    expect(checkMethod(jobs)).toMatchObject({ jobs: 42, inside: 33 });
    expect(checkMethod(jobs)!.typicalMiss).toBeCloseTo(0.104298, 6);
  });
  it("lists the closest jobs first", () => {
    const result = comparePastJobs(newJob, jobs);
    if (result.status !== "ready") throw new Error("expected a range");
    const distances = result.similar.map((s) => s.distance);
    expect(distances).toHaveLength(5);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });
  it("calls a job similar only when its price should be similar too", () => {
    const longTrip = comparePastJobs({ km: 1_400, widthM: 4.1, weightKg: 14_000 }, jobs);
    if (longTrip.status !== "ready") throw new Error(longTrip.reason);
    for (const { job } of longTrip.similar) expect(job.km).toBeGreaterThan(700);
  });
  it("says so when there are too few jobs", () => {
    expect(comparePastJobs(newJob, done.slice(0, FEWEST_JOBS - 1))).toEqual({ status: "not enough", reason: `Needs at least 15 finished jobs. You have 14.` });
    expect(comparePastJobs(newJob, [])).toMatchObject({ status: "not enough" });
  });
  it("does not count lost quotes", () => {
    const lost = done.map((j) => ({ ...j, outcome: "lost" as const }));
    expect(comparePastJobs(newJob, lost)).toMatchObject({ status: "not enough" });
  });
  it.each([
    [{ ...newJob, widthM: 5.4 }, "wider"], [{ ...newJob, weightKg: 142_000 }, "heavier"], [{ ...newJob, km: 3000 }, "longer"], [{ ...newJob, km: 5 }, "shorter"],
  ])("refuses to guess outside what it has seen: %o", (job, word) => {
    const result = comparePastJobs(job, jobs);
    expect(result.status === "not enough" && result.reason).toContain(word);
  });
  it("refuses jobs that are all the same", () => {
    const same = done.map((j) => ({ ...j, km: 100, widthM: 3, weightKg: 30_000 }));
    expect(comparePastJobs({ km: 100, widthM: 3, weightKg: 30_000 }, same)).toMatchObject({ status: "not enough" });
  });
  it("uses only made-up customers in the example jobs", () => {
    expect(jobs.every((j) => /^Example customer \d+$/.test(j.customer))).toBe(true);
  });
});

describe("distance from an earlier job", () => {
  it("finds the route in either direction", () => {
    expect(knownDistance("our shop in Hamilton, ON", "just outside Sudbury, ON", jobs)?.km).toBe(450);
    expect(knownDistance("Sudbury", "HAMILTON", jobs)?.km).toBe(450);
  });
  it("understands places written in other ways", () => {
    const job = (pickup: string, delivery: string, km = 450): PastJob => ({ ...jobs[0]!, pickup, delivery, km });
    for (const from of ["Hamilton ON", "Hamilton", "12 Main St, Hamilton, ON L8H 3Y2", "Hamilton, Ontario, Canada", "HAMILTON , on"]) {
      expect(knownDistance("our shop in Hamilton, ON", "Sudbury, ON", [job(from, "Sudbury ON")]), from).toEqual({ km: 450, jobs: 1 });
    }
    expect(knownDistance("Québec, QC", "Montréal, QC", [job("Québec, QC", "Montréal, QC", 255)])?.km).toBe(255);
  });
  it("ignores one odd record, but gives no distance when the jobs disagree", () => {
    const trips = (...kms: number[]): PastJob[] => kms.map((km) => ({ ...jobs[0]!, pickup: "Hamilton, ON", delivery: "Sudbury, ON", km }));
    expect(knownDistance("Hamilton", "Sudbury", trips(448.6, 450, 455, 4_500))).toEqual({ km: 450, jobs: 4 });
    expect(knownDistance("Hamilton", "Sudbury", trips(241, 600))).toBeNull();
    expect(knownDistance("Hamilton", "Sudbury", trips(200, 300, 450, 600, 900))).toBeNull();
  });
  it("does not match part of another name", () => {
    expect(knownDistance("Londonderry", "Toronto", jobs)).toBeNull();
    expect(knownDistance("Hamilton", "the soo", jobs)).toBeNull();
    expect(knownDistance("", "", jobs)).toBeNull();
  });
});
