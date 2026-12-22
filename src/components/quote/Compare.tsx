"use client";
// The second opinion: what jobs like this were charged before.
import { useId } from "react";
import { useApp } from "../AppProvider.tsx";
import { day, Heading, jobSize, list } from "../ui.tsx";
import { formatCents } from "../../lib/cost.ts";
import type { QuoteResult } from "../../lib/quote.ts";

const short = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-CA")}`;

export function Compare({ result }: { result: QuoteResult }) {
  const { data } = useApp();
  const id = useId();
  const { comparison, priceCents, needs } = result;
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Heading id={id}>What jobs like this cost before</Heading>
      <div className="mt-4">
        {comparison === null ? (
          <p className="text-muted">Needs {list(needs.comparison)}.</p>
        ) : comparison.status === "not enough" ? (
          <p className="text-muted">{comparison.reason} Use the cost-based price and your own judgement.</p>
        ) : (
          <>
            <p>
              Based on {comparison.jobsUsed} {data.usingExampleJobs ? "example" : "past"} jobs, about 8 in 10 jobs like this land between <b>{short(comparison.lowCents)}</b> and <b>{short(comparison.highCents)}</b>.
            </p>
            <Range low={comparison.lowCents} middle={comparison.middleCents} high={comparison.highCents} price={priceCents} />
            <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Most similar past jobs">
              <table className="w-full text-left">
                <caption className="pb-2 text-left text-muted">Most similar past jobs</caption>
                <thead className="text-muted"><tr className="border-b border-line [&>th]:py-1.5 [&>th]:font-normal"><th>Route</th><th className="text-right max-sm:hidden">km</th><th className="text-right max-sm:hidden">Width</th><th className="text-right max-sm:hidden">Weight</th><th className="text-right">Price</th></tr></thead>
                <tbody className="tabular-nums">
                  {comparison.similar.map(({ job }) => (
                    <tr key={job.id} className="border-b border-line [&>td]:py-1.5">
                      <td className="pr-3">{job.pickup.split(",")[0]} to {job.delivery.split(",")[0]}<span className="block text-sm text-muted">{day(job.date)}</span><span className="block text-sm text-muted sm:hidden">{jobSize(job)}</span></td>
                      <td className="text-right max-sm:hidden">{Math.round(job.km).toLocaleString("en-CA")}</td>
                      <td className="text-right max-sm:hidden">{job.widthM.toFixed(2)} m</td>
                      <td className="text-right max-sm:hidden">{(job.weightKg / 1000).toFixed(1)} t</td>
                      <td className="text-right">{formatCents(job.priceCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Range({ low, middle, high, price }: { low: number; middle: number; high: number; price: number | null }) {
  const all = [low, high, ...(price === null ? [] : [price])];
  const pad = (Math.max(...all) - Math.min(...all)) * 0.12;
  const [from, to] = [Math.min(...all) - pad, Math.max(...all) + pad];
  const share = (cents: number) => ((cents - from) / (to - from)) * 100;
  const at = (cents: number) => `${share(cents)}%`;
  /** Near an edge the label hangs inwards, so it never leaves the screen. */
  const label = (cents: number) => (share(cents) > 75 ? { right: `${100 - share(cents)}%` } : share(cents) < 25 ? { left: at(cents) } : { left: at(cents), transform: "translateX(-50%)" });
  const outside = price !== null && (price < low || price > high);
  // A price far away squeezes the range, so three labels would overlap.
  const squeezed = share(high) - share(low) < 45;
  return (
    <div className="relative mt-11 mb-9 h-3" role="img" aria-label={`Range ${short(low)} to ${short(high)}, middle ${short(middle)}${price === null ? "" : `. Your cost-based price is ${short(price)}`}`}>
      <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
      <div className="absolute inset-y-0 bg-edge" style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
      <div className="absolute -inset-y-1 w-0.5 bg-strong" style={{ left: at(middle) }} />
      {squeezed ? (
        <span className="absolute top-5 text-sm whitespace-nowrap text-muted tabular-nums" style={label(middle)}>{short(low)} to {short(high)}</span>
      ) : (
        [low, middle, high].map((cents, i) => <span key={i} className="absolute top-5 -translate-x-1/2 text-sm text-muted tabular-nums" style={{ left: at(cents) }}>{short(cents)}</span>)
      )}
      {price !== null && (
        <>
          <span className={`absolute -top-9 text-sm font-bold whitespace-nowrap ${outside ? "text-warn" : "text-accent"}`} style={label(price)}>{short(price)} suggested</span>
          <span className={`absolute -top-2.5 h-7 w-1 -translate-x-1/2 outline-1 outline-ink ${outside ? "bg-warn" : "bg-yellow"}`} style={{ left: at(price) }} />
        </>
      )}
    </div>
  );
}
