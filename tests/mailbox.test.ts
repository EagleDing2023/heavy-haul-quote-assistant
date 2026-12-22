// Runs against a real mail server that starts on this computer for the test and then disappears.
import { createRequire } from "node:module";
import PostalMime from "postal-mime";
import { afterEach, describe, expect, it } from "vitest";
import { draftSchema, writeDraft, type Draft } from "../src/lib/mail/draft.ts";
import { idFor, mailboxFromEnv, newEmails, saveDraft, type MailboxSetup } from "../src/lib/mail/mailbox.ts";
import { LONGEST_EMAIL } from "../src/lib/reader/prompts.ts";

interface Message { raw: string; internaldate?: string; flags?: string[] }
interface Folder { messages?: Message[]; "special-use"?: string; folders?: Record<string, Folder> }
interface TestServer { listen(port: number, done: () => void): void; close(done: () => void): void; server: { address(): { port: number } }; folderCache: Record<string, { messages: Message[] }> }
const hoodiecrow = createRequire(import.meta.url)("hoodiecrow-imap") as (options: { storage: Record<string, Folder>; plugins?: string[] }) => TestServer;

const NOW = new Date("2026-12-21T18:00:00Z");
const stamp = (iso: string) => {
  const [, date, month, year, time] = new Date(iso).toUTCString().match(/(\d+) (\w+) (\d+) ([\d:]+)/)!;
  return `${date}-${month}-${year} ${time} +0000`;
};
const mail = (iso: string, raw: string): Message => ({ raw: raw.replace(/\r?\n/g, "\r\n"), internaldate: stamp(iso) });
const plain = (iso: string, id: string, body = "Hello") => mail(iso, `From: Dana <dana@pellworth.example>\nSubject: Quote ${id}\nMessage-ID: <${id}@pellworth.example>\nDate: ${new Date(iso).toUTCString()}\n\n${body}`);

let server: TestServer;
let setup: MailboxSetup;
async function start(messages: Message[], extra: Record<string, Folder> = { "": { folders: { Entwürfe: {}, "Sent": {}, "My Drafts": { "special-use": "\\Drafts" } } } }) {
  server = hoodiecrow({ storage: { INBOX: { messages }, ...extra }, plugins: ["ID", "SPECIAL-USE", "UIDPLUS", "SASL-IR", "AUTH-PLAIN"] });
  await new Promise<void>((done) => server.listen(0, done));
  setup = { host: "127.0.0.1", port: server.server.address().port, user: "testuser", password: "testpass", folder: "INBOX", drafts: null, encrypted: false };
}
afterEach(() => new Promise<void>((done) => (server ? server.close(done) : done())));

describe("reading a mailbox", () => {
  it("brings in only what arrived after the last check, oldest first", async () => {
    await start([plain("2026-12-21T17:00:00Z", "third"), plain("2026-12-19T12:00:00Z", "old"), plain("2026-12-21T09:00:00Z", "first"), plain("2026-12-21T12:00:00Z", "second")]);
    const { mails, more, next } = await newEmails(setup, new Date("2026-12-21T08:00:00Z"), NOW);
    expect(mails.map((m) => m.email.subject)).toEqual(["Quote first", "Quote second", "Quote third"]);
    expect(mails[0]!.email).toMatchObject({ fromName: "Dana", fromEmail: "dana@pellworth.example", body: "Hello", messageId: "<first@pellworth.example>", receivedAt: "2026-12-21T09:00:00.000Z" });
    expect({ more, next }).toEqual({ more: false, next: NOW.toISOString() });
  });

  it("never marks an email as read", async () => {
    await start([plain("2026-12-21T17:00:00Z", "a")]);
    await newEmails(setup, new Date("2026-12-21T08:00:00Z"), NOW);
    expect(server.folderCache.INBOX!.messages[0]!.flags ?? []).not.toContain("\\Seen");
  });

  it("fetches a long list in parts without losing any", async () => {
    await start(Array.from({ length: 60 }, (_, i) => plain(new Date(Date.UTC(2026, 11, 21, 8, i)).toISOString(), `n${i}`)));
    const seen = new Set<string>();
    let since = new Date("2026-12-21T07:00:00Z");
    let rounds = 0;
    for (let more = true; more; rounds++) {
      const result = await newEmails(setup, since, NOW);
      result.mails.forEach((m) => seen.add(m.id));
      since = new Date(result.next);
      more = result.more;
    }
    expect(seen.size).toBe(60);
    expect(rounds).toBe(3);
  });

  it("reads accents, HTML-only emails, attachments and quote forms", async () => {
    const attachment = Buffer.alloc(2_500_000, 7).toString("base64").match(/.{1,76}/g)!.join("\n");
    await start([
      mail("2026-12-21T10:00:00Z", `From: =?UTF-8?Q?Mathieu_Gagn=C3=A9?= <m@lumivale.example>\nSubject: =?UTF-8?B?${Buffer.from("Prix – transformateur").toString("base64")}?=\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\nLargeur : 4,2 m=C3=A8tres`),
      mail("2026-12-21T10:01:00Z", `From: a@b.example\nSubject: html\nContent-Type: text/html; charset=utf-8\n\n<style>p{color:red}</style><p>Width 4&nbsp;m</p><script>alert(1)</script><p>Weight 60&nbsp;t</p>`),
      mail("2026-12-21T10:02:00Z", `From: Website <no-reply@ourcompany.example>\nReply-To: Luc Bernard <luc@ostrantank.example>\nSubject: Quote form\n\nTank`),
      mail("2026-12-21T10:03:00Z", `From: c@d.example\nSubject: big\nContent-Type: multipart/mixed; boundary=x\n\n--x\nContent-Type: text/plain\n\nDrawing attached, 5 m wide\n--x\nContent-Type: application/pdf; name=a.pdf\nContent-Transfer-Encoding: base64\n\n${attachment}\n--x--`),
    ]);
    const { mails } = await newEmails(setup, new Date("2026-12-21T08:00:00Z"), NOW);
    expect(mails[0]!.email).toMatchObject({ fromName: "Mathieu Gagné", subject: "Prix – transformateur", body: "Largeur : 4,2 mètres" });
    expect(mails[1]!.email.body).toBe("Width 4 m\nWeight 60 t");
    expect(mails[2]!.email).toMatchObject({ fromName: "Luc Bernard", fromEmail: "luc@ostrantank.example" });
    expect(mails[3]!.email.body).toBe("Drawing attached, 5 m wide");
  });

  it("shortens an email that is too long for the AI, and says so", async () => {
    await start([plain("2026-12-21T10:00:00Z", "long", "word ".repeat(5_000))]);
    const { body } = (await newEmails(setup, new Date("2026-12-21T08:00:00Z"), NOW)).mails[0]!.email;
    expect(body.length).toBeLessThanOrEqual(LONGEST_EMAIL);
    expect(body).toMatch(/too long to show here/);
  });

  it("explains what is wrong without showing the password", async () => {
    await start([]);
    const since = new Date("2026-12-21T08:00:00Z");
    await expect(newEmails({ ...setup, password: "wrong-secret" }, since, NOW)).rejects.toThrow(/did not accept the user name or password/);
    await expect(newEmails({ ...setup, password: "wrong-secret" }, since, NOW)).rejects.not.toThrow(/wrong-secret/);
    await expect(newEmails({ ...setup, folder: "Quotes" }, since, NOW)).rejects.toThrow('no folder called "Quotes"');
    await expect(newEmails({ ...setup, port: 1 }, since, NOW)).rejects.toThrow(/Can't reach the mailbox at 127\.0\.0\.1/);
  });

  it("works with an empty mailbox", async () => {
    await start([]);
    expect((await newEmails(setup, new Date("2026-12-21T08:00:00Z"), NOW)).mails).toEqual([]);
  });
});

describe("saving a draft", () => {
  const draft: Draft = { to: "dana@pellworth.example", subject: "Re: Prix – transformateur 4,2 m à Sudbury, livraison en février", body: "Hi Dana,\n\nWidth: 4.70 m (15′ 5″)\nMerci à vous,\n.\nEnd", inReplyTo: "<first@pellworth.example>" };

  it("lands in the Drafts folder, as an unsent reply in the same conversation", async () => {
    await start([]);
    await saveDraft(setup, draft, NOW);
    const [saved, ...others] = server.folderCache["My Drafts"]!.messages;
    expect(others).toHaveLength(0);
    expect(server.folderCache.INBOX!.messages).toHaveLength(0);
    expect(saved!.flags).toContain("\\Draft");
    const read = await PostalMime.parse(saved!.raw);
    expect(read.to?.[0]?.address).toBe(draft.to);
    expect(read.subject).toBe(draft.subject);
    expect(read.text?.replaceAll("\r\n", "\n").trimEnd()).toBe(draft.body);
    expect(read.inReplyTo).toBe(draft.inReplyTo);
  });

  it("says so when there is no Drafts folder", async () => {
    await start([], {});
    await expect(saveDraft(setup, draft, NOW)).rejects.toThrow(/No Drafts folder/);
  });

  it("can't be tricked into adding a hidden recipient", async () => {
    const raw = writeDraft({ ...draft, subject: "Hi\r\nBcc: spy@evil.example\r\n\r\nNew body" }, "me@ours.example", NOW);
    const read = await PostalMime.parse(raw);
    expect(read.bcc).toBeUndefined();
    expect(read.subject).toBe("Hi Bcc: spy@evil.example New body");
    for (const bad of [{ to: "a@b.example\r\nBcc: spy@evil.example" }, { to: "a@b.example, spy@evil.example" }, { inReplyTo: "<a@b>\r\nBcc: spy@evil.example" }]) {
      expect(draftSchema.safeParse({ ...draft, ...bad }).success).toBe(false);
    }
  });

  it("keeps every header line short enough for old mail servers", () => {
    const raw = writeDraft({ ...draft, subject: "é–漢字🚚".repeat(60) }, "me@ours.example", NOW);
    expect(Math.max(...raw.split("\r\n").map((l) => l.length))).toBeLessThanOrEqual(78);
  });
});

describe("mailbox settings", () => {
  const env = { MAILBOX_HOST: "imap.example.com", MAILBOX_USER: "q@example.com", MAILBOX_PASSWORD: "x" };
  it("needs an address, a user and a password, and always uses encryption", () => {
    expect(mailboxFromEnv({})).toBeNull();
    expect(mailboxFromEnv({ ...env, MAILBOX_PASSWORD: "" })).toBeNull();
    expect(mailboxFromEnv(env)).toMatchObject({ port: 993, folder: "INBOX", encrypted: true });
    expect(mailboxFromEnv({ ...env, MAILBOX_HOST: "127.0.0.1.evil.example" })).toMatchObject({ encrypted: true });
  });
  it("stays off on a public website", () => expect(mailboxFromEnv({ ...env, VERCEL: "1" })).toBeNull());
  it("gives the same email the same id every time", () => {
    expect(idFor("<a@b>")).toBe(idFor("<a@b>"));
    expect(idFor("<a@b>")).not.toBe(idFor("<a@c>"));
  });
});
