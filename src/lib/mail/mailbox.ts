// Reads new emails from a mailbox and saves replies as drafts.
// It opens the mailbox read-only, and there is no code here that can send an email.
import { createHash } from "node:crypto";
import { ImapFlow, type ImapFlowError } from "imapflow";
import { LONGEST_EMAIL } from "../reader/prompts.ts";
import type { Email } from "../types.ts";
import { writeDraft, type Draft } from "./draft.ts";
import { fromEmailFile } from "./incoming.ts";

export interface MailboxSetup {
  host: string;
  port: number;
  user: string;
  password: string;
  /** The folder with quote requests. A mail rule can fill it. */
  folder: string;
  /** Null means: find the Drafts folder by itself. */
  drafts: string | null;
  /** False only when the mail server is on this same computer, so nothing travels over a network. */
  encrypted: boolean;
}

/** Null when no mailbox is set up. */
export function mailboxFromEnv(env: Record<string, string | undefined>): MailboxSetup | null {
  // A mailbox password belongs on a computer the company controls, never on a public website.
  if (env.VERCEL) return null;
  const { MAILBOX_HOST: host, MAILBOX_USER: user, MAILBOX_PASSWORD: password } = env;
  if (!host || !user || !password) return null;
  return { host, port: Number(env.MAILBOX_PORT) || 993, user, password, folder: env.MAILBOX_FOLDER || "INBOX", drafts: env.MAILBOX_DRAFTS || null, encrypted: !/^(localhost|127\.0\.0\.1)$/.test(host) };
}

/** The message is safe to show: it never contains the password. */
export class MailboxError extends Error {}

const MOST_PER_CHECK = 25;
const CLOCKS_DIFFER_MS = 10 * 60_000;
/** Enough for the words of an email. Attachments after that are not needed. */
const MOST_BYTES = 1_500_000;

async function withMailbox<T>(setup: MailboxSetup, work: (client: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: setup.host, port: setup.port, secure: setup.encrypted, doSTARTTLS: false,
    auth: { user: setup.user, pass: setup.password },
    // Nothing about the mailbox is ever written to a log.
    logger: false, disableAutoIdle: true, clientInfo: { name: "quote-assistant" },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 30_000,
  });
  client.on("error", () => {}); // The same error also rejects the call below.
  try {
    await client.connect();
    return await work(client);
  } catch (error) {
    throw explain(error as ImapFlowError, setup);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

function explain(error: ImapFlowError, setup: MailboxSetup): Error {
  if (error instanceof MailboxError) return error;
  if (error.authenticationFailed) return new MailboxError("The mailbox did not accept the user name or password. Most providers need an app password made for this app.");
  if (error.mailboxMissing || error.serverResponseCode === "NONEXISTENT" || error.serverResponseCode === "TRYCREATE") return new MailboxError(`The mailbox has no folder called "${setup.folder}".`);
  return new MailboxError(`Can't reach the mailbox at ${setup.host}. Check the address and your connection.`);
}

/** The same email always gets the same id, so two people checking the same mailbox don't create two quotes. */
export const idFor = (messageId: string) => `mail-${createHash("sha256").update(messageId).digest("hex").slice(0, 24)}`;

export interface NewMail {
  id: string;
  email: Email;
}

export interface Checked {
  /** Oldest first. */
  mails: NewMail[];
  /** Where the next check should start. */
  next: string;
  /** True when there are more emails to fetch right away. */
  more: boolean;
}

/** Emails that arrived after a moment in time. A few that were seen before can come again, because clocks differ a little. */
export async function newEmails(setup: MailboxSetup, since: Date, now: Date): Promise<Checked> {
  const from = new Date(since.getTime() - CLOCKS_DIFFER_MS);
  return withMailbox(setup, async (client) => {
    const lock = await client.getMailboxLock(setup.folder, { readOnly: true });
    try {
      // The search only knows whole days, in the server's own time zone, so one more day is asked for.
      const found = (await client.search({ since: new Date(from.getTime() - 86_400_000) }, { uid: true })) || [];
      if (found.length === 0) return { mails: [], next: now.toISOString(), more: false };
      const dated = await client.fetchAll(found.slice(-1_000).join(","), { uid: true, internalDate: true }, { uid: true });
      const fresh = dated.map((m) => ({ uid: m.uid, at: new Date(m.internalDate ?? 0) })).filter((m) => m.at > from).sort((a, b) => a.at.getTime() - b.at.getTime());
      const batch = fresh.slice(0, MOST_PER_CHECK);
      const mails: NewMail[] = [];
      for (const { uid, at } of batch) {
        const message = await client.fetchOne(String(uid), { source: { maxLength: MOST_BYTES } }, { uid: true });
        if (!message || !message.source) continue;
        const email = await fromEmailFile(message.source, at);
        // The arrival time can't be faked by the sender, and it decides the order of the list.
        mails.push({ id: idFor(email.messageId ?? `${setup.user} ${setup.folder} ${uid}`), email: { ...email, body: shorten(email.body), receivedAt: at.toISOString() } });
      }
      // The next batch starts after the last email of this one, plus the margin that will be taken off again.
      const more = fresh.length > batch.length;
      return { mails, more, next: more ? new Date(batch.at(-1)!.at.getTime() + CLOCKS_DIFFER_MS).toISOString() : now.toISOString() };
    } finally {
      lock.release();
    }
  });
}

const CUT = "\n\n[The rest of this email is too long to show here.]";
const shorten = (body: string) => (body.length <= LONGEST_EMAIL ? body : body.slice(0, LONGEST_EMAIL - CUT.length) + CUT);

/** Puts a reply in the Drafts folder. A person opens it in their own email program and sends it. */
export async function saveDraft(setup: MailboxSetup, draft: Draft, now: Date): Promise<void> {
  await withMailbox(setup, async (client) => {
    const folders = setup.drafts === null ? await client.list() : [];
    const drafts = setup.drafts ?? folders.find((f) => f.specialUse === "\\Drafts")?.path;
    if (!drafts) throw new MailboxError("No Drafts folder was found. Set MAILBOX_DRAFTS to its name.");
    const saved = await client.append(drafts, writeDraft(draft, setup.user, now), ["\\Draft", "\\Seen"], now);
    if (!saved) throw new MailboxError("The mailbox did not save the draft.");
  });
}
