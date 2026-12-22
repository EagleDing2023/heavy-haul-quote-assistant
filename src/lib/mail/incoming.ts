// Turns pasted text or an email file into the one shape the app works with.
import PostalMime from "postal-mime";
import type { Email } from "../types.ts";

/** Email programs copy a few header lines above the message. Uses them when they are there. */
export function fromPasted(text: string, now: Date): Email {
  const lines = text.replaceAll("\r\n", "\n").trim().split("\n");
  const found: Record<string, string> = {};
  let used = 0;
  for (; used < Math.min(lines.length, 12); used++) {
    const header = lines[used]!.match(/^\s*\**(from|sent|date|to|cc|subject)\s*:\**\s*(.*)$/i);
    if (header) found[header[1]!.toLowerCase()] ??= header[2]!.trim();
    else if (lines[used]!.trim() !== "" || used === 0) break;
  }
  // One stray "To:" in the message itself is not a header block.
  const isBlock = found.from !== undefined || found.subject !== undefined;
  const sender = (found.from ?? "").match(/^"?([^"<]*?)"?\s*(?:<([^>]+)>|\[mailto:([^\]]+)\])?$/);
  const address = sender?.[2] ?? sender?.[3] ?? "";
  const name = sender?.[1]?.trim() ?? "";
  const received = new Date(found.sent ?? found.date ?? "");
  return {
    fromName: isBlock && !name.includes("@") ? name : "",
    fromEmail: isBlock ? address || (name.includes("@") ? name : "") : "",
    subject: isBlock ? (found.subject ?? "") : "",
    body: (isBlock ? lines.slice(used) : lines).join("\n").trim(),
    receivedAt: Number.isNaN(received.getTime()) ? now.toISOString() : received.toISOString(),
    messageId: null,
  };
}

/** Reads a saved .eml file, or a message from a mailbox. */
export async function fromEmailFile(raw: ArrayBuffer | Uint8Array | string, now: Date): Promise<Email> {
  const mail = await PostalMime.parse(raw);
  const body = mail.text?.trim() || (mail.html ? htmlToText(mail.html) : "");
  const received = new Date(mail.date ?? "");
  // A website's quote form sends from its own address and puts the customer under "Reply-To".
  const customer = mail.replyTo?.find((a) => a.address) ?? mail.from;
  return {
    fromName: customer?.name || mail.from?.name || "",
    fromEmail: customer?.address ?? "",
    subject: mail.subject ?? "",
    body,
    receivedAt: Number.isNaN(received.getTime()) ? now.toISOString() : received.toISOString(),
    messageId: mail.messageId ?? null,
  };
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", times: "×", deg: "°", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç" };

/** Keeps only the words. The app never shows an email's own HTML, so nothing hidden in it can run. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->|<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table|ul|ol|blockquote)\s*>/gi, "\n")
    .replace(/<\/t[dh]\s*>/gi, "  ")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[\da-f]+|\w+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .split("\n").map((line) => line.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
