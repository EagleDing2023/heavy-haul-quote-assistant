"use client";
// The form with everything the customer told us. Each value shows whether it came from the email and whether a person must check it.
import { useEffect, useId, useRef, useState } from "react";
import { useApp } from "../AppProvider.tsx";
import { Button, Heading, Icon } from "../ui.tsx";
import { formatLength, formatWeight, parseLength, parseWeight } from "../../lib/measure.ts";
import { DETAIL_NAMES, detailState, detailValue, SIZE_KEYS, type DetailKey, type DetailState, type SizeKey } from "../../lib/quotes.ts";
import type { Details, Quote } from "../../lib/types.ts";

const MARKS: Record<DetailState, { icon: "check" | "alert" | "unknown" | "pencil"; colour: string; words: string }> = {
  found: { icon: "check", colour: "text-good", words: "Copied from the email" },
  confirmed: { icon: "check", colour: "text-good", words: "You checked this" },
  typed: { icon: "pencil", colour: "text-muted", words: "Typed in" },
  check: { icon: "alert", colour: "text-warn", words: "Please check" },
  empty: { icon: "unknown", colour: "text-muted", words: "Not in the email" },
};

const isSize = (key: DetailKey): key is SizeKey => (SIZE_KEYS as readonly string[]).includes(key);
const showSize = (key: SizeKey, value: number | null) => (value === null ? "" : key === "weightKg" ? `${Math.round(value).toLocaleString("en-CA")} kg` : `${value.toFixed(2)} m`);

function SizeInput({ id, name, value, describedBy, onSave, onFocus, onBlur }: { id: string; name: SizeKey; value: number | null; describedBy: string; onSave: (v: number | null) => void; onFocus: () => void; onBlur: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const save = (typed: string) => {
    if (typed.trim() === "") return onSave(null), setWrong(null), setText(null);
    if (typed === showSize(name, value)) return setText(null), setWrong(null);
    const parsed = name === "weightKg" ? parseWeight(typed, "kg") : parseLength(typed, "m");
    if (!parsed.ok) return setWrong(name === "weightKg" ? "Type a weight, such as 60 tonnes or 132,000 lbs." : "Type a size, such as 4.7 m or 15'6\"."), undefined;
    onSave(parsed.value);
    setWrong(null);
    setText(null);
  };
  const other = value === null ? "" : (name === "weightKg" ? formatWeight(value) : formatLength(value)).match(/\((.+)\)/)?.[1];
  return (
    <>
      <div className="flex items-center gap-3">
        <input
          id={id} className="field tabular-nums aria-invalid:border-bad" autoComplete="off" aria-invalid={wrong !== null} aria-describedby={describedBy}
          placeholder={name === "weightKg" ? "kg, lbs or tonnes" : "m, or feet and inches"}
          value={text ?? showSize(name, value)}
          onFocus={onFocus} onChange={(e) => setText(e.target.value)}
          onBlur={(e) => { save(e.target.value); onBlur(); }}
          onKeyDown={(e) => { if (e.key === "Enter") save(e.currentTarget.value); }}
        />
        <span className="w-24 shrink-0 text-muted tabular-nums">{other}</span>
      </div>
      {wrong && <p className="mt-1 text-bad">{wrong}</p>}
    </>
  );
}

export function Facts({ quote, active, onActive, focusOn }: { quote: Quote; active: DetailKey | null; onActive: (key: DetailKey | null) => void; focusOn: { key: DetailKey } | null }) {
  const { changeQuote } = useApp();
  const base = useId();
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOn) form.current?.querySelector<HTMLInputElement>(`[id="${base}${focusOn.key}"]`)?.focus();
  }, [focusOn, base]);

  const set = (key: DetailKey, value: string | number | null) =>
    changeQuote(quote.id, (q) => {
      const details: Details = isSize(key) ? { ...q.details, size: { ...q.details.size, [key]: value } } : { ...q.details, [key]: value ?? "" };
      return { ...q, details, confirmed: q.confirmed.filter((k) => k !== key) };
    });
  const confirm = (key: DetailKey) => changeQuote(quote.id, (q) => ({ ...q, confirmed: [...q.confirmed, key] }));

  const row = (key: DetailKey) => {
    const state = detailState(quote, key);
    const mark = MARKS[state];
    const id = `${base}${key}`;
    const note = state === "check" ? quote.reading?.[key].note : null;
    const value = detailValue(quote.details, key);
    return (
      <div key={key} className={`grid grid-cols-[5.5rem_minmax(0,1fr)_1.25rem] items-start gap-x-3 border-l-2 py-1 pl-3 ${active === key ? "border-yellow" : "border-transparent"}`} onMouseEnter={() => onActive(key)} onMouseLeave={() => onActive(null)}>
        <label htmlFor={id} className="pt-2 text-muted">{DETAIL_NAMES[key]}</label>
        <div className="min-w-0">
          {isSize(key) ? (
            <SizeInput key={`${quote.id}${key}`} id={id} name={key} value={value as number | null} describedBy={`${id}-state`} onSave={(v) => { if (v !== value) set(key, v); }} onFocus={() => onActive(key)} onBlur={() => onActive(null)} />
          ) : (
            <input id={id} className="field" autoComplete="off" aria-describedby={`${id}-state`} value={value as string} onFocus={() => onActive(key)} onBlur={() => onActive(null)} onChange={(e) => set(key, e.target.value)} />
          )}
          {note && (
            <div className="mt-1.5 mb-1 text-warn">
              <p>{note}</p>
              {value !== null && value !== "" && <Button look="quiet" icon="check" className="-ml-1.5 text-strong" onClick={() => confirm(key)}>{DETAIL_NAMES[key]} is right</Button>}
              {(value === null || value === "") && <Button look="quiet" icon="check" className="-ml-1.5 text-strong" onClick={() => confirm(key)}>It really is missing</Button>}
            </div>
          )}
        </div>
        <span id={`${id}-state`} className={`pt-3 ${mark.colour}`} title={mark.words}>
          <Icon name={mark.icon} />
          <span className="sr-only">{mark.words}</span>
        </span>
      </div>
    );
  };

  return (
    <section aria-labelledby={`${base}title`} ref={form} className="min-w-0">
      <Heading id={`${base}title`}>What the customer told us</Heading>
      <div className="mt-4 -ml-3">
        {(["cargo", "lengthM", "widthM", "heightM", "weightKg", "pickup", "delivery", "readyDate", "loading"] as const).map(row)}
        <div className="my-3 ml-3 border-t border-line" />
        {(["contactName", "company", "phone"] as const).map(row)}
      </div>
    </section>
  );
}
