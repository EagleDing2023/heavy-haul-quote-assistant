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
  if (setup.provider === "openrouter") return { ready: true, model: setup.model, where: "online", problem: null };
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
