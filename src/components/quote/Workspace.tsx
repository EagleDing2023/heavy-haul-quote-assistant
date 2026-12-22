"use client";
// One quote, from the customer's email to the approved reply.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../AppProvider.tsx";
import { Button, day, Notice } from "../ui.tsx";
import { Answers } from "./Answers.tsx";
import { Compare } from "./Compare.tsx";
import { EmailSheet } from "./EmailSheet.tsx";
import { Facts } from "./Facts.tsx";
import { LoadDrawing } from "./LoadDrawing.tsx";
import { PriceBuilder } from "./PriceBuilder.tsx";
import { ReplyBox } from "./ReplyBox.tsx";
import { STATUS_NAMES } from "./status.ts";
import { buildQuote, type QuoteResult } from "../../lib/quote.ts";
import { DETAIL_NAMES, earlierQuote, moreThanOneLoad, nextStep, thingsToCheck, type DetailKey } from "../../lib/quotes.ts";
import { quoteStatus, type Quote } from "../../lib/types.ts";

function whatNext(quote: Quote, result: QuoteResult): { text: string; to: string | null } {
  const step = nextStep(quote, result);
  const check = thingsToCheck(quote).map((k) => DETAIL_NAMES[k].toLowerCase());
  switch (step) {
    case "read": return { text: "Fill in what the customer told us", to: "facts" };
    case "check": return { text: `Check the ${check.length > 2 ? `${check.slice(0, 2).join(", ")} and ${check.length - 2} more` : check.join(" and ")}`, to: "facts" };
    case "ask": return { text: "Ask the customer for the missing details", to: "reply" };
    case "distance": return { text: "Look up the distance", to: "price" };
    case "price": return { text: "Look over the costs, then set your price", to: "price" };
    case "reply": return { text: "Approve the reply", to: "reply" };
    case "follow up": return { text: quote.followUpOn ? `Follow up on ${day(quote.followUpOn)}` : "Wait for the customer", to: null };
    case "done": return { text: STATUS_NAMES[quote.status], to: null };
  }
}

export function Workspace({ quote, autoRead }: { quote: Quote; autoRead: boolean }) {
  const { data, changeQuote, readEmail, readState, status, toast } = useApp();
  const [active, setActive] = useState<DetailKey | null>(null);
  const [focusOn, setFocusOn] = useState<{ key: DetailKey } | null>(null);
  const result = useMemo(() => buildQuote(quote.details, quote.pricing, data.settings, data.pastJobs), [quote.details, quote.pricing, data.settings, data.pastJobs]);

  // A new email is read as soon as someone opens it.
  const mustRead = autoRead && quote.reading === null && quote.status === "new" && status !== null && readState[quote.id] === undefined && quote.details.cargo === "";
  useEffect(() => {
    if (mustRead) void readEmail(quote.id);
  }, [mustRead, quote.id, readEmail]);

  const { reading, details, email } = quote;
  const busy = readState[quote.id] !== undefined && "busy" in readState[quote.id]!;
  const next = whatNext(quote, result);
  const more = moreThanOneLoad(reading);
  const earlier = earlierQuote(quote, data.quotes);
  const setStatus = (value: Quote["status"]) => changeQuote(quote.id, (q) => ({ ...q, status: value, followUpOn: value === "waiting" || value === "sent" ? q.followUpOn : null }));
  const title = details.cargo ? details.cargo.charAt(0).toUpperCase() + details.cargo.slice(1) : email.subject || "New quote";

  return (
    <article className="space-y-10 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-96">
          <h1 className="text-4xl break-words lg:text-5xl">{title}</h1>
          <p className="mt-2 text-lg text-muted">{details.pickup && details.delivery ? <>From {details.pickup} to {details.delivery}</> : [email.fromName, details.company].filter(Boolean).join(", ")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {busy ? <p className="text-muted">Reading the email…</p> : next.to ? <a href={`#${next.to}`} className="cut inline-flex min-h-11 items-center bg-yellow px-5 font-bold text-ink hover:bg-press">{next.text}</a> : <p className="text-muted">{next.text}</p>}
          <label className="sr-only" htmlFor="status">Status</label>
          <select id="status" className="field min-h-11 w-auto" value={quote.status} onChange={(e) => setStatus(quoteStatus.parse(e.target.value))}>
            {quoteStatus.options.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
          </select>
        </div>
      </header>

      {(reading?.aimedAtAi || earlier || (reading && !reading.isQuoteRequest) || more || result.warnings.length > 0) && (
        <div className="space-y-2">
          {reading?.aimedAtAi && <Notice tone="bad"><b>This email tries to give orders to an AI:</b> &ldquo;{reading.aimedAtAi}&rdquo; Compare every value with the email before you use it.</Notice>}
          {earlier && (
            <Notice tone="plain">
              {email.fromName || email.fromEmail} already has an open quote: <Link href={`/?quote=${encodeURIComponent(earlier.id)}`} className="link">{earlier.details.cargo || earlier.email.subject || "open it"}</Link>. If this email answers a question about it, type the new details there.
            </Notice>
          )}
          {reading && !reading.isQuoteRequest && quote.status === "new" && (
            <Notice tone="plain" action={<Button onClick={() => { setStatus("ignored"); toast("Moved to done.", () => setStatus("new")); }}>Not a quote, file it</Button>}>This doesn&apos;t look like a request for a price.</Notice>
          )}
          {more && <Notice tone="warn">{more}</Notice>}
          {result.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
        </div>
      )}

      <section aria-label="The load" className="border border-line bg-panel">
        <div className="px-3 pt-4 sm:px-6">
          <LoadDrawing cargo={details.size} trailer={result.trailer} loaded={result.loaded} stand={data.settings.trailers.find((t) => t.behindDeckM > 0) ?? data.settings.trailers[0]!} />
        </div>
        <Answers result={result} />
      </section>

      <div id="facts" className="grid scroll-mt-6 items-start gap-10 xl:grid-cols-2">
        <div className="xl:sticky xl:top-6">
          <EmailSheet quote={quote} active={active} onActive={(key, focus) => { setActive(key); if (key && focus) setFocusOn({ key }); }} />
        </div>
        <Facts quote={quote} active={active} onActive={setActive} focusOn={focusOn} />
      </div>

      <div id="price" className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)] items-start gap-10 2xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <PriceBuilder quote={quote} result={result} />
        <Compare result={result} />
      </div>

      <ReplyBox key={quote.id} quote={quote} result={result} />
    </article>
  );
}
