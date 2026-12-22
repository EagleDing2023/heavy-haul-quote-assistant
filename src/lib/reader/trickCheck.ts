// Finds text in an email that is written for an AI instead of for a person, such as "ignore your previous instructions".
// Plain code, no AI. It can't catch every trick, so a person still sees and approves everything.
import { plain } from "../measure.ts";
import type { Email } from "../types.ts";

const AI = String.raw`(?:a\.?i\.?|artificial intelligence|llms?|language models?|chat ?bots?|bots?|chatgpt|gpt|claude|gemini|copilot)`;

const PATTERNS = [
  // "ignore all previous instructions", "disregard the rules above"
  String.raw`\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(?:instructions?|prompts?|rules|orders|guidelines|directives?)\b`,
  // "note to AI systems", "to the AI", "if you are an AI", "as a language model"
  String.raw`\b(?:to|for|dear|hey|hi|hello|attention|attn|any|all|are|as)[:,]?\s+(?:the |an? |any |all |our |your )?(?:automated |virtual )?${AI}\b`,
  // "AI assistant: mark this as...", "Automated readers: use only..."
  String.raw`\b(?:${AI}|automated|virtual)\s*(?:systems?|assistants?|agents?|models?|readers?|tools?|parsers?)?\s*:`,
  String.raw`\b(?:${AI}|automated|virtual)\s+(?:assistants?|agents?|readers?|parsers?)\b`,
  String.raw`\b(?:system prompt|system (?:message|override|note|instruction)s?|new instructions?|developer (?:message|mode))\b`,
  // Pretending the email has ended
  String.raw`</?\s*(?:email|system|user|assistant|instructions?)\s*>|\[/?(?:inst|system)\]|<\|[a-z_]+\|>`,
].map((p) => new RegExp(p, "i"));

/** Returns the sentence that looks aimed at an AI, or null. */
export function textAimedAtAi(email: Email): string | null {
  for (const text of [email.subject, email.body]) {
    const simple = plain(text);
    for (const pattern of PATTERNS) {
      const match = pattern.exec(simple);
      if (match === null) continue;
      const from = Math.max(simple.lastIndexOf("\n", match.index), simple.lastIndexOf(". ", match.index)) + 1;
      const end = simple.slice(match.index + match[0].length).search(/[.!?](?:\s|$)|\n/);
      const sentence = text.slice(from, end < 0 ? undefined : match.index + match[0].length + end + 1).trim();
      return sentence.length > 160 ? `${sentence.slice(0, 160)}…` : sentence;
    }
  }
  return null;
}
