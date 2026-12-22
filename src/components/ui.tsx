"use client";
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { PastJob } from "../lib/types.ts";

const PATHS = {
  check: "M4 10.5l4 4 8-9",
  alert: "M10 3l8 14H2zM10 8v4.500M10 14.600v.1",
  unknown: "M7 7.500a3 3 0 1 1 4 2.800c-.7.300-1 .8-1 1.700M10 15v.1",
  plus: "M10 3.500v13M3.500 10h13",
  undo: "M4 8h8a4 4 0 0 1 0 8H7M4 8l3.500-3.500M4 8l3.500 3.500",
  copy: "M7 7h9v9H7zM4 13V4h9",
  mail: "M2.500 5h15v10h-15zM3 5.500l7 5.500 7-5.500",
  file: "M5 2.500h6l4 4v11H5zM11 2.500v4h4",
  trash: "M4 6h12M8 6V4h4v2M6 6l.7 10.500h6.600L14 6",
  out: "M8 4H4v12h12v-4M11 4h5v5M16 4l-7 7",
  back: "M12.500 4l-6 6 6 6",
  down: "M10 3v10M5.500 9l4.500 4.500L14.500 9M4 17h12",
  pencil: "M4 16l.8-3.500L13.500 3.800l2.700 2.700L7.500 15.200z",
  sun: "M10 6.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0-7zM10 1.800v1.200M10 17v1.200M1.800 10H3M17 10h1.200M4.200 4.200l.9.900M14.900 14.900l.9.900M4.200 15.800l.9-.900M14.900 5.100l.9-.900",
  moon: "M16.500 12.200A7 7 0 1 1 7.800 3.500a5.600 5.600 0 0 0 8.700 8.700z",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${/(^|\s)size-/.test(className) ? "" : "size-4"} ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "main" | "outline" | "quiet"; icon?: IconName };

export function Button({ look = "outline", icon, className = "", children, ...rest }: ButtonProps) {
  const looks = {
    main: "cut min-h-11 bg-yellow px-5 font-bold text-ink hover:bg-press focus-visible:-outline-offset-4 focus-visible:outline-ink disabled:bg-line disabled:text-muted",
    outline: "min-h-10 border border-edge px-3.5 text-strong hover:border-accent hover:text-accent disabled:border-line disabled:text-edge",
    quiet: "min-h-8 px-1.5 text-muted underline decoration-edge underline-offset-4 hover:text-accent disabled:text-edge",
  };
  return (
    <button type="button" className={`inline-flex items-center justify-center gap-2 ${looks[look]} ${className}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** A heading with a short yellow bar under it. */
export function Heading({ level = 2, children, id }: { level?: 1 | 2; children: ReactNode; id?: string }) {
  const Tag = level === 1 ? "h1" : "h2";
  return (
    <Tag id={id} className={level === 1 ? "text-4xl lg:text-5xl" : "text-2xl"}>
      {children}
      <span className={`mt-2.5 block h-1 bg-yellow ${level === 1 ? "w-14" : "w-8"}`} aria-hidden="true" />
    </Tag>
  );
}

export function Notice({ tone, children, action }: { tone: "warn" | "bad" | "plain"; children: ReactNode; action?: ReactNode }) {
  const colour = { warn: "border-warn text-warn", bad: "border-bad text-bad", plain: "border-edge text-muted" }[tone];
  return (
    <div className={`flex flex-wrap items-start gap-x-3 gap-y-2 border-l-4 bg-panel px-3.5 py-2.5 ${colour}`}>
      {tone !== "plain" && <Icon name="alert" className="mt-0.5 size-5" />}
      <div className="min-w-0 flex-1 basis-60 text-strong">{children}</div>
      {action}
    </div>
  );
}

/**
 * A box for a number that the app can also work out by itself.
 * Null means "worked out". Emptying the box, or pressing the arrow, goes back to that.
 */
export function NumberBox({
  label, value, auto, onChange, prefix, suffix, decimals = 0, max = 10_000_000, className = "", hideLabel = true,
}: {
  label: string;
  value: number | null;
  auto?: number | null;
  onChange: (value: number | null) => void;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  max?: number;
  className?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const shown = value ?? auto ?? null;
  const written = shown === null ? "" : shown.toLocaleString("en-CA", { minimumFractionDigits: prefix === "$" ? decimals : 0, maximumFractionDigits: decimals });
  const wrong = text === null || text.trim() === "" ? null : problemWith(text, decimals, max);
  const canReset = value !== null && auto !== undefined && auto !== null && value !== auto;
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block text-muted"}>
        {label}
      </label>
      <div className={`relative grid items-center gap-1.5 ${hideLabel ? "grid-cols-[minmax(0,1fr)_2.5rem_1rem]" : "grid-cols-[minmax(0,12rem)_1fr]"}`}>
        {prefix && <span className="pointer-events-none absolute left-2.5 text-muted">{prefix}</span>}
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className="field text-right tabular-nums aria-invalid:border-bad"
          aria-invalid={wrong !== null}
          value={text ?? written}
          // Selects the old number, so typing replaces it. The text itself must not change here: that would drop the selection.
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const next = e.target.value;
            setText(next);
            if (next.trim() === "") onChange(null);
            else if (problemWith(next, decimals, max) === null) onChange(parse(next));
          }}
          onBlur={() => setText(null)}
        />
        <span className="text-muted">{suffix}</span>
        {auto !== undefined && (
          <button type="button" className={`-m-1.5 p-1.5 text-accent hover:text-strong ${canReset ? "" : "invisible"}`} title={`Go back to ${auto?.toLocaleString("en-CA")}`} onClick={() => onChange(null)}>
            <Icon name="undo" />
            <span className="sr-only">Reset {label}</span>
          </button>
        )}
      </div>
      {wrong && <p className="mt-1 text-bad">{wrong}</p>}
    </div>
  );
}

/** What you see is what is used, so a number that would have to be rounded is refused. */
function problemWith(text: string, decimals: number, max: number): string | null {
  const value = parse(text);
  if (value === null || value > max) return `Type a number${max < 10_000_000 ? ` up to ${max.toLocaleString("en-CA")}` : ""}.`;
  if (Math.abs(value - Number(value.toFixed(decimals))) > 1e-9) return decimals === 0 ? "Type a whole number." : `Use at most ${decimals} ${decimals === 1 ? "decimal" : "decimals"}.`;
  return null;
}

function parse(text: string): number | null {
  const digits = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d*)?$|^\.\d+$/.test(digits) ? Number(digits) : null;
}

/** One line that stands in for the size columns on a phone. */
export const jobSize = (job: PastJob) => `${Math.round(job.km).toLocaleString("en-CA")} km, ${job.widthM.toFixed(2)} m wide, ${(job.weightKg / 1000).toFixed(1)} t`;

/** "a", "a and b", "a, b and c" */
export const list = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

export const day = (iso: string) => {
  // A plain date such as 2026-12-24 is a calendar day, so it must not shift with the time zone.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
