// Writes the reply from a template. No AI: the numbers in a price must be exactly the ones a person approved.
import { formatCents } from "./cost.ts";
import { formatLength, formatWeight } from "./measure.ts";
import type { QuoteResult } from "./quote.ts";
import type { Details, Email, Settings } from "./types.ts";

export type ReplyKind = "ask" | "price";

export interface Reply {
  subject: string;
  body: string;
}

const bullets = (lines: string[]) => lines.map((l) => `- ${l}`).join("\n");

/** People in a hurry type "trish" and "oshawa". Only single words, because "our shop in hamilton" needs a person. */
const named = (text: string) => (/^\p{Ll}+$/u.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : text);

/** "our shop in Hamilton" is the customer's shop, so the reply says "your shop in Hamilton". */
const toYou = (place: string) => named(place.trim()).replace(/^(our|my)\b/i, "your");

function sizeLines({ size }: Details): string[] {
  const lines: string[] = [];
  if (size.lengthM !== null) lines.push(`Length: ${formatLength(size.lengthM)}`);
  if (size.widthM !== null) lines.push(`Width: ${formatLength(size.widthM)}`);
  if (size.heightM !== null) lines.push(`Height: ${formatLength(size.heightM)}`);
  if (size.weightKg !== null) lines.push(`Weight: ${formatWeight(size.weightKg)}`);
  return lines;
}

export function writeReply(
  kind: ReplyKind,
  { email, details, settings, result, finalPriceCents }: {
    email: Email;
    details: Details;
    settings: Settings;
    result: QuoteResult;
    finalPriceCents: number | null;
  },
): Reply {
  const firstName = named(details.contactName.trim().split(/\s+/)[0]!);
  const what = details.cargo ? `: ${details.cargo}` : "";
  const route = details.pickup && details.delivery ? `${toYou(details.pickup)} to ${toYou(details.delivery)}` : "";
  const opening = `Hi${firstName ? ` ${firstName}` : ""},\n\nThank you for your request${what}.`;
  const closing = `Thank you,\n${settings.senderName}\n${settings.companyName}`;
  const subject = /^re:/i.test(email.subject.trim()) ? email.subject.trim() : `Re: ${email.subject.trim() || "Your quote request"}`;
  const known = [...(route ? [`Route: ${route}`] : []), ...sizeLines(details)];
  const needed = result.ask.map((a) => `${a.what} (${a.why})`);

  if (kind === "ask") {
    const parts = [opening];
    if (needed.length) parts.push(`To give you a firm price, we still need:\n${bullets(needed)}`);
    if (known.length) parts.push(`Please also check that we have this right:\n${bullets(known)}`);
    parts.push("Once we have this, we will send your price.", closing);
    return { subject, body: parts.join("\n\n") };
  }

  if (finalPriceCents === null) throw new Error("A person must set the price before a price reply is written");
  const { used, permit, escorts } = result;
  const included = ["Truck, trailer, driver and fuel"];
  if (used.permitCents) included.push("Ontario provincial permit");
  if (used.escorts) included.push(`${used.escorts} escort vehicle${used.escorts === 1 ? "" : "s"}`);
  if (used.waitingHours) included.push(`Up to ${used.waitingHours} hours of waiting time`);
  const conditions = ["Taxes, city permits and loading or unloading equipment are extra, unless we agree otherwise."];
  if (permit.oversize !== "no" || permit.overweight !== "no" || escorts.minimum !== 0) conditions.push("Dates depend on permit approval.");
  conditions.push("The price can change if the sizes, weight or route change.", `This price is good for ${settings.quoteValidDays} days.`);

  const early = result.early
    ? `\n\nThis is an early estimate, because we still need:\n${bullets(result.ask.filter((a) => a.neededForPrice).map((a) => a.what))}`
    : "";
  return {
    subject,
    body: [
      opening,
      `Our ${result.early ? "estimated " : ""}price is ${formatCents(finalPriceCents)} plus tax.${early}`,
      `It is based on:\n${bullets(known)}`,
      `It includes:\n${bullets(included)}`,
      `Please note:\n${bullets(conditions)}`,
      closing,
    ].join("\n\n"),
  };
}
