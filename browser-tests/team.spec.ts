// Two staff members in two browsers, sharing one database. The tests build on each other, so they run in order.
import AxeBuilder from "@axe-core/playwright";
import type { Browser, Page } from "@playwright/test";
import { SAMPLE_EMAILS } from "../src/data/sampleEmails.ts";
import { PASSWORD } from "./addresses.ts";
import { answer, box, expect, test } from "./use-app.ts";

test.describe.configure({ mode: "serial" });

async function signIn(page: Page, name: "sam@haulage.example" | "kim@haulage.example" | "outsider@elsewhere.example") {
  await page.goto("/");
  await page.getByLabel("Email").fill(name);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const colleague = async (browser: Browser) => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "kim@haulage.example");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return page;
};
/** The app looks for news when someone comes back to its window. */
const look = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const saved = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/rpc/save_records"));

test("the sign-in page is clear, readable and refuses a wrong password", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const theme of ["dark", "light"]) {
    await page.goto("/");
    await page.evaluate((t) => { localStorage.setItem("quote-assistant-theme", t); }, theme);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await page.getByLabel("Email").fill("sam@haulage.example");
  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That email and password don't match.")).toBeVisible();
});

test("someone who isn't on the team list sees nothing", async ({ page }) => {
  await signIn(page, "outsider@elsewhere.example");
  await expect(page.getByText("This account isn't on the team list yet.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inbox" })).toHaveCount(0);
});

test("a colleague sees a new quote, and the AI only works for staff", async ({ page, browser }) => {
  await signIn(page, "sam@haulage.example");
  await expect(page.getByText("No open quotes.", { exact: false })).toBeVisible();
  const kim = await colleague(browser);
  await expect(kim.getByText("No open quotes.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill(`From: Dana Whitlock <dana@pellworth.example>\nSubject: Transformer\n\n${SAMPLE_EMAILS[0]!.body}`);
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByText("Read by pretend-model")).toBeVisible();
  await expect(box(page, "Width")).toHaveValue("4.70 m");
  await saved(page);

  await look(kim);
  await kim.getByRole("link", { name: /Transformer/ }).click();
  await expect(box(kim, "Width")).toHaveValue("4.70 m");
  await expect(answer(kim, "Suggested price")).toContainText("$6,865.65");

  const status = await page.evaluate(() => fetch("/api/read-email", { method: "POST", body: JSON.stringify({ fromName: "", fromEmail: "", subject: "", body: "hi", receivedAt: "", messageId: null }) }).then((r) => r.status));
  expect(status).toBe(401);
});

test("when two people change the same quote, the first change wins and the second person is told", async ({ page, browser }) => {
  await signIn(page, "sam@haulage.example");
  const kim = await colleague(browser);
  for (const p of [page, kim]) await expect(box(p, "Distance with the load")).toHaveValue("450");

  await Promise.all([saved(kim), box(kim, "Distance with the load").fill("500")]);
  await box(page, "Distance with the load").fill("470");
  await expect(page.getByText("Someone else changed the quote \u201ctransformer\u201d first, so their version is shown.", { exact: false })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(box(page, "Distance with the load")).toHaveValue("500");
  await Promise.all([saved(page), box(page, "Distance with the load").fill("470")]);
  await look(kim);
  await kim.keyboard.press("Tab");
  await expect(box(kim, "Distance with the load")).toHaveValue("470");
});

test("work done without internet is saved once it is back", async ({ page, browser }) => {
  await signIn(page, "sam@haulage.example");
  await expect(box(page, "Loading")).toBeVisible();
  await page.context().setOffline(true);
  await box(page, "Loading").fill("Crane at both ends");
  await expect(page.getByText("Can't reach the team's database.", { exact: false })).toBeVisible();
  await Promise.all([saved(page), page.context().setOffline(false)]);
  await expect(page.getByText("Can't reach the team's database.", { exact: false })).toHaveCount(0);
  await expect(box(await colleague(browser), "Loading")).toHaveValue("Crane at both ends");
});

test("after working without internet, only what clashes is given up", async ({ page, browser }) => {
  await signIn(page, "sam@haulage.example");
  await expect(box(page, "Distance with the load")).toHaveValue("470");
  await page.context().setOffline(true);
  await box(page, "Distance with the load").fill("480");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill("From: Pat Doe <pat@example.com>\nSubject: Boiler to Barrie\n\nBoiler, 4 m wide");
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boiler to Barrie" })).toBeVisible();

  const kim = await colleague(browser);
  await Promise.all([saved(kim), box(kim, "Distance with the load").fill("510")]);
  await page.context().setOffline(false);
  await expect(page.getByText("Someone else changed the quote \u201ctransformer\u201d first", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Boiler to Barrie" })).toBeVisible();
  await page.getByRole("link", { name: /Transformer/ }).click();
  await expect(box(page, "Distance with the load")).toHaveValue("510");
  await expect(async () => {
    await look(kim);
    await expect(kim.getByRole("link", { name: /Boiler to Barrie/ })).toBeVisible({ timeout: 1_000 });
  }).toPass();
});

test("signing out closes everything, also after a reload", async ({ page }) => {
  await signIn(page, "sam@haulage.example");
  await expect(page.getByRole("heading", { level: 1, name: "Transformer" })).toBeVisible();
  await page.goto("/how-it-works");
  await expect(page.getByText("saved in your company's own database", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto("/quotes");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Pellworth")).toHaveCount(0);
});
