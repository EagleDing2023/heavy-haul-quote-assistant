// With an AI and a mailbox connected. These share one mailbox, so they run one after another.
import { HELPERS } from "./addresses.ts";
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { answer, box, expect, test } from "./use-app.ts";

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
