"use client";
// The four answers a quoter needs first: what is missing, which permit, how many escorts, and roughly how much.
import type { ReactNode } from "react";
import { Icon, list } from "../ui.tsx";
import { formatCents } from "../../lib/cost.ts";
import type { QuoteResult } from "../../lib/quote.ts";

function Answer({ title, value, more, tone = "plain" }: { title: string; value: string; more: ReactNode; tone?: "plain" | "warn" | "price" }) {
  return (
    <div className="border-t border-line p-4 sm:odd:border-r lg:border-r lg:last:border-r-0">
      <dt className="text-muted">{title}</dt>
      <dd>
        <span className={`mt-1 flex items-center gap-2 font-head text-2xl leading-tight font-bold ${tone === "warn" ? "text-warn" : ""}`}>
          {tone === "warn" && <Icon name="alert" className="size-5" />}
          <span className={tone === "price" ? "price" : ""}>{value}</span>
        </span>
        <span className="mt-1 block text-sm text-muted">{more}</span>
      </dd>
    </div>
  );
}

export function Answers({ result }: { result: QuoteResult }) {
  const { ask, permit, escorts, priceCents, used, early, needs } = result;

  const names: Record<string, string> = { "Pickup address": "pickup", "Delivery address": "delivery", "Date the cargo is ready": "ready date" };
  const missing = ask.map((a) => names[a.what] ?? (a.what.startsWith("Who loads") ? "who loads it" : a.what.split(" ")[0]!.toLowerCase()));

  // The customer can't be asked for this one. Staff look it up, because the legal route for a big load differs from a normal map.
  const needsDistance = missing.length === 0 && used.loadedKm === null;

  const over = [permit.oversize === "yes" && "oversize", permit.overweight === "yes" && "overweight"].filter((x): x is string => x !== false);
  const none = permit.oversize === "no" && permit.overweight === "no";
  const fee = permit.feeCents;
  const permitValue = permit.superload === "yes" ? "Superload" : over.length ? capital(list(over)) : none ? "Not needed" : "Not sure yet";
  const permitMore = fee === null ? `Needs ${list(needs.fee)}` : none ? "Within Ontario's legal size and weight" : fee.low === fee.high ? `Ontario fee ${formatCents(fee.high)}` : `Ontario fee ${formatCents(fee.low)} or ${formatCents(fee.high)}, depending on the axle weights`;

  const count = escorts.minimum === null ? "Staff decide" : escorts.minimum === escorts.ifSeparate ? String(escorts.minimum) : `${escorts.minimum} to ${escorts.ifSeparate}`;
  const places = [...new Set(escorts.reasons.map((r) => (r.position === "any" ? "front or rear" : r.position)))];
  const waitingOn = escorts.missing.filter((m) => m !== "total weight");
  const escortMore = escorts.minimum === null ? "Superloads need certified escorts" : `${places.length ? capital(list(places)) : "None needed so far"}${waitingOn.length ? `. Could change: ${waitingOn[0]} not known` : ""}`;

  return (
    <dl className="grid border-b border-line sm:grid-cols-2 lg:grid-cols-4">
      <Answer title="Still missing" value={missing.length ? capital(list(missing.slice(0, 2))) : needsDistance ? "Distance" : "Nothing"} more={missing.length > 2 ? `and ${list(missing.slice(2))}` : missing.length ? "Ask the customer" : needsDistance ? "Look it up on a map" : "Ready to price"} tone={early || needsDistance ? "warn" : "plain"} />
      <Answer title="Ontario permit" value={permitValue} more={permitMore} tone={permit.superload === "yes" ? "warn" : "plain"} />
      <Answer title="Escort vehicles" value={count} more={escortMore} tone={escorts.minimum === null ? "warn" : "plain"} />
      <Answer
        title="Suggested price"
        value={priceCents === null ? "Not yet" : formatCents(priceCents)}
        more={priceCents === null ? `Needs ${list(needs.price)}` : early ? <span className="text-warn">Early estimate. A size is missing.</span> : `Cost plus ${Math.round(used.margin * 100)}% profit`}
        tone={priceCents === null ? "plain" : "price"}
      />
    </dl>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
