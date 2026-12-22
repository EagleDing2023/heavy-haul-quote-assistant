// Saves everything in this browser. Nothing leaves the computer.
import { appDataSchema, exampleData, type AppData } from "./appData.ts";

const KEY = "quote-assistant-v1";

export type Box = Pick<Storage, "getItem" | "setItem">;

export interface Loaded {
  data: AppData;
  /** Set when saved data could not be read. The old data is kept, never thrown away. */
  problem: string | null;
}

export function loadFrom(box: Box): Loaded {
  let raw: string | null;
  try {
    raw = box.getItem(KEY);
  } catch {
    return { data: exampleData(), problem: "This browser blocks saving, so changes will be lost when you close the page." };
  }
  if (raw === null) return { data: exampleData(), problem: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const checked = appDataSchema.safeParse(parsed);
  if (checked.success) return { data: checked.data, problem: null };
  const backup = `${KEY}-unreadable-${Date.now()}`;
  try {
    box.setItem(backup, raw);
  } catch {
    // No room for a copy. The original stays until the next save.
  }
  return { data: exampleData(), problem: `Saved data could not be read, so the examples are shown. The old data is kept in this browser as "${backup}".` };
}

/** Returns a message when saving failed, or null when it worked. */
export function saveTo(box: Box, data: AppData): string | null {
  try {
    box.setItem(KEY, JSON.stringify(data));
    return null;
  } catch {
    return "Could not save. This browser is out of space or blocks saving. Export your quotes before closing the page.";
  }
}

export const isOurKey = (key: string | null) => key === KEY;
