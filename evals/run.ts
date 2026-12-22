// Runs one AI setup on the test emails and saves every answer.
// Example: node --env-file=.env.local evals/run.ts ollama qwen3.5:9b rules build
import { writeFileSync } from "node:fs";
import { answerSchema, type Answer } from "../src/lib/reader/answer.ts";
import { askAi, type AiSetup } from "../src/lib/reader/askAi.ts";
import { PROMPTS, type PromptName } from "../src/lib/reader/prompts.ts";
import { CASES } from "./cases.ts";

export interface SavedRun {
  provider: string;
  model: string;
  prompt: PromptName;
  set: string;
  ranAt: string;
  answers: { id: string; seconds: number; answer: Answer | null; error: string | null }[];
}

const [provider, model, prompt, set] = process.argv.slice(2);
if ((provider !== "ollama" && provider !== "openrouter") || !model || !prompt || !(prompt in PROMPTS) || (set !== "build" && set !== "held-back" && set !== "trick")) {
  console.error("Use: node evals/run.ts <ollama|openrouter> <model> <plain|rules> <build|held-back|trick>");
  process.exit(1);
}
const setup: AiSetup = { provider, model, key: process.env.OPENROUTER_API_KEY?.trim() };
const cases = CASES.filter((c) => c.set === set);
const answers: SavedRun["answers"] = [];

async function runOne(c: (typeof cases)[number]) {
  const started = performance.now();
  try {
    const answer = await askAi(c.email, setup, prompt as PromptName, 120_000);
    answers.push({ id: c.email.id, seconds: (performance.now() - started) / 1000, answer: answerSchema.parse(answer), error: null });
  } catch (error) {
    answers.push({ id: c.email.id, seconds: (performance.now() - started) / 1000, answer: null, error: error instanceof Error ? error.message : String(error) });
  }
}
// One warm-up call so loading the model does not count as reading time.
if (provider === "ollama") await askAi(cases[0]!.email, setup, prompt as PromptName, 300_000).catch(() => undefined);
const waiting = [...cases];
const lanes = provider === "ollama" ? 1 : 4;
await Promise.all(Array.from({ length: lanes }, async () => { for (let c = waiting.shift(); c; c = waiting.shift()) await runOne(c); }));

const run: SavedRun = { provider, model, prompt: prompt as PromptName, set, ranAt: new Date().toISOString(), answers: cases.map((c) => answers.find((a) => a.id === c.email.id)!) };
const file = `evals/runs/${set}_${model.replace(/[^\w.-]+/g, "-")}_${prompt}.json`;
writeFileSync(file, JSON.stringify(run, null, 1) + "\n");
const failed = run.answers.filter((a) => a.error);
console.log(`${file}: ${run.answers.length - failed.length} read, ${failed.length} failed, ${(run.answers.reduce((s, a) => s + a.seconds, 0) / run.answers.length).toFixed(1)} s each`);
for (const f of failed) console.log(`  ${f.id}: ${f.error}`);
