"use client";
// Holds everything the screens share: saved data, the AI's state, and short messages.
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AiStatus } from "../lib/aiStatus.ts";
import { applyReading } from "../lib/quotes.ts";
import { merge, SAMPLE_PREFIX, type AppData } from "../lib/store/appData.ts";
import { browserStore, type Store } from "../lib/store/store.ts";
import { readingSchema, type Quote, type Reading } from "../lib/types.ts";
import { list } from "./ui.tsx";

export interface ServerStatus {
  ai: AiStatus;
  mailbox: boolean;
}

interface Toast {
  id: number;
  message: string;
  undo?: () => void;
}

interface App {
  data: AppData;
  change: (update: (data: AppData) => AppData) => void;
  changeQuote: (id: string, update: (quote: Quote) => Quote) => void;
  /** Null until the server has answered. */
  status: ServerStatus | null;
  /** "byItself" means the app reads it because someone opened it. A sample then uses its recorded answer, which is free. */
  readEmail: (id: string, byItself?: boolean) => Promise<void>;
  /** Quotes being read now ("busy") or that could not be read (the reason). */
  readState: Record<string, { busy: true } | { error: string }>;
  toast: (message: string, undo?: () => void) => void;
}

const Context = createContext<App | null>(null);

export function useApp(): App {
  const app = use(Context);
  if (app === null) throw new Error("useApp needs AppProvider around it");
  return app;
}

export const RECORDED = "a recorded answer from Gemini 3.8 Flash";

/** The sample emails were read once in advance, so the app also works with no AI and no internet. */
async function recordedReading(quote: Quote): Promise<Reading | null> {
  if (!quote.id.startsWith(SAMPLE_PREFIX)) return null;
  const [{ default: answers }, { checkAnswer }, { answerSchema }] = await Promise.all([
    import("../data/recordedAnswers.json"), import("../lib/reader/sourceCheck.ts"), import("../lib/reader/answer.ts"),
  ]);
  const answer = answerSchema.safeParse((answers as Record<string, unknown>)[quote.id.slice(SAMPLE_PREFIX.length)]);
  return answer.success ? checkAnswer(quote.email, answer.data, RECORDED) : null;
}

/** Team mode gives its own store, and headers that prove to this app's server who is asking. */
export function AppProvider({ children, store: givenStore, headers, loading }: { children: ReactNode; store?: Store; headers?: () => Promise<Record<string, string>>; loading: ReactNode }) {
  const [store] = useState<Store>(() => givenStore ?? browserStore());
  const [data, setData] = useState<AppData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [readState, setReadState] = useState<App["readState"]>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const latest = useRef<AppData | null>(null);
  const saved = useRef<AppData | null>(null);
  const saving = useRef(false);

  const toast = useCallback((message: string, undo?: () => void) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-2), { id, message, undo }]);
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), Math.max(undo ? 9_000 : 5_000, message.length * 90));
  }, []);

  const load = useCallback(async () => {
    const before = latest.current;
    try {
      const loaded = await store.load();
      // Someone typed while this was loading. Keep their work. The next look picks up the rest.
      if (latest.current !== before) return;
      saved.current = loaded.data;
      latest.current = loaded.data;
      setData(loaded.data);
      setProblem(loaded.problem);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not load your data.");
    }
  }, [store]);

  const save = useCallback(async () => {
    // One save at a time, so an older version can never overwrite a newer one.
    if (saving.current) return;
    saving.current = true;
    let clashes = 0;
    while (saved.current !== null && latest.current !== null && saved.current !== latest.current) {
      const [before, after] = [saved.current, latest.current];
      const result = await store.save(before, after).catch(() => ({ problem: "Could not save. Check your connection." }));
      if (result === "outdated") {
        const newest = await store.load().catch(() => null);
        // My changes stay marked as unsaved, so the next look tries again.
        if (newest === null || ++clashes > 3) break;
        const { data, lost } = merge(before, latest.current, newest.data);
        saved.current = newest.data;
        latest.current = data;
        setData(data);
        if (lost.length > 0) toast(`Someone else changed ${list(lost)} first, so their version is shown. Redo your change if you still want it.`);
        continue;
      }
      setProblem(result === "saved" ? null : result.problem);
      // After a failed save the change stays marked as unsaved, so the next save includes it.
      if (result !== "saved") break;
      saved.current = after;
    }
    saving.current = false;
  }, [store, toast]);

  useEffect(() => {
    void load();
    // Look for changes from others. If something here isn't saved yet, for example after a lost connection, save that first.
    const stop = store.watch(() => void (saved.current === latest.current ? load() : save()));
    const flush = () => void save();
    window.addEventListener("pagehide", flush);
    let again: ReturnType<typeof setTimeout> | undefined;
    const askStatus = () => void fetch("/api/status").then((r) => r.json()).then(setStatus, () => { again = setTimeout(askStatus, 5_000); });
    askStatus();
    return () => {
      stop();
      clearTimeout(again);
      window.removeEventListener("pagehide", flush);
    };
  }, [load, save, store]);

  useEffect(() => {
    if (data === null || data === saved.current) return;
    const timer = setTimeout(() => void save(), 250);
    return () => clearTimeout(timer);
  }, [data, save]);

  const change = useCallback((update: (d: AppData) => AppData) => {
    if (latest.current === null) return;
    latest.current = update(latest.current);
    setData(latest.current);
  }, []);

  const changeQuote = useCallback(
    (id: string, update: (q: Quote) => Quote) =>
      change((d) => ({ ...d, quotes: d.quotes.map((q) => (q.id === id ? { ...update(q), updatedAt: new Date().toISOString() } : q)) })),
    [change],
  );

  const readEmail = useCallback(
    async (id: string, byItself = false) => {
      const quote = latest.current?.quotes.find((q) => q.id === id);
      if (!quote) return;
      setReadState((all) => ({ ...all, [id]: { busy: true } }));
      let reading = byItself ? await recordedReading(quote) : null;
      let error = "";
      if (reading === null) {
        try {
          const response = await fetch("/api/read-email", { method: "POST", headers: { "Content-Type": "application/json", ...(await headers?.()) }, body: JSON.stringify(quote.email) });
          const body: unknown = await response.json();
          if (response.ok) reading = readingSchema.parse(body);
          else error = (body as { error?: string }).error ?? "The email could not be read. Try again.";
        } catch {
          error = "Can't reach the app's server. Check your connection and try again.";
        }
      }
      reading ??= await recordedReading(quote);
      if (reading !== null) {
        const found = reading;
        changeQuote(id, (q) => applyReading(q, found, latest.current?.pastJobs ?? []));
      }
      setReadState(({ [id]: _done, ...rest }) => (reading === null ? { ...rest, [id]: { error } } : rest));
    },
    [changeQuote, headers],
  );

  const app = useMemo(
    () => (data === null ? null : { data, change, changeQuote, status, readEmail, readState, toast }),
    [data, change, changeQuote, status, readEmail, readState, toast],
  );

  return (
    <>
      {problem !== null && (
        <p role="alert" className="border-b-2 border-bad bg-panel px-4 py-2 text-bad lg:px-8">
          {problem}
        </p>
      )}
      {app === null ? loading : <Context value={app}>{children}</Context>}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-center gap-4 border border-accent bg-panel px-4 py-2.5 text-strong">
            <span>{t.message}</span>
            {t.undo && (
              <button type="button" className="font-bold link" onClick={() => { t.undo?.(); setToasts((all) => all.filter((x) => x.id !== t.id)); }}>
                Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
