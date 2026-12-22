import { readFile } from "node:fs/promises";
import { answer, box, expect, openSample, test } from "./use-app.ts";

const rows = Array.from({ length: 24 }, (_, i) => `2025-0${(i % 9) + 1}-10,Customer ${i},Hamilton ON,Sudbury ON,${150 + i * 25},"${12 + (i % 5)}'6""","${(60_000 + ((i * 7) % 24) * 5_000).toLocaleString("en-CA")}","$${(1_800 + i * 190).toLocaleString("en-CA")}"`);
const csv = ["Moves 2025,,,,,,,", ",,,,,,,", "Date,Customer,Origin,Destination,Miles,Width,Weight (lbs),Price", ...rows, "2025-05-01,Bad row,A,B,?,12'6\"\"\",50000,$2000"].join("\n");

test("imports a real-looking spreadsheet, in feet, miles and pounds", async ({ page }) => {
  await page.goto("/past-jobs");
  await page.getByLabel("Choose a spreadsheet").setInputFiles({ name: "moves.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("24 jobs are ready.")).toBeVisible();
  await expect(page.getByLabel("Unit of distance")).toHaveValue("miles");
  await expect(page.getByLabel("Unit of weight")).toHaveValue("lb");
  await expect(page.getByText("Is this right?")).toHaveCount(1); // only the width heading has no unit
  await page.getByLabel("Unit of width").selectOption("ft");
  await expect(page.getByText("Is this right?")).toHaveCount(0);
  await expect(page.getByText("241 km, 3.81 m wide, 27,216 kg, $1,800.00")).toBeVisible();
  await page.getByText("1 row will be left out").click();
  await expect(page.getByText(/^Row 28: /)).toBeVisible();
  await page.getByRole("button", { name: "Replace the examples" }).click();
  await expect(page.getByRole("heading", { name: "All 24 jobs" })).toBeVisible();
  await expect(page.getByText("New quotes are compared with these jobs.")).toBeVisible();
  await expect(page.getByText("Add your own rates to get real ones.")).toBeVisible();
  await openSample(page, "transformer");
  // These jobs disagree about how far this route is, so the app must not pick a distance by itself.
  await expect(box(page, "Distance with the load")).toHaveValue("");
  await box(page, "Distance with the load").fill("450");
  await expect(page.getByText(/^Based on 24 past jobs/)).toBeVisible();
});

test("says which column is missing, and undo brings the examples back", async ({ page }) => {
  await page.goto("/past-jobs");
  await page.getByLabel("Choose a spreadsheet").setInputFiles({ name: "x.csv", mimeType: "text/csv", buffer: Buffer.from(csv.replace("Price", "Banana")) });
  await expect(page.getByText("Pick a column for: price charged.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Replace the examples" })).toBeDisabled();
  await page.getByLabel("Price charged", { exact: true }).selectOption({ label: "Banana" });
  await page.getByRole("button", { name: "Replace the examples" }).click();
  await expect(page.getByRole("heading", { name: "All 24 jobs" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { name: "All 48 jobs" })).toBeVisible();
});

test("the Excel template can be filled in and imported again", async ({ page }) => {
  await page.goto("/past-jobs");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download these jobs as a template" }).click()]);
  expect(file.suggestedFilename()).toBe("past-jobs-template.xlsx");
  await page.getByLabel("Choose a spreadsheet").setInputFiles({ name: "filled.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await readFile(await file.path()) });
  await expect(page.getByText("48 jobs are ready.")).toBeVisible();
  await expect(page.getByText(/will be left out/)).toHaveCount(0);
});

test("a file that isn't a spreadsheet gets a clear message", async ({ page }) => {
  await page.goto("/past-jobs");
  await page.getByLabel("Choose a spreadsheet").setInputFiles({ name: "photo.xlsx", mimeType: "image/png", buffer: Buffer.from("not a spreadsheet") });
  await expect(page.getByText("This file could not be read. Save it as .xlsx or .csv and try again.")).toBeVisible();
});

test("the quote log exports to Excel", async ({ page }) => {
  await page.goto("/quotes");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export to Excel" }).click()]);
  expect(file.suggestedFilename()).toBe("quotes-2026-12-21.xlsx");
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.length).toBeGreaterThan(3_000);
});

test("a deleted quote comes back with undo", async ({ page }) => {
  await page.goto("/quotes");
  await expect(page.getByRole("button", { name: "All 10" })).toBeVisible();
  await page.getByRole("button", { name: /^Delete Generator - need rate,/ }).click();
  await expect(page.getByRole("button", { name: "All 9" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "All 10" })).toBeVisible();
});

test("saved rates change every open quote", async ({ page }) => {
  await openSample(page, "transformer");
  await expect(answer(page, "Suggested price")).toContainText("$6,865.65");
  await page.getByRole("link", { name: "Rates", exact: true }).click();
  await box(page, "Escort per km").fill("3");
  await box(page, "Your name").fill("Sam Lee");
  await box(page, "Trailer 1").fill("");
  await page.getByRole("button", { name: "Save rates" }).click();
  await expect(page.getByText("Fill in every box for trailer 1.", { exact: false })).toBeVisible();
  await box(page, "Trailer 1").fill("Small flatbed");
  await page.getByRole("button", { name: "Save rates" }).click();
  await expect(page.getByText("Rates saved.")).toBeVisible();
  await expect(page.getByText("Add your own past jobs to get real ones.")).toBeVisible();
  await openSample(page, "transformer");
  await expect(answer(page, "Suggested price")).toContainText("$7,990.65"); // $900 more in escorts, with 20% profit on top
  await expect(page.getByRole("textbox", { name: "Re: Quote - transformer to Sudbury" })).toHaveValue(/Thank you,\nSam Lee\n/);
});

test("a second tab shows the change right away", async ({ page, context }) => {
  await openSample(page, "transformer");
  const other = await context.newPage();
  await other.goto("/quotes");
  await expect(other.getByLabel("Status of transformer, Pellworth Power")).toHaveValue("new");
  await page.getByLabel("Status", { exact: true }).selectOption("lost");
  await expect(other.getByLabel("Status of transformer, Pellworth Power")).toHaveValue("lost");
});

test("says so when the browser can't save", async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await openSample(page, "transformer");
  await expect(page.getByText("Could not save.", { exact: false })).toBeVisible();
});
