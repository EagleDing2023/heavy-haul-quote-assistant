// The server's own rules: who may call it, how much, and what happens when the AI misbehaves.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import recorded from "../src/data/recordedAnswers.json" with { type: "json" };
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { GET as getMailbox, POST as postMailbox } from "../src/app/api/mailbox/route.ts";
import { POST as readEmail } from "../src/app/api/read-email/route.ts";
import { GET as getStatus } from "../src/app/api/status/route.ts";
import { isFromThisApp, isOnThisComputer, rateLimiter, readJson, TooBigError } from "../src/lib/http.ts";
import { aiStatus } from "../src/lib/aiStatus.ts";
import { AiError, askAi, setupFromEnv } from "../src/lib/reader/askAi.ts";
import { readingSchema, type Email } from "../src/lib/types.ts";

const { id: _id, ...email } = SAMPLE_EMAILS[0]!;
const good = JSON.stringify((recorded as Record<string, unknown>)[SAMPLE_EMAILS[0]!.id]);
const HERE = "http://127.0.0.1:3000";
let visitors = 0;
const request = (path: string, { body, headers = {} }: { body?: unknown; headers?: Record<string, string> } = {}) =>
  new Request(HERE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { host: "127.0.0.1:3000", "sec-fetch-site": "same-origin", "x-forwarded-for": `10.0.0.${++visitors}`, ...headers },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

/** A pretend Ollama. Each test decides what it answers. */
let ai: Server;
let address: string;
let answer: () => { status?: number; body: string; waitMs?: number };
let asked: { model: string; messages: { content: string }[] }[] = [];
beforeAll(async () => {
  ai = createServer((req, res) => {
    let text = "";
    req.on("data", (d) => (text += d));
    req.on("end", () => {
      if (req.url === "/api/tags") return void res.end(JSON.stringify({ models: [{ name: "test-model" }] }));
      if (req.method === "POST") asked.push(JSON.parse(text));
      const { status = 200, body, waitMs = 0 } = answer();
      setTimeout(() => { res.statusCode = status; res.end(body); }, waitMs);
    });
  });
  await new Promise<void>((done) => ai.listen(0, "127.0.0.1", done));
  address = `http://127.0.0.1:${(ai.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((done) => { ai.closeAllConnections(); ai.close(() => done()); }));
const says = (content: string, done_reason = "stop") => () => ({ body: JSON.stringify({ message: { content }, done_reason }) });
beforeEach(() => {
  Object.assign(process.env, { AI_PROVIDER: "ollama", AI_MODEL: "test-model", OLLAMA_ADDRESS: address });
  for (const key of ["OPENROUTER_API_KEY", "MAILBOX_HOST", "MAILBOX_USER", "MAILBOX_PASSWORD", "VERCEL"]) delete process.env[key];
  answer = says(good);
  asked = [];
});
const errorOf = async (response: Response) => ({ status: response.status, error: ((await response.json()) as { error?: string }).error });

describe("reading an email through the server", () => {
  it("returns a checked answer", async () => {
    const response = await readEmail(request("/api/read-email", { body: email }));
    expect(response.status).toBe(200);
    const reading = readingSchema.parse(await response.json());
    expect(reading.widthM).toMatchObject({ value: 4.7, status: "found" });
    expect(reading.readBy).toBe("test-model");
  });
  it("throws out a number the AI made up", async () => {
    const wrong = JSON.parse(good) as { width: { written: string }; pickup: string };
    wrong.width.written = "3.7 m";
    wrong.pickup = "Toronto, ON";
    answer = says(JSON.stringify(wrong));
    const reading = readingSchema.parse(await (await readEmail(request("/api/read-email", { body: email }))).json());
    expect(reading.widthM.value).toBeNull();
    expect(reading.widthM.status).toBe("rejected");
    expect(reading.pickup).toMatchObject({ value: null, status: "rejected" });
  });
  it("refuses other websites, and calls that don't come from a browser page", async () => {
    const others: Record<string, string>[] = [{ "sec-fetch-site": "cross-site" }, { origin: "https://evil.example" }, { "sec-fetch-site": "same-site" }];
    for (const headers of others) {
      expect((await readEmail(request("/api/read-email", { body: email, headers }))).status).toBe(403);
    }
    const bare = new Request(`${HERE}/api/read-email`, { method: "POST", headers: { host: "127.0.0.1:3000" }, body: JSON.stringify(email) });
    expect((await readEmail(bare)).status).toBe(403);
    expect(asked).toHaveLength(0);
  });
  it("refuses empty, broken and huge requests before asking the AI", async () => {
    expect((await readEmail(request("/api/read-email", { body: "{not json" }))).status).toBe(400);
    expect((await readEmail(request("/api/read-email", { body: { body: "x" } }))).status).toBe(400);
    expect((await readEmail(request("/api/read-email", { body: { ...email, body: "   " } }))).status).toBe(400);
    expect((await readEmail(request("/api/read-email", { body: { ...email, body: "a".repeat(12_001) } }))).status).toBe(413);
    expect((await readEmail(request("/api/read-email", { body: { ...email, body: "a".repeat(150_000) } }))).status).toBe(413);
    expect(asked).toHaveLength(0);
  });
  it("slows down someone who asks too often", async () => {
    const same = { "x-forwarded-for": "203.0.113.9" };
    const all = await Promise.all(Array.from({ length: 14 }, () => readEmail(request("/api/read-email", { body: email, headers: same }))));
    expect(all.filter((r) => r.status === 200)).toHaveLength(12);
    expect(all.filter((r) => r.status === 429)).toHaveLength(2);
  });
  it("says in plain words what went wrong with the AI", async () => {
    answer = says("sorry, I can't");
    expect(await errorOf(await readEmail(request("/api/read-email", { body: email })))).toMatchObject({ status: 502, error: expect.stringMatching(/garbled/) });
    answer = says('{"isQuoteRequest":true}');
    expect(await errorOf(await readEmail(request("/api/read-email", { body: email })))).toMatchObject({ status: 502, error: expect.stringMatching(/missing parts/) });
    answer = says(good.slice(0, 200), "length");
    expect(await errorOf(await readEmail(request("/api/read-email", { body: email })))).toMatchObject({ status: 502, error: expect.stringMatching(/cut off or garbled/) });
    answer = () => ({ status: 404, body: "" });
    expect(await errorOf(await readEmail(request("/api/read-email", { body: email })))).toMatchObject({ status: 502, error: expect.stringMatching(/isn't installed/) });
    process.env.OLLAMA_ADDRESS = "http://127.0.0.1:1";
    expect(await errorOf(await readEmail(request("/api/read-email", { body: email })))).toMatchObject({ status: 502, error: expect.stringMatching(/Can't reach the AI/) });
    delete process.env.AI_MODEL;
    expect((await readEmail(request("/api/read-email", { body: email }))).status).toBe(503);
  });
  it("gives up on an AI that is too slow", async () => {
    answer = () => ({ body: "{}", waitMs: 400 });
    await expect(askAi(email as Email, setupFromEnv(process.env)!, "rules", 60)).rejects.toMatchObject({ kind: "slow" } satisfies Partial<AiError>);
  });
});

describe("the status light", () => {
  const status = async (headers?: Record<string, string>) => (await getStatus(request("/api/status", headers ? { headers } : {}))).json();
  it("is on only when the AI model is really there", async () => {
    expect(await status()).toMatchObject({ ai: { ready: true, model: "test-model", where: "this computer" }, mailbox: false });
    process.env.AI_MODEL = "not-there";
    expect(await status()).toMatchObject({ ai: { ready: false, problem: expect.stringMatching(/isn't installed/) } });
    process.env.OLLAMA_ADDRESS = "http://127.0.0.1:1";
    expect(await status()).toMatchObject({ ai: { ready: false, problem: expect.stringMatching(/isn't running/) } });
  });
  it("notices an online key that expired or ran out of money, but not a short hiccup", async () => {
    const online = (where = address) => aiStatus({ provider: "openrouter", model: "some/model", key: "k", address: where });
    answer = () => ({ body: '{"data":{"limit_remaining":4.6}}' });
    expect(await online()).toEqual({ ready: true, model: "some/model", where: "online", problem: null });
    answer = () => ({ body: '{"data":{"limit_remaining":null}}' });
    expect(await online()).toMatchObject({ ready: true });
    answer = () => ({ body: '{"data":{"limit_remaining":0}}' });
    expect(await online()).toMatchObject({ ready: false, problem: expect.stringMatching(/out of credit/) });
    answer = () => ({ status: 401, body: '{"error":{"message":"User not found."}}' });
    expect(await online()).toMatchObject({ ready: false, problem: expect.stringMatching(/expired/) });
    answer = () => ({ status: 500, body: "oops" });
    expect(await online()).toMatchObject({ ready: true });
    expect(await online("http://127.0.0.1:1")).toMatchObject({ ready: true });
  });
  it("never tells the browser the AI key", async () => {
    Object.assign(process.env, { AI_PROVIDER: "openrouter", AI_MODEL: "some/model", OPENROUTER_API_KEY: "sk-very-secret" });
    const text = JSON.stringify(await status());
    expect(text).toContain("online");
    expect(text).not.toContain("secret");
  });
  it("needs a key before it uses the online AI", () => {
    expect(setupFromEnv({ AI_PROVIDER: "openrouter", AI_MODEL: "m" })).toBeNull();
    expect(setupFromEnv({ AI_PROVIDER: "openrouter", AI_MODEL: "m", OPENROUTER_API_KEY: "k" })).toMatchObject({ provider: "openrouter", key: "k" });
    expect(setupFromEnv({})).toBeNull();
  });
});

describe("the mailbox through the server", () => {
  const draft = { to: "dana@pellworth.example", subject: "Re: x", body: "Hi", inReplyTo: null };
  it("is off until someone sets it up", async () => {
    expect((await getMailbox(request("/api/mailbox"))).status).toBe(503);
    expect((await postMailbox(request("/api/mailbox", { body: draft }))).status).toBe(503);
  });
  it("can't be reached from another computer, another website, or a public server", async () => {
    Object.assign(process.env, { MAILBOX_HOST: "127.0.0.1", MAILBOX_USER: "u", MAILBOX_PASSWORD: "p" });
    expect((await getMailbox(request("/api/mailbox", { headers: { host: "192.168.1.20:3000" } }))).status).toBe(403);
    expect((await getMailbox(request("/api/mailbox", { headers: { host: "evil.example:3000" } }))).status).toBe(403);
    expect((await getMailbox(request("/api/mailbox", { headers: { "sec-fetch-site": "cross-site" } }))).status).toBe(403);
    expect((await getStatus(request("/api/status", { headers: { host: "192.168.1.20:3000" } })).then((r) => r.json()))).toMatchObject({ mailbox: false });
    process.env.VERCEL = "1";
    expect((await getMailbox(request("/api/mailbox"))).status).toBe(503);
  });
  it("refuses a draft with a bad address", async () => {
    Object.assign(process.env, { MAILBOX_HOST: "127.0.0.1", MAILBOX_USER: "u", MAILBOX_PASSWORD: "p" });
    expect((await postMailbox(request("/api/mailbox", { body: { ...draft, to: "a@b.example\nBcc: c@d.example" } }))).status).toBe(400);
  });
});

describe("shared guards", () => {
  const from = (headers: Record<string, string>) => new Request(HERE, { headers });
  it("knows its own pages", () => {
    expect(isFromThisApp(from({ host: "app.example", origin: "https://app.example" }))).toBe(true);
    expect(isFromThisApp(from({ host: "app.example", origin: "null" }))).toBe(false);
    expect(isFromThisApp(from({ host: "app.example" }))).toBe(false);
  });
  it("knows this computer's names", () => {
    for (const host of ["localhost:3000", "127.0.0.1", "[::1]:3000"]) expect(isOnThisComputer(from({ host })), host).toBe(true);
    for (const host of ["localhost.evil.example", "127.0.0.1.evil.example", "10.0.0.5", ""]) expect(isOnThisComputer(from({ host })), host).toBe(false);
  });
  it("lets people back in after a minute", () => {
    let now = 0;
    const allow = rateLimiter(2, () => now);
    expect([allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, false, true]);
    now = 60_001;
    expect(allow("a")).toBe(true);
  });
  it("stops reading a body that lies about its size", async () => {
    await expect(readJson(new Request(HERE, { method: "POST", body: `"${"a".repeat(500)}"` }), 100)).rejects.toBeInstanceOf(TooBigError);
  });
});
