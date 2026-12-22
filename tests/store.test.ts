import { describe, expect, it } from "vitest";
import { exampleData } from "../src/lib/store/appData.ts";
import { isOurKey, loadFrom, saveTo, type Box } from "../src/lib/store/browser.ts";

function box(start: Record<string, string> = {}, broken = false) {
  const items = new Map(Object.entries(start));
  const storage: Box = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { if (broken) throw new DOMException("full", "QuotaExceededError"); items.set(key, value); },
  };
  return { items, storage };
}

describe("saving in this browser", () => {
  it("starts with the examples and gives back exactly what was saved", () => {
    const { storage } = box();
    expect(loadFrom(storage)).toEqual({ data: exampleData(), problem: null });
    const data = { ...exampleData(), usingExampleJobs: false, pastJobs: [] };
    expect(saveTo(storage, data)).toBeNull();
    expect(loadFrom(storage)).toEqual({ data, problem: null });
  });
  it("never throws away data it can't read", () => {
    for (const raw of ["{broken", '{"quotes":"wrong"}']) {
      const { items, storage } = box({ "quote-assistant-v1": raw });
      const { data, problem } = loadFrom(storage);
      expect(data.quotes.length).toBeGreaterThan(0);
      expect(problem).toMatch(/could not be read/);
      expect([...items.entries()].filter(([key, value]) => key.includes("unreadable") && value === raw)).toHaveLength(1);
    }
  });
  it("says so when the browser is full or blocks saving", () => {
    expect(saveTo(box({}, true).storage, exampleData())).toMatch(/Could not save/);
    const blocked: Box = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
    expect(loadFrom(blocked).problem).toMatch(/blocks saving/);
  });
  it("only reacts to its own data", () => {
    expect(isOurKey("quote-assistant-v1")).toBe(true);
    expect(isOurKey("quote-assistant-theme")).toBe(false);
    expect(isOurKey(null)).toBe(false);
  });
});
