"use client";
// The customer's email on white paper, with a yellow marker over every detail the AI copied.
import { RECORDED, useApp } from "../AppProvider.tsx";
import { Button, day, Icon } from "../ui.tsx";
import { DETAIL_NAMES, highlight, type DetailKey } from "../../lib/quotes.ts";
import type { Quote } from "../../lib/types.ts";

export function EmailSheet({ quote, active, onActive }: { quote: Quote; active: DetailKey | null; onActive: (key: DetailKey | null, focus?: boolean) => void }) {
  const { readEmail, readState, status } = useApp();
  const { email, reading } = quote;
  const state = readState[quote.id];
  const busy = state !== undefined && "busy" in state;
  let order = 0;

  return (
    <section aria-label="Customer's email" className="min-w-0">
      <div className="drop-shadow-sm">
        <div className="cut-lg bg-paper px-5 pt-5 pb-6 text-ink">
          <p className="pr-8 font-bold">{email.subject || "No subject"}</p>
          <p className="mb-4 text-sm text-[#555]">
            {[email.fromName, email.fromEmail].filter(Boolean).join(", ") || "Pasted email"}{email.receivedAt && `, ${day(email.receivedAt)}`}
          </p>
          <div className="break-words whitespace-pre-wrap" aria-busy={busy}>
            {highlight(email, reading).map((piece, i) => {
              const key = piece.keys[0];
              if (!key) return <span key={i}>{piece.text}</span>;
              const on = active !== null && piece.keys.includes(active);
              return (
                <mark
                  key={i}
                  className={`marker cursor-pointer ${active !== null && !on ? "opacity-45" : ""} ${on ? "outline-2 outline-offset-1 outline-ink" : ""}`}
                  style={{ animationDelay: `${order++ * 60}ms` }}
                  title={piece.keys.map((k) => DETAIL_NAMES[k]).join(", ")}
                  onMouseEnter={() => onActive(key)}
                  onMouseLeave={() => onActive(null)}
                  onClick={() => onActive(key, true)}
                >
                  {piece.text}
                </mark>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
        {busy ? (
          <p role="status">Reading the email…</p>
        ) : (
          <>
            {reading && <p>Read by {reading.readBy}</p>}
            {state && "error" in state && <p className="flex gap-2 text-bad"><Icon name="alert" className="mt-1" />{state.error}</p>}
            {(status?.ai.ready || state) && <Button look="quiet" onClick={() => void readEmail(quote.id)}>{reading?.readBy === RECORDED ? "Read it live" : reading ? "Read again" : "Try again"}</Button>}
          </>
        )}
      </div>
    </section>
  );
}
