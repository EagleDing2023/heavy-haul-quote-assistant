// Checks the look on every page: nothing sticks out of the screen, and everything is readable for people and screen readers.
import AxeBuilder from "@axe-core/playwright";
import { expect, openSample, test } from "./use-app.ts";

const PAGES = ["/", "/quotes", "/past-jobs", "/rates", "/how-it-works"];
const SIZES = [{ name: "phone", width: 360, height: 740 }, { name: "tablet", width: 820, height: 1180 }, { name: "laptop", width: 1366, height: 768 }, { name: "large", width: 1920, height: 1080 }];

for (const mode of ["dark", "light"] as const) {
  for (const size of SIZES) {
    test(`${mode} mode fits a ${size.name} screen and is easy to read`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(size);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((theme) => localStorage.setItem("quote-assistant-theme", theme), mode);
      for (const path of [...PAGES, "/?quote=sample-crusher", "/?quote=sample-tank", "/?quote=sample-reactor", "/?quote=sample-driver"]) {
        await page.goto(path);
        if (path.includes("quote=")) await expect(page.getByText(/^Read by/)).toBeVisible();
        await expect(page.getByRole("heading").first()).toBeVisible();
        const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(width, `${path} is too wide`).toBe(0);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
        expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} ${n.failureSummary?.split("\n")[1] ?? ""}`).join(" | ")}`)).toEqual([]);
      }
    });
  }
}

test("starts dark, and remembers light mode without a dark flash", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const background = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(await background()).toBe("rgb(16, 16, 16)");
  await page.getByRole("button", { name: "Light mode" }).click();
  expect(await background()).toBe("rgb(241, 241, 237)");
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { (window as unknown as { early?: string }).early = document.documentElement.dataset.theme; }));
  await page.reload();
  expect(await page.evaluate(() => (window as unknown as { early?: string }).early)).toBe("light");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.reload();
  expect(await background()).toBe("rgb(16, 16, 16)");
});

test("works with only a keyboard", async ({ page }) => {
  await openSample(page, "transformer");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByRole("button", { name: "New quote" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "New quote" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New quote" })).toBeFocused();
});

test("shows new visitors the walkthrough video", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Watch the video" }).click();
  await expect(page).toHaveURL("/how-it-works");
  await expect(page.getByRole("link", { name: "Watch the video" })).toHaveCount(0);
  const video = page.getByLabel("Walkthrough of the app");
  await expect(video).toBeInViewport();
  const result = await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
    v.currentTime = 60;
    await new Promise((done) => v.addEventListener("seeked", done, { once: true }));
    await new Promise((done) => setTimeout(done, 500));
    const track = v.textTracks[0]!;
    track.mode = "hidden";
    for (let i = 0; i < 40 && !track.cues?.length; i++) await new Promise((done) => setTimeout(done, 50));
    return { seconds: Math.round(v.duration), width: v.videoWidth, moving: v.currentTime > 60 && !v.paused, captions: track.cues?.length ?? 0, cover: (await fetch(v.poster)).status };
  });
  expect(result).toEqual({ seconds: 98, width: 1920, moving: true, captions: 39, cover: 200 });
});
