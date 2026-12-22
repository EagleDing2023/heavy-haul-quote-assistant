"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useApp } from "./AppProvider.tsx";
import { NewQuote } from "./NewQuote.tsx";
import { Workspace } from "./quote/Workspace.tsx";
import { Button, day, Heading, Icon } from "./ui.tsx";
import { useMailbox } from "./useMailbox.ts";
import { formatCents } from "../lib/cost.ts";
import { isoDay, needsFollowUp } from "../lib/quotes.ts";
import { sampleQuotes } from "../lib/store/appData.ts";
import type { Quote } from "../lib/types.ts";

const wideQuery = "(min-width: 64rem)";
const useWideScreen = () =>
  useSyncExternalStore(
    (changed) => { const q = window.matchMedia(wideQuery); q.addEventListener("change", changed); return () => q.removeEventListener("change", changed); },
    () => window.matchMedia(wideQuery).matches,
    () => false,
  );

function groupsOf(quotes: Quote[], today: string): { name: string; quotes: Quote[] }[] {
  const newestFirst = [...quotes].sort((a, b) => b.email.receivedAt.localeCompare(a.email.receivedAt));
  const due = newestFirst.filter((q) => needsFollowUp(q, today));
  return [
    { name: "Follow up today", quotes: due },
    { name: "New", quotes: newestFirst.filter((q) => q.status === "new") },
    { name: "Waiting for customer", quotes: newestFirst.filter((q) => q.status === "waiting" && !due.includes(q)) },
    { name: "Price sent", quotes: newestFirst.filter((q) => q.status === "sent" && !due.includes(q)) },
  ].filter((g) => g.quotes.length > 0);
}

export function Inbox() {
  const { data, change } = useApp();
  const router = useRouter();
  const wide = useWideScreen();
  const mailbox = useMailbox();
  const asked = useSearchParams().get("quote");
  const chosen = data.quotes.some((q) => q.id === asked) ? asked : null;
  const groups = useMemo(() => groupsOf(data.quotes, isoDay(new Date())), [data.quotes]);
  const first = groups[0]?.quotes[0] ?? null;
  const open = data.quotes.find((q) => q.id === chosen) ?? first;
  const show = (id: string) => router.push(`/?quote=${encodeURIComponent(id)}`);

  // On a phone the list is its own page, so its headings move up one level.
  const Group = wide ? "h3" : "h2";
  // The address names the open quote. Without this, approving a quote would jump straight to the next customer.
  const firstId = first?.id ?? null;
  useEffect(() => {
    if (wide && chosen === null && firstId !== null) router.replace(`/?quote=${encodeURIComponent(firstId)}`, { scroll: false });
  }, [wide, chosen, firstId, router]);

  return (
    <div className="lg:grid lg:grid-cols-[19rem_minmax(0,1fr)]">
      <div className={`border-line px-4 py-6 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto lg:border-r lg:pr-0 lg:pl-8 ${chosen ? "hidden" : ""}`}>
        <div className="flex items-start justify-between gap-3 lg:pr-5">
          <Heading level={wide ? 2 : 1}>Inbox</Heading>
          <NewQuote onAdded={show} />
        </div>
        {mailbox.on && (
          <div className="mt-3 lg:pr-5">
            <Button look="quiet" icon="mail" className="-ml-1.5" disabled={mailbox.checking} onClick={() => void mailbox.check()}>{mailbox.checking ? "Checking the mailbox…" : "Check for new email"}</Button>
            {mailbox.problem && <p role="alert" className="mt-1 text-bad">{mailbox.problem}</p>}
          </div>
        )}
        {groups.length === 0 && (
          <div className="mt-6 text-muted lg:pr-5">
            <p>No open quotes. Paste a customer&apos;s email to start one.</p>
            {!data.quotes.some((q) => q.id.startsWith("sample-")) && <button type="button" className="mt-3 link" onClick={() => change((d) => ({ ...d, quotes: [...d.quotes, ...sampleQuotes()] }))}>Or load the sample emails</button>}
          </div>
        )}
        {groups.map((group) => (
          <section key={group.name} className="mt-6">
            <Group className="mb-1 font-sans text-base font-normal text-muted">{group.name}</Group>
            <ul>
              {group.quotes.map((q) => {
                const here = open?.id === q.id;
                return (
                  <li key={q.id} className="border-t border-line last:border-b">
                    <Link href={`/?quote=${encodeURIComponent(q.id)}`} aria-current={here ? "true" : undefined} className={`block border-l-4 py-2.5 pr-4 pl-3 focus-visible:-outline-offset-2 ${here ? "border-yellow lg:bg-panel" : "border-transparent hover:border-edge hover:bg-panel"}`}>
                      <span className="flex justify-between gap-3">
                        <span className={`truncate ${q.reading === null && q.status === "new" ? "font-bold" : ""}`}>{q.email.subject || q.details.cargo || "New quote"}</span>
                        <span className="shrink-0 text-sm text-muted">{day(q.email.receivedAt)}</span>
                      </span>
                      <span className="flex justify-between gap-3 text-sm text-muted">
                        <span className="truncate">{q.email.fromName || q.details.contactName || q.email.fromEmail || "Pasted email"}</span>
                        {q.finalPriceCents ? <span className="shrink-0 tabular-nums">{formatCents(q.finalPriceCents)}</span> : q.reading?.aimedAtAi ? <span className="flex shrink-0 items-center gap-1 text-bad"><Icon name="alert" className="size-3.5" />Suspicious</span> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {data.quotes.some((q) => ["won", "lost", "ignored"].includes(q.status)) && <p className="mt-6"><Link href="/quotes" className="text-muted underline decoration-edge underline-offset-4 hover:text-accent">See finished quotes</Link></p>}
      </div>
      <div className={`px-4 py-6 lg:block lg:px-8 ${chosen ? "" : "hidden"}`}>
        {chosen && <Link href="/" className="mb-4 inline-flex min-h-10 items-center gap-1 text-muted hover:text-accent lg:hidden"><Icon name="back" />Inbox</Link>}
        {open ? <Workspace key={open.id} quote={open} autoRead={chosen !== null || wide} /> : <p className="text-muted">Pick an email, or add a new quote.</p>}
      </div>
    </div>
  );
}
