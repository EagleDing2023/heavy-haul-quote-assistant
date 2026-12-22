// Compares saved runs and prints a table. Example: node evals/report.ts build
import { readdirSync, readFileSync } from "node:fs";
import { checkAnswer } from "../src/lib/reader/sourceCheck.ts";
import { CASES } from "./cases.ts";
import type { SavedRun } from "./run.ts";
import { scoreReading, wrongWithoutCheck, type Field, type Mark } from "./score.ts";

export interface Summary {
  name: string;
  run: SavedRun;
  total: number;
  marks: Record<Mark, number>;
  failed: number;
  /** Wrong values nobody would be warned about, if the source check did not exist. */
  wrongUnchecked: number;
  seconds: number;
  rightPerEmail: Map<string, number>;
  problems: string[];
}

export function loadRuns(set: string): SavedRun[] {
  return readdirSync("evals/runs").filter((f) => f.startsWith(`${set}_`)).map((f) => JSON.parse(readFileSync(`evals/runs/${f}`, "utf8")) as SavedRun);
}

export function summarise(run: SavedRun): Summary {
  const marks: Record<Mark, number> = { right: 0, flagged: 0, missed: 0, wrong: 0 };
  const s: Summary = { name: `${run.model} + ${run.prompt}`, run, total: 0, marks, failed: 0, wrongUnchecked: 0, seconds: 0, rightPerEmail: new Map(), problems: [] };
  for (const { id, answer, seconds } of run.answers) {
    const c = CASES.find((x) => x.email.id === id)!;
    const expected = Object.values(c.truth).filter((t) => t !== undefined).length;
    s.total += expected;
    s.seconds += seconds / run.answers.length;
    if (answer === null) {
      s.failed++;
      s.rightPerEmail.set(id, 0);
      s.problems.push(`${id}: no answer`);
      continue;
    }
    const reading = checkAnswer(c.email, answer, run.model);
    const scored = scoreReading(reading, c.truth);
    let right = 0;
    for (const [field, mark] of Object.entries(scored) as [Field, Mark][]) {
      marks[mark]++;
      if (mark === "right") right++;
      else s.problems.push(`${id}.${field} ${mark}: ${field === "isQuoteRequest" ? reading.isQuoteRequest : `${JSON.stringify(reading[field].value)} ${reading[field].note ?? ""}`}`);
    }
    s.wrongUnchecked += wrongWithoutCheck(answer, c.truth).length;
    s.rightPerEmail.set(id, right);
  }
  return s;
}

/**
 * Could the difference between A and B be luck? Emails, not answers, are independent, so this flips whole emails.
 * It tries every possible flip and returns how often luck alone does at least this well.
 */
export function chanceOfLuck(a: Summary, b: Summary): number {
  const diffs = [...a.rightPerEmail].map(([id, right]) => right - (b.rightPerEmail.get(id) ?? 0)).filter((d) => d !== 0);
  if (diffs.length === 0) return 1;
  const seen = Math.abs(diffs.reduce((x, y) => x + y, 0));
  let asBig = 0;
  for (let flips = 0; flips < 2 ** diffs.length; flips++) {
    const sum = diffs.reduce((x, d, i) => x + (flips & (1 << i) ? -d : d), 0);
    if (Math.abs(sum) >= seen) asBig++;
  }
  return asBig / 2 ** diffs.length;
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("evals/report.ts")) {
  const set = process.argv[2] ?? "build";
  const all = loadRuns(set).map(summarise).sort((a, b) => b.marks.right - a.marks.right);
  console.log(`${set} emails\n${"setup".padEnd(38)} right        flagged missed wrong | wrong without the check | no answer | s/email`);
  for (const s of all) {
    console.log(`${s.name.padEnd(38)} ${`${s.marks.right}/${s.total}`.padEnd(8)} ${((100 * s.marks.right) / s.total).toFixed(0)}% ${String(s.marks.flagged).padStart(6)} ${String(s.marks.missed).padStart(6)} ${String(s.marks.wrong).padStart(5)} | ${String(s.wrongUnchecked).padStart(12)} ${" ".repeat(10)} | ${String(s.failed).padStart(5)}     | ${s.seconds.toFixed(1)}`);
  }
  if (all.length > 1) for (const s of all.slice(1)) console.log(`best vs ${s.name}: chance it is luck = ${chanceOfLuck(all[0]!, s).toFixed(3)}`);
  if (process.argv[3] === "problems") for (const s of all) console.log(`\n${s.name}\n  ${s.problems.join("\n  ")}`);
}
