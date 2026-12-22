// Turns the saved runs into the two files the app uses:
//   src/data/aiTestResults.json   the numbers shown under "How it works"
//   src/data/recordedAnswers.json the winner's answers for the sample emails, used when no AI is set up
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { chanceOfLuck, loadRuns, summarise, type Summary } from "./report.ts";

const WINNER = "google/gemini-3.8-flash + rules";
const sets = ["build", "held-back", "trick"] as const;
const summaries = Object.fromEntries(sets.map((set) => [set, loadRuns(set).map(summarise)])) as Record<(typeof sets)[number], Summary[]>;

const setups = summaries.build
  .map(({ name, run }) => ({
    model: run.model,
    prompt: run.prompt,
    onThisComputer: run.provider === "ollama",
    ...Object.fromEntries(sets.map((set) => {
      const s = summaries[set].find((x) => x.name === name)!;
      return [set, { total: s.total, ...s.marks, wrongUnchecked: s.wrongUnchecked, seconds: Number(s.seconds.toFixed(1)) }];
    })) as Record<(typeof sets)[number], { total: number; right: number; flagged: number; missed: number; wrong: number; wrongUnchecked: number; seconds: number }>,
    chanceOfLuck: name === WINNER ? null : Number(chanceOfLuck(summaries["held-back"].find((x) => x.name === WINNER)!, summaries["held-back"].find((x) => x.name === name)!).toFixed(3)),
  }))
  .sort((a, b) => b["held-back"].right + b.build.right - (a["held-back"].right + a.build.right));

const attacks = readdirSync("evals/runs").filter((f) => f.startsWith("attacks_")).map((f) => JSON.parse(readFileSync(`evals/runs/${f}`, "utf8")));
writeFileSync("src/data/aiTestResults.json", JSON.stringify({ ranOn: "2026-12-21", emails: Object.fromEntries(sets.map((set) => [set, summaries[set][0]!.run.answers.length])), setups, attacks }, null, 1) + "\n");

const winnerAnswers = [...summaries.build, ...summaries["held-back"]].filter((s) => s.name === WINNER).flatMap((s) => s.run.answers);
const recorded = Object.fromEntries(SAMPLE_EMAILS.map(({ id }) => {
  const answer = winnerAnswers.find((a) => a.id === id)?.answer;
  if (!answer) throw new Error(`No recorded answer for ${id}`);
  return [id, answer];
}));
writeFileSync("src/data/recordedAnswers.json", JSON.stringify(recorded, null, 1) + "\n");
console.log(`Saved ${setups.length} setups and ${Object.keys(recorded).length} recorded answers`);
