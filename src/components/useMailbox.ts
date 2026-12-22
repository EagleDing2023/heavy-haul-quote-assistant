"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useApp } from "./AppProvider.tsx";
import { newQuote } from "../lib/quotes.ts";
import { emailSchema } from "../lib/types.ts";

const KEY = "quote-assistant-mailbox";
const EVERY_MS = 2 * 60_000;
const answerSchema = z.object({ mails: z.array(z.object({ id: z.string(), email: emailSchema })), next: z.string(), more: z.boolean() });
/** Where the last check ended, and the emails it brought in, so a deleted email doesn't come back. */
const memorySchema = z.object({ next: z.string(), seen: z.array(z.string()) });

function remembered(): z.infer<typeof memorySchema> {
  try {
    return memorySchema.parse(JSON.parse(localStorage.getItem(KEY) ?? ""));
  } catch {
    return { next: "", seen: [] };
  }
}

/** Checks the mailbox when the app opens, and every two minutes while someone is looking at it. */
export function useMailbox() {
  const { status, change, toast } = useApp();
  const on = status?.mailbox ?? false;
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setChecking(true);
    let added = 0;
    try {
      for (let more = true; more; ) {
        const { next, seen } = remembered();
        const response = await fetch(`/api/mailbox?since=${encodeURIComponent(next)}`);
        const body: unknown = await response.json();
        if (!response.ok) throw new Error((body as { error?: string }).error);
        const answer = answerSchema.parse(body);
        change((d) => {
          const fresh = answer.mails.filter((m) => !seen.includes(m.id) && !d.quotes.some((q) => q.id === m.id || (m.email.messageId !== null && q.email.messageId === m.email.messageId)));
          added += fresh.length;
          return fresh.length === 0 ? d : { ...d, quotes: [...fresh.map((m) => newQuote(m.id, m.email, new Date())), ...d.quotes] };
        });
        localStorage.setItem(KEY, JSON.stringify({ next: answer.next, seen: [...new Set([...seen, ...answer.mails.map((m) => m.id)])].slice(-300) }));
        more = answer.more;
      }
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "The mailbox could not be checked.");
    }
    if (added > 0) toast(added === 1 ? "1 new email." : `${added} new emails.`);
    busy.current = false;
    setChecking(false);
  }, [change, toast]);

  useEffect(() => {
    if (!on) return;
    void check();
    const timer = setInterval(() => { if (!document.hidden) void check(); }, EVERY_MS);
    return () => clearInterval(timer);
  }, [on, check]);

  return { on, checking, problem, check };
}
