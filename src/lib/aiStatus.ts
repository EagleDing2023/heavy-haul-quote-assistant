import type { AiSetup } from "./reader/askAi.ts";

export interface AiStatus {
  ready: boolean;
  /** Such as "qwen3.5:9b". Null when no AI is set up. */
  model: string | null;
  where: "this computer" | "online" | null;
  problem: string | null;
}

/** Checks that the AI can be used, without sending it anything. */
export async function aiStatus(setup: AiSetup | null): Promise<AiStatus> {
  if (setup === null) return { ready: false, model: null, where: null, problem: "No AI is set up." };
  if (setup.provider === "openrouter") {
    const problem = await keyProblem(setup);
    return { ready: problem === null, model: setup.model, where: "online", problem };
  }
  const base = { model: setup.model, where: "this computer" } as const;
  try {
    const response = await fetch(`${setup.address ?? "http://127.0.0.1:11434"}/api/tags`, { signal: AbortSignal.timeout(1_500) });
    const { models } = (await response.json()) as { models?: { name: string }[] };
    const installed = models?.some((m) => m.name === setup.model || m.name === `${setup.model}:latest`);
    return installed ? { ready: true, ...base, problem: null } : { ready: false, ...base, problem: `The model ${setup.model} isn't installed.` };
  } catch {
    return { ready: false, ...base, problem: "Ollama isn't running on this computer." };
  }
}

/** Asks OpenRouter about the key, which is free. No answer is no reason to call the AI off. */
async function keyProblem({ address, key }: AiSetup): Promise<string | null> {
  try {
    const response = await fetch(`${address ?? "https://openrouter.ai/api/v1"}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(2_000) });
    if (response.status === 401 || response.status === 403) return "The AI key was not accepted. It may have expired.";
    const { data } = (await response.json()) as { data?: { limit_remaining?: number | null } };
    return typeof data?.limit_remaining === "number" && data.limit_remaining <= 0 ? "The AI account is out of credit." : null;
  } catch {
    return null;
  }
}
