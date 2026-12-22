"use client";
// Where a person sets the price and approves the reply. The app never sends anything by itself.
import { useId, useState } from "react";
import { useApp } from "../AppProvider.tsx";
import { Button, day, Heading, Icon, NumberBox } from "../ui.tsx";
import { formatCents } from "../../lib/cost.ts";
import type { QuoteResult } from "../../lib/quote.ts";
import { addWorkingDays, DETAIL_NAMES, thingsToCheck } from "../../lib/quotes.ts";
import { writeReply, type ReplyKind } from "../../lib/reply.ts";
import type { Quote } from "../../lib/types.ts";

/** Longer links are cut off by some email programs. */
const LONGEST_LINK = 1_900;

export function ReplyBox({ quote, result }: { quote: Quote; result: QuoteResult }) {
  const { data, changeQuote, status, toast } = useApp();
  const id = useId();
  const [picked, setPicked] = useState<ReplyKind | null>(null);
  const [saving, setSaving] = useState(false);
  const kind = picked ?? quote.reply?.kind ?? (result.early ? "ask" : "price");
  const price = quote.finalPriceCents;
  const toCheck = thingsToCheck(quote).map((k) => DETAIL_NAMES[k].toLowerCase());

  const ready = kind === "ask" ? result.ask.length > 0 : price !== null && price > 0;
  const template = ready ? writeReply(kind, { email: quote.email, details: quote.details, settings: data.settings, result, finalPriceCents: price }) : null;
  const edited = quote.reply?.kind === kind ? quote.reply : null;
  const outOfDate = edited !== null && template !== null && edited.basedOn !== template.body;
  const text = edited ?? template;

  const blocked =
    kind === "ask" && result.ask.length === 0 ? "Nothing is missing, so there is nothing to ask."
    : kind === "price" && toCheck.length > 0 ? `First check the ${toCheck.join(", ")} under "What the customer told us".`
    : kind === "price" && !ready ? "Type your price to write the reply."
    : outOfDate ? "The numbers changed after you edited this reply."
    : null;

  const approve = (what: string) => {
    const before = quote;
    const followUpOn = addWorkingDays(new Date(), data.settings.followUpDays);
    changeQuote(quote.id, (q) => ({ ...q, status: kind === "ask" ? "waiting" : "sent", followUpOn }));
    toast(`${what} Follow-up reminder set for ${day(followUpOn)}.`, () => changeQuote(quote.id, () => before));
  };
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text.body);
      approve("Reply copied. Paste it into your email.");
    } catch {
      toast("This browser blocked copying. Select the text and copy it yourself.");
    }
  };
  const openEmail = () => {
    if (!text) return;
    const link = (body: string) => `mailto:${encodeURIComponent(quote.email.fromEmail)}?subject=${encodeURIComponent(text.subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
    const full = link(text.body.replaceAll("\n", "\r\n"));
    if (full.length <= LONGEST_LINK) {
      window.location.href = full;
      approve("Opened in your email program.");
    } else {
      void navigator.clipboard.writeText(text.body).then(() => approve("The reply is long, so it was copied. Paste it into the email that just opened."), () => toast("Copy the reply yourself, then paste it into the email."));
      window.location.href = link("");
    }
  };
  const saveDraft = async () => {
    if (!text) return;
    setSaving(true);
    try {
      const response = await fetch("/api/mailbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: quote.email.fromEmail, subject: text.subject, body: text.body, inReplyTo: quote.email.messageId }) });
      if (response.ok) approve("Saved in your Drafts folder. Open it there to send it.");
      else toast(((await response.json()) as { error?: string }).error ?? "The draft could not be saved.");
    } catch {
      toast("The draft could not be saved. Check your connection.");
    }
    setSaving(false);
  };

  const profit = price !== null && price > 0 && result.cost.totalCents !== null ? price - result.cost.totalCents : null;
  const canDraft = status?.mailbox && quote.email.messageId !== null;

  return (
    <section aria-labelledby={id} id="reply" className="scroll-mt-6">
      <Heading id={id}>Reply to the customer</Heading>
      <div className="mt-5 grid gap-x-10 gap-y-6 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-muted">What do you want to send?</legend>
            <div className="grid gap-2">
              {([["ask", "Ask for the missing details", result.ask.length ? `${result.ask.length} to ask about` : "Nothing is missing"], ["price", "Send a price", result.early ? "As an early estimate" : "Everything needed is here"]] as const).map(([value, name, more]) => (
                <label key={value} className={`flex cursor-pointer items-start gap-3 border p-3 ${kind === value ? "border-accent bg-panel" : "border-line hover:border-edge"}`}>
                  <input type="radio" name={`${id}kind`} className="mt-1 size-4 accent-accent" checked={kind === value} onChange={() => setPicked(value)} />
                  <span>{name}<span className="block text-sm text-muted">{more}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          {kind === "price" && (
            <div>
              <NumberBox label="Your price, before tax" hideLabel={false} prefix="$" decimals={2} value={price === null ? null : price / 100} onChange={(v) => changeQuote(quote.id, (q) => ({ ...q, finalPriceCents: v === null ? null : Math.round(v * 100) }))} />
              {profit !== null && price !== null && (
                <p className={`mt-1.5 ${profit < 0 ? "text-bad" : "text-muted"}`}>{profit < 0 ? `This is ${formatCents(-profit)} below your cost.` : `Leaves ${formatCents(profit)} profit, ${((profit / price) * 100).toFixed(1)}% of the price.`}</p>
              )}
              {result.priceCents !== null && price !== result.priceCents && (
                <Button look="quiet" className="-ml-1.5 mt-1" onClick={() => changeQuote(quote.id, (q) => ({ ...q, finalPriceCents: result.priceCents }))}>Use the suggested {formatCents(result.priceCents)}</Button>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0">
          {text && (
            <>
              <label htmlFor={`${id}text`} className="mb-1 block text-muted">{text.subject}</label>
              <textarea
                id={`${id}text`} className="field field-sizing-content min-h-60 resize-y py-3 leading-relaxed" value={text.body}
                onChange={(e) => { const body = e.target.value; if (template) changeQuote(quote.id, (q) => ({ ...q, reply: { kind, subject: template.subject, body, basedOn: edited && outOfDate ? edited.basedOn : template.body } })); }}
              />
            </>
          )}
          {blocked && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-warn">
              <p className="flex gap-2"><Icon name="alert" className="mt-1" />{blocked}</p>
            </div>
          )}
          {edited && (
            <div className="mt-2 flex flex-wrap gap-x-4">
              <Button look="quiet" icon="undo" className="-ml-1.5" onClick={() => changeQuote(quote.id, (q) => ({ ...q, reply: null }))}>Rewrite it with the current numbers</Button>
              {outOfDate && template && <Button look="quiet" onClick={() => changeQuote(quote.id, (q) => (q.reply ? { ...q, reply: { ...q.reply, basedOn: template.body } } : q))}>My text is still right</Button>}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            {canDraft && <Button look="main" icon="mail" disabled={blocked !== null || saving} onClick={() => void saveDraft()}>{saving ? "Saving…" : "Approve and save as draft"}</Button>}
            <Button look={canDraft ? "outline" : "main"} icon="copy" disabled={blocked !== null} onClick={() => void copy()}>Approve and copy</Button>
            <Button icon="mail" disabled={blocked !== null || !quote.email.fromEmail} onClick={openEmail}>Open in email program</Button>
          </div>
          <p className="mt-3 text-sm text-muted">Nothing is sent from here. You send it from your own email.</p>
        </div>
      </div>
    </section>
  );
}
