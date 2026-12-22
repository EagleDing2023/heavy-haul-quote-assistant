// Sends the email to an AI model. Two choices: Ollama (on this computer) or OpenRouter (online).
import type { Email } from "../types.ts";
import { ANSWER_JSON_SCHEMA, answerSchema, type Answer } from "./answer.ts";
import { messagesFor, type PromptName } from "./prompts.ts";

export interface AiSetup {
  provider: "ollama" | "openrouter";
  model: string;
  /** Only OpenRouter needs a key. */
  key?: string;
  /** Changed only by tests. */
  address?: string;
}

export class AiError extends Error {
  readonly kind: "unreachable" | "slow" | "refused" | "unreadable";
  constructor(kind: AiError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

/** In tokens (about 4 letters each). A full answer needs roughly 600. */
const LONGEST_ANSWER = 4_000;

/** Reads the setup from the private settings file. Returns null when no AI is set up. */
export function setupFromEnv(env: Record<string, string | undefined>): AiSetup | null {
  const model = env.AI_MODEL?.trim();
  if (!model) return null;
  if (env.AI_PROVIDER?.trim() === "openrouter") {
    const key = env.OPENROUTER_API_KEY?.trim();
    return key ? { provider: "openrouter", model, key } : null;
  }
  return { provider: "ollama", model, address: env.OLLAMA_ADDRESS?.trim() || undefined };
}

/** The online model sometimes thinks for 10 to 30 seconds about a tricky email, whatever it is told. A second request usually answers sooner. */
const PATIENCE_MS = 6_000;

export async function askAi(email: Email, setup: AiSetup, prompt: PromptName, timeoutMs = 60_000, patienceMs = PATIENCE_MS): Promise<Answer> {
  // On this computer, asking twice would only make both slower.
  if (setup.provider === "ollama") return understand(await askOllama(email, setup, prompt, timeoutMs));
  const ask = async () => understand(await askOpenRouter(email, setup, prompt, timeoutMs));
  const first = ask();
  const quick = await Promise.race([first.then(() => true), new Promise<false>((done) => setTimeout(done, patienceMs, false))]);
  return quick ? first : Promise.any([first, ask()]).catch(() => first);
}

function understand(text: string): Answer {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AiError("unreadable", "The AI's answer was cut off or garbled. Try again.");
  }
  const checked = answerSchema.safeParse(parsed);
  if (!checked.success) throw new AiError("unreadable", "The AI's answer was missing parts. Try again.");
  return checked.data;
}

async function askOllama(email: Email, setup: AiSetup, prompt: PromptName, timeoutMs: number): Promise<string> {
  const reply = await post(`${setup.address ?? "http://127.0.0.1:11434"}/api/chat`, {}, timeoutMs, {
    model: setup.model,
    messages: messagesFor(email, prompt),
    format: ANSWER_JSON_SCHEMA,
    stream: false,
    think: false,
    keep_alive: "10m",
    // Temperature 0 and a fixed seed: the same email gives the same answer. The large context stops long emails being cut off.
    options: { temperature: 0, seed: 7, num_ctx: 16_384, num_predict: LONGEST_ANSWER },
  });
  return (reply as { message?: { content?: string } }).message?.content ?? "";
}

async function askOpenRouter(email: Email, setup: AiSetup, prompt: PromptName, timeoutMs: number): Promise<string> {
  const reply = await post(`${setup.address ?? "https://openrouter.ai/api/v1"}/chat/completions`, { Authorization: `Bearer ${setup.key}` }, timeoutMs, {
    model: setup.model,
    messages: messagesFor(email, prompt),
    response_format: { type: "json_schema", json_schema: { name: "quote_request", strict: true, schema: ANSWER_JSON_SCHEMA } },
    temperature: 0,
    max_tokens: LONGEST_ANSWER,
    // Copying words needs very little thinking, and thinking costs time and money.
    reasoning: { effort: "minimal" },
    // Only use companies that support strict answers and do not keep the emails.
    provider: { require_parameters: true, data_collection: "deny" },
  });
  return (reply as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
}

async function post(url: string, headers: Record<string, string>, timeoutMs: number, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new AiError("slow", "The AI took too long to answer. Try again.");
    throw new AiError("unreachable", "Can't reach the AI. Check that it is running.");
  }
  if (response.status === 404) throw new AiError("refused", "That AI model isn't installed or doesn't exist.");
  if (response.status === 401 || response.status === 403) throw new AiError("refused", "The AI key was not accepted.");
  if (response.status === 402) throw new AiError("refused", "The AI account is out of credit.");
  if (response.status === 429) throw new AiError("refused", "The AI is busy. Wait a minute and try again.");
  if (!response.ok) throw new AiError("refused", `The AI returned an error (${response.status}).`);
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new AiError("slow", "The AI took too long to answer. Try again.");
    throw new AiError("unreadable", "The AI's answer was cut off or garbled. Try again.");
  }
}
