// Small shortcuts shared by the browser tests.
import { expect, test as base, type Page } from "@playwright/test";

/** Every test starts on the same day, and fails if the page logs an error or the browser blocks something. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) problems.push(`console: ${m.text()}`); });
    await page.clock.setFixedTime(new Date("2026-12-21T18:30:00-05:00"));
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

/** One of the four big answers, such as "Suggested price". */
export const answer = (page: Page, name: string) => page.locator("dl > div").filter({ has: page.locator("dt", { hasText: name }) }).locator("dd");
export const box = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
export const openSample = async (page: Page, id: string) => {
  await page.goto(`/?quote=sample-${id}`);
  await expect(page.getByText(/^Read by/)).toBeVisible();
};
export const typeInto = async (page: Page, name: string, text: string) => {
  await box(page, name).fill(text);
  await box(page, name).press("Tab");
};
export const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
