// Builds the text of a reply email, ready to be put in a Drafts folder.
import { z } from "zod";

export const draftSchema = z.object({
  to: z.email().max(320),
  subject: z.string().max(500),
  body: z.string().min(1).max(50_000),
  /** The id of the email being answered, so the reply joins the same conversation. */
  inReplyTo: z.string().regex(/^<[^<>\s]{1,900}>$/).nullable(),
});
export type Draft = z.infer<typeof draftSchema>;

const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

/** Line breaks in a header would let someone add headers of their own, so they are taken out. Accents are encoded. */
function header(name: string, value: string): string {
  const clean = value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(clean) && clean.length < 900) return `${name}: ${clean}`;
  const pieces: string[] = [];
  let piece = "";
  for (const letter of clean) {
    if (Buffer.byteLength(piece + letter) > 42) {
      pieces.push(piece);
      piece = "";
    }
    piece += letter;
  }
  return `${name}: ${[...pieces, piece].map((p) => `=?UTF-8?B?${base64(p)}?=`).join("\r\n ")}`;
}

export function writeDraft(draft: Draft, from: string, now: Date): string {
  const body = base64(draft.body.replace(/\r?\n/g, "\r\n")).match(/.{1,76}/g)!.join("\r\n");
  return [
    header("From", from),
    header("To", draft.to),
    header("Subject", draft.subject),
    `Date: ${now.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]?.replace(/[^\w.-]/g, "") || "quote-assistant.local"}>`,
    ...(draft.inReplyTo ? [`In-Reply-To: ${draft.inReplyTo}`, `References: ${draft.inReplyTo}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
    "",
  ].join("\r\n");
}
