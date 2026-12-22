import type { AppData } from "./appData.ts";
import { isOurKey, loadFrom, saveTo, type Loaded } from "./browser.ts";

/** "outdated" means someone else changed the same thing first, so the newest version must be loaded. */
export type Saved = "saved" | "outdated" | { problem: string };

/** Where the app saves. The browser store needs no account. The team store shares everything between staff. */
export interface Store {
  load(): Promise<Loaded>;
  /** Saves what changed between the two copies. */
  save(before: AppData, after: AppData): Promise<Saved>;
  /** Calls back when it is time to look for changes from someone else, or from another tab. Returns a function that stops watching. */
  watch(onChange: () => void): () => void;
}

export function browserStore(): Store {
  return {
    load: async () => loadFrom(window.localStorage),
    save: async (_before, after) => {
      const problem = saveTo(window.localStorage, after);
      return problem === null ? "saved" : { problem };
    },
    watch(onChange) {
      const listen = (event: StorageEvent) => {
        if (isOurKey(event.key)) onChange();
      };
      window.addEventListener("storage", listen);
      return () => window.removeEventListener("storage", listen);
    },
  };
}
