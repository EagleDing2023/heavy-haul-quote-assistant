// With an AI and a mailbox connected. These share one mailbox, so they run one after another.
import { HELPERS } from "./addresses.ts";
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { answer, box, expect, test, typeInto } from "./use-app.ts";

test.describe.configure({ mode: "serial" });

const helper = (path: string, body?: string) => fetch(HELPERS + path, body === undefined ? {} : { method: "POST", body }).then((r) => r.json());
const transformer = SAMPLE_EMAILS.find((e) => e.id === "transformer")!;
const deliver = (id: string, body = transformer.body) => helper("/deliver", `From: Robin Vale <robin@northfield.example>\nSubject: Move ${id}\nMessage-ID: <${id}@northfield.example>\nContent-Type: text/plain; charset=utf-8\n\n${body}`);

test.beforeEach(async ({ page }) => {
  await helper("/mode?is=good");
  // The pretend mailbox uses the real clock, so these tests do too.
  await page.clock.setFixedTime(new Date());
});

test("a new email arrives, the AI reads it, and the reply lands in Drafts", async ({ page }) => {
  await deliver("one");
  await page.goto("/");
  await expect(page.getByText("AI on, this computer")).toBeVisible();
  await page.getByRole("link", { name: /Move one/ }).click();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await expect(box(page, "Width")).toHaveValue("4.70 m");
  await expect(answer(page, "Still missing")).toContainText("Height");
  await page.getByRole("button", { name: "Approve and save as draft" }).click();
  await expect(page.getByText("Saved in your Drafts folder.", { exact: false })).toBeVisible();
  const drafts = (await helper("/drafts")) as string[];
  expect(drafts).toHaveLength(1);
  expect(drafts[0]).toContain("To: robin@northfield.example");
  expect(drafts[0]).toContain("In-Reply-To: <one@northfield.example>");
  expect((await helper("/inbox-flags")) as string[][]).toEqual([[]]);
});

test("a deleted email doesn't come back, but a new one does", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Move one/ })).toBeVisible();
  await page.getByRole("link", { name: "Quotes", exact: true }).click();
  await page.getByRole("listitem").filter({ has: page.locator('a[href*="mail-"]') }).getByRole("button", { name: /^Delete/ }).click();
  await deliver("two");
  await page.getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(page.getByRole("link", { name: /Move two/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Move one/ })).toHaveCount(0);
});

test("opening a sample email costs nothing, until someone asks to read it live", async ({ page }) => {
  let calls = 0;
  page.on("request", (r) => { if (r.url().endsWith("/api/read-email")) calls++; });
  await page.goto("/?quote=sample-transformer");
  await expect(page.getByText("Read by a recorded answer from Gemini 3.8 Flash")).toBeVisible();
  await expect(page.getByText("AI on, this computer")).toBeVisible();
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Read it live" }).click();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read again" })).toBeVisible();
  expect(calls).toBe(1);
});

test("typing while the AI is still reading is never lost", async ({ page }) => {
  let answerNow = () => {};
  const waiting = new Promise<void>((done) => (answerNow = done));
  await page.route("**/api/read-email", async (route) => { await waiting; await route.continue(); });
  await page.goto("/");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill(transformer.body);
  await page.getByRole("button", { name: "Read this email" }).click();
  await typeInto(page, "Height", "3.4 m");
  await typeInto(page, "Width", "4.9 m");
  await box(page, "Distance with the load").fill("470");
  await box(page, "Company").pressSequentially("Pell"); // still typing here when the answer comes
  await expect(page.getByText("Reading the email…").first()).toBeVisible();
  answerNow();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await box(page, "Company").pressSequentially("worth");
  for (const [name, value] of [["Height", "3.40 m"], ["Width", "4.90 m"], ["Distance with the load", "470"], ["Company", "Pellworth"], ["Length", "8.20 m"], ["Weight", "60,000 kg"]] as const) await expect(box(page, name)).toHaveValue(value);
});

test("one failed status check doesn't switch the AI off", async ({ page }) => {
  let failures = 1;
  await page.route("**/api/status", (route) => (failures-- > 0 ? route.abort() : route.continue()));
  await page.goto("/");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill(transformer.body);
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await expect(page.getByText("AI on, this computer")).toBeVisible({ timeout: 10_000 });
});

test("a number the AI made up never reaches the form", async ({ page }) => {
  await helper("/mode?is=lying");
  await page.goto("/");
  await page.getByRole("link", { name: /Move two/ }).click();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await expect(box(page, "Width")).toHaveValue("");
  await expect(page.getByText(`The AI answered "3.2 m", but the email does not say that.`)).toBeVisible();
});

test("a confused AI gives a clear message, and trying again works", async ({ page }) => {
  await helper("/mode?is=broken");
  await page.goto("/");
  await page.getByRole("link", { name: /Move two/ }).click();
  await expect(page.getByText("The AI's answer was cut off or garbled. Try again.")).toBeVisible();
  await helper("/mode?is=good");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(box(page, "Width")).toHaveValue("4.70 m");
});
