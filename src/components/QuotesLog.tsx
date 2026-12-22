"use client";
// Every request, who it came from, what it was worth, and what happened. This is the lead log.
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "./AppProvider.tsx";
import { STATUS_NAMES } from "./quote/status.ts";
import { Button, day, Heading, Icon } from "./ui.tsx";
import { formatCents } from "../lib/cost.ts";
import { saveTable } from "../lib/excel.ts";
import { isoDay, needsFollowUp, toPastJob } from "../lib/quotes.ts";
import { SAMPLE_PREFIX } from "../lib/store/appData.ts";
import { quoteStatus, type Quote, type QuoteStatus } from "../lib/types.ts";

const FILTERS: { name: string; has: (q: Quote, today: string) => boolean }[] = [
  { name: "All", has: () => true },
  { name: "Needs follow-up", has: needsFollowUp },
  { name: "Open", has: (q) => ["new", "waiting", "sent"].includes(q.status) },
  { name: "Won", has: (q) => q.status === "won" },
  { name: "Lost", has: (q) => q.status === "lost" },
];

export function QuotesLog() {
  const { data, change, changeQuote, toast } = useApp();
  const [filter, setFilter] = useState(0);
  const today = isoDay(new Date());
  const all = useMemo(() => [...data.quotes].sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt)), [data.quotes]);
  const shown = all.filter((q) => FILTERS[filter]!.has(q, today));
  const won = all.filter((q) => q.status === "won");
  const decided = won.length + all.filter((q) => q.status === "lost").length;
  const wonCents = won.reduce((sum, q) => sum + (q.finalPriceCents ?? 0), 0);

  const setStatus = (q: Quote, status: QuoteStatus) => {
    changeQuote(q.id, (x) => ({ ...x, status, followUpOn: status === "waiting" || status === "sent" ? x.followUpOn : null }));
  };
  const remove = (q: Quote) => {
    change((d) => ({ ...d, quotes: d.quotes.filter((x) => x.id !== q.id) }));
    toast("Quote deleted.", () => change((d) => ({ ...d, quotes: [...d.quotes, q] })));
  };
  const learn = (q: Quote) => {
    const job = toPastJob(q, today);
    if (job === null) return toast("Add the distance, width, weight and price first.");
    // Real jobs and made-up jobs must never be mixed, or the comparison would be worthless.
    const madeUp = q.id.startsWith(SAMPLE_PREFIX);
    if (data.usingExampleJobs && !madeUp) return toast("Import your own past jobs first. Real jobs can't be mixed with the examples.");
    if (!data.usingExampleJobs && madeUp) return toast("This is a sample quote, so it can't join your real past jobs.");
    change((d) => ({ ...d, pastJobs: [job, ...d.pastJobs.filter((j) => j.id !== job.id)] }));
    toast("Added to past jobs. The next comparison will use it.");
  };
  const exportAll = () =>
    saveTable(`quotes-${today}.xlsx`, [
      { name: "Received", width: 12, value: (q: Quote) => q.email.receivedAt.slice(0, 10) },
      { name: "Contact", width: 20, value: (q) => q.details.contactName || q.email.fromName },
      { name: "Company", width: 24, value: (q) => q.details.company },
      { name: "Email", width: 28, value: (q) => q.email.fromEmail },
      { name: "Phone", width: 16, value: (q) => q.details.phone },
      { name: "Cargo", width: 22, value: (q) => q.details.cargo },
      { name: "Pickup", width: 26, value: (q) => q.details.pickup },
      { name: "Delivery", width: 26, value: (q) => q.details.delivery },
      { name: "Distance (km)", width: 13, value: (q) => q.pricing.loadedKm, format: "#,##0" },
      { name: "Length (m)", width: 11, value: (q) => q.details.size.lengthM, format: "0.00" },
      { name: "Width (m)", width: 11, value: (q) => q.details.size.widthM, format: "0.00" },
      { name: "Height (m)", width: 11, value: (q) => q.details.size.heightM, format: "0.00" },
      { name: "Weight (kg)", width: 12, value: (q) => q.details.size.weightKg, format: "#,##0" },
      { name: "Price", width: 13, value: (q) => (q.finalPriceCents === null ? null : q.finalPriceCents / 100), format: "#,##0.00" },
      { name: "Status", width: 20, value: (q) => STATUS_NAMES[q.status] },
      { name: "Follow up on", width: 13, value: (q) => q.followUpOn },
    ], all).catch(() => toast("The Excel file could not be made. Try again."));

  return (
    <div className="space-y-8 px-4 py-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Heading level={1}>Quotes</Heading>
          <p className="mt-4 text-muted">
            {decided > 0 ? <>Won <b className="text-strong">{won.length} of {decided}</b> decided quotes, worth <b className="text-strong">{formatCents(wonCents)}</b>.</> : "Mark quotes as won or lost to see how often you win."}
          </p>
        </div>
        <Button icon="down" onClick={() => void exportAll()} disabled={all.length === 0}>Export to Excel</Button>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1" role="group" aria-label="Show">
        {FILTERS.map((f, i) => (
          <button key={f.name} type="button" aria-pressed={filter === i} className={`border-b-4 py-1.5 ${filter === i ? "border-yellow" : "border-transparent text-muted hover:text-accent"}`} onClick={() => setFilter(i)}>
            {f.name} <span className="text-muted tabular-nums">{all.filter((q) => f.has(q, today)).length}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="text-muted">{all.length === 0 ? <>No quotes yet. <Link href="/" className="link">Start one from the inbox</Link>.</> : "Nothing here."}</p>
      ) : (
        <ul className="border-b border-line">
          {shown.map((q) => {
            const due = needsFollowUp(q, today);
            const { details: d, email } = q;
            const who = d.company || d.contactName || email.fromName || "Unknown sender";
            const label = `${d.cargo || email.subject}, ${who}`;
            return (
              <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 border-t border-line py-3.5 md:grid-cols-[4rem_minmax(0,1.1fr)_minmax(0,1.4fr)_7rem_13rem_auto] md:items-center lg:grid-cols-[4rem_minmax(0,1.1fr)_minmax(0,1.4fr)_7rem_15rem_auto]">
                <span className="text-muted max-md:hidden">{day(email.receivedAt)}</span>
                <span className="min-w-0"><span className="block truncate font-bold">{who}</span><span className="block truncate text-sm text-muted"><span className="md:hidden">{day(email.receivedAt)}, </span>{d.company ? d.contactName : email.fromEmail}</span></span>
                <Link href={`/?quote=${encodeURIComponent(q.id)}`} className="min-w-0 hover:text-accent max-md:order-1 max-md:col-span-2">
                  <span className="block truncate underline decoration-edge underline-offset-4">{d.cargo || email.subject || "Open quote"}</span>
                  <span className="block truncate text-sm text-muted">{d.pickup && d.delivery ? `${d.pickup} to ${d.delivery}` : "Route not known yet"}</span>
                </Link>
                <span className="text-right tabular-nums">{q.finalPriceCents === null ? <span className="text-muted">No price yet</span> : formatCents(q.finalPriceCents)}</span>
                <span className="max-md:order-2">
                  <label className="sr-only" htmlFor={`status-${q.id}`}>Status of {label}</label>
                  <select id={`status-${q.id}`} className="field" value={q.status} onChange={(e) => setStatus(q, quoteStatus.parse(e.target.value))}>
                    {quoteStatus.options.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
                  </select>
                  {q.status === "won" && <Button look="quiet" className="mt-1 -ml-1.5" onClick={() => learn(q)}>Add to past jobs</Button>}
                  {(q.status === "waiting" || q.status === "sent") && (
                    <label className={`mt-1 flex items-center gap-2 text-sm whitespace-nowrap ${due ? "text-warn" : "text-muted"}`}>
                      {due && <Icon name="alert" />}Follow up
                      <input type="date" className="field min-h-8 min-w-0 flex-1 px-1.5 py-0" value={q.followUpOn ?? ""} onChange={(e) => changeQuote(q.id, (x) => ({ ...x, followUpOn: e.target.value || null }))} />
                    </label>
                  )}
                </span>
                <span className="flex items-center justify-end gap-1 max-md:order-3">
                  <button type="button" className="p-2 text-muted hover:text-bad" onClick={() => remove(q)}><Icon name="trash" /><span className="sr-only">Delete {label}</span></button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
