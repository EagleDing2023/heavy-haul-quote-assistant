// A pretend AI and a pretend mailbox for the "live" tests. Tests steer them with small web requests.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import recorded from "../src/data/recordedAnswers.json" with { type: "json" };
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { HELPERS, MAIL_PORT } from "./addresses.ts";

interface MailServer {
  listen(port: number, done?: () => void): void;
  getMailbox(path: string): { messages: { raw: string; flags: string[] }[] };
  appendMessage(mailbox: unknown, flags: string[], date: Date, raw: string): void;
}
const hoodiecrow = createRequire(import.meta.url)("hoodiecrow-imap") as (options: unknown) => MailServer;
const mail = hoodiecrow({ storage: { INBOX: {}, "": { folders: { Drafts: { "special-use": "\\Drafts" } } } }, plugins: ["ID", "SPECIAL-USE", "UIDPLUS", "SASL-IR", "AUTH-PLAIN"] });
mail.listen(MAIL_PORT);

let mode = "good";
createServer((request, response) => {
  let text = "";
  request.on("data", (part) => (text += part));
  request.on("end", () => {
    const { pathname, searchParams } = new URL(request.url ?? "/", HELPERS);
    const say = (body: unknown, status = 200) => { response.statusCode = status; response.end(JSON.stringify(body)); };
    if (pathname === "/ready") return say("ready");
    if (pathname === "/api/tags") return say({ models: [{ name: "pretend-model" }, { name: "steady-model" }] });
    if (pathname === "/mode") return say((mode = searchParams.get("is") ?? "good"));
    if (pathname === "/deliver") return say(mail.appendMessage(mail.getMailbox("INBOX"), [], new Date(), text.replace(/\r?\n/g, "\r\n")) ?? "delivered");
    if (pathname === "/drafts") return say(mail.getMailbox("Drafts").messages.map((m) => m.raw));
    if (pathname === "/inbox-flags") return say(mail.getMailbox("INBOX").messages.map((m) => m.flags));
    if (pathname === "/api/chat") {
      const { model, messages } = JSON.parse(text) as { model: string; messages: unknown };
      // The team tests run at the same time as the live ones, so their AI never changes its mood.
      const mood = model === "steady-model" ? "good" : mode;
      if (mood === "broken") return say({ message: { content: "I am not sure" } });
      const asked = JSON.stringify(messages);
      const sample = SAMPLE_EMAILS.find((s) => asked.includes(JSON.stringify(s.body.split("\n").find((l) => l.length > 40) ?? s.body).slice(1, -1)));
      const answer = structuredClone((recorded as Record<string, { width: { written: string } }>)[sample?.id ?? "driver"]!);
      if (mood === "lying") answer.width.written = "3.2 m";
      return say({ message: { content: JSON.stringify(answer) }, done_reason: "stop" });
    }
    say("unknown", 404);
  });
}).listen(Number(new URL(HELPERS).port), "127.0.0.1");
