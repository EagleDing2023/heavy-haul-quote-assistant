// Saves everything in the company's own Supabase database, so all staff see the same quotes.
import { z } from "zod";
import { EXAMPLE_SETTINGS } from "../../data/exampleSettings.ts";
import { pastJobSchema, quoteSchema, settingsSchema, type PastJob, type Quote } from "../types.ts";
import { exampleData, type AppData } from "./appData.ts";
import type { Saved, Store } from "./store.ts";

/** The one part of the Supabase client this needs, so the tests can use a small local database instead. */
export interface Database {
  rpc(name: "load_records" | "save_records", args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

const settingsRecord = z.object({ settings: settingsSchema, usingExampleJobs: z.boolean() });
const SCHEMAS = { quote: quoteSchema, "past job": pastJobSchema, settings: settingsRecord };
type Kind = keyof typeof SCHEMAS;

const answerSchema = z.object({
  now: z.string(),
  records: z.array(z.object({ kind: z.enum(["quote", "past job", "settings"]), id: z.string(), data: z.unknown(), version: z.number().int().positive() })),
});

interface Entry {
  kind: Kind;
  id: string;
  /** Null when deleted. Undefined when this version of the app can't read it. */
  value: unknown;
  version: number;
}

const keyOf = (kind: Kind, id: string) => `${kind}/${id}`;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function explain({ code, message }: { code?: string; message: string }): string {
  if (code === "42501") return "This account isn't on the team list yet. Ask the person who set up the app to add you.";
  if (code === "PGRST202" || code === "42883") return "The team database isn't set up yet. Run supabase/schema.sql in it first.";
  if (code?.startsWith("PGRST30") || /jwt/i.test(message)) return "Your sign-in has ended. Reload the page and sign in again.";
  return "Can't reach the team's database. Your last change isn't saved yet. The app keeps trying.";
}

function toRecords(data: AppData): Map<string, { kind: Kind; id: string; value: unknown }> {
  const all: { kind: Kind; id: string; value: unknown }[] = [
    ...data.quotes.map((q) => ({ kind: "quote" as const, id: q.id, value: q })),
    // The made-up example jobs are part of the app, so they are never saved.
    ...(data.usingExampleJobs ? [] : data.pastJobs.map((j) => ({ kind: "past job" as const, id: j.id, value: j }))),
    { kind: "settings", id: "settings", value: { settings: data.settings, usingExampleJobs: data.usingExampleJobs } },
  ];
  return new Map(all.map((r) => [keyOf(r.kind, r.id), r]));
}

export function teamStore(db: Database, everyMs = 20_000): Store {
  const cache = new Map<string, Entry>();
  /** The versions behind each copy of the data that a person has seen. Saving on top of a newer version is refused. */
  const versions = new WeakMap<AppData, Map<string, number>>();
  let last: AppData | null = null;
  let since: string | null = null;

  function build(): AppData {
    const live = [...cache.values()].filter((e) => e.value !== null && e.value !== undefined);
    const of = <T>(kind: Kind) => live.filter((e) => e.kind === kind).map((e) => e.value as T);
    const { settings, usingExampleJobs } = of<z.infer<typeof settingsRecord>>("settings")[0] ?? { settings: EXAMPLE_SETTINGS, usingExampleJobs: true };
    return {
      quotes: of<Quote>("quote").sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      pastJobs: usingExampleJobs ? exampleData().pastJobs : of<PastJob>("past job").sort((a, b) => b.date.localeCompare(a.date)),
      settings, usingExampleJobs,
    };
  }

  return {
    async load() {
      const { data, error } = await db.rpc("load_records", { since });
      if (error) throw new Error(explain(error));
      const { now, records } = answerSchema.parse(data);
      since = now;
      for (const { kind, id, data: value, version } of records) {
        const key = keyOf(kind, id);
        if ((cache.get(key)?.version ?? 0) < version) cache.set(key, { kind, id, version, value: value === null ? null : SCHEMAS[kind].safeParse(value).data });
      }
      const unreadable = [...cache.values()].filter((e) => e.value === undefined).length;
      const problem = unreadable ? `${unreadable} saved ${unreadable === 1 ? "record" : "records"} could not be read, so ${unreadable === 1 ? "it is" : "they are"} not shown. Nothing was deleted.` : null;

      // Nothing new: give back the same copy, so the screen has nothing to redraw.
      const seen = last && versions.get(last);
      if (last && seen && seen.size === cache.size && [...cache].every(([key, e]) => seen.get(key) === e.version)) return { data: last, problem };
      last = build();
      versions.set(last, new Map([...cache].map(([key, e]) => [key, e.version])));
      return { data: last, problem };
    },

    async save(before, after): Promise<Saved> {
      const known = versions.get(before) ?? new Map<string, number>();
      const [old, now] = [toRecords(before), toRecords(after)];
      const changed = [
        ...[...now.values()].filter((r) => { const was = old.get(keyOf(r.kind, r.id)); return was === undefined || !same(was.value, r.value); }),
        ...[...old.values()].filter((r) => !now.has(keyOf(r.kind, r.id))).map((r) => ({ ...r, value: null })),
      ].map((r) => ({ ...r, key: keyOf(r.kind, r.id), version: known.get(keyOf(r.kind, r.id)) ?? 0 }))
        // Always in the same order, so two people saving at once can't block each other.
        .sort((a, b) => (a.key < b.key ? -1 : 1));

      if (changed.length > 0) {
        const { error } = await db.rpc("save_records", { changes: changed.map(({ kind, id, value, version }) => ({ kind, id, data: value, version })) });
        if (error) return error.code === "PT409" ? "outdated" : { problem: explain(error) };
      }
      const next = new Map(known);
      for (const { key, kind, id, value, version } of changed) {
        next.set(key, version + 1);
        if ((cache.get(key)?.version ?? 0) <= version) cache.set(key, { kind, id, value, version: version + 1 });
      }
      versions.set(after, next);
      last = after;
      return "saved";
    },

    watch(onChange) {
      const check = () => { if (document.visibilityState === "visible") onChange(); };
      const timer = setInterval(check, everyMs);
      for (const event of ["focus", "online"]) window.addEventListener(event, check);
      return () => {
        clearInterval(timer);
        for (const event of ["focus", "online"]) window.removeEventListener(event, check);
      };
    },
  };
}
