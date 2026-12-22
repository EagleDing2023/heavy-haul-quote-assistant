import { answer, box, copied, expect, openSample, test, typeInto } from "./use-app.ts";

test("asks the customer for a missing size, and remembers it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Transformer" })).toBeVisible();
  await expect(page.getByText("Read by a recorded answer from Gemini 3.8 Flash")).toBeVisible();
  await expect(answer(page, "Still missing")).toContainText("Height");
  await expect(answer(page, "Ontario permit")).toContainText("Oversize and overweight");
  await expect(answer(page, "Escort vehicles")).toContainText("2");
  await expect(answer(page, "Suggested price")).toContainText("$6,865.65");
  await expect(answer(page, "Suggested price")).toContainText("Early estimate");
  await expect(box(page, "Width")).toHaveValue("4.70 m");
  await expect(box(page, "Height")).toHaveValue("");

  await page.getByRole("link", { name: "Ask the customer for the missing details" }).click();
  await page.getByRole("button", { name: "Approve and copy" }).click();
  await expect(page.getByText("Follow-up reminder set for Dec 24.")).toBeVisible();
  // The quote stays open. It must not jump to the next customer.
  await expect(page.getByRole("heading", { level: 1, name: "Transformer" })).toBeVisible();
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("waiting");
  expect(await copied(page)).toMatch(/^Hi Dana,[\s\S]*- Height of the cargo at its tallest point/);

  await expect(page.getByRole("heading", { name: "Waiting for customer" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("waiting");
  await expect(page.getByRole("heading", { name: "Waiting for customer" })).toBeVisible();
});

test("a complete quote goes from price to won, and becomes a past job", async ({ page }) => {
  await openSample(page, "transformer");
  await typeInto(page, "Height", `10'6"`);
  await expect(box(page, "Height")).toHaveValue("3.20 m");
  await expect(answer(page, "Still missing")).toContainText("Nothing");
  await expect(answer(page, "Suggested price")).toContainText("Cost plus 20% profit");
  const suggested = (await answer(page, "Suggested price").locator(".price").textContent())!;

  await page.getByRole("radio", { name: /Send a price/ }).check();
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeDisabled();
  await expect(page.getByText("Type your price to write the reply.")).toBeVisible();
  await page.getByRole("button", { name: `Use the suggested ${suggested}` }).click();
  await box(page, "Your price, before tax").fill("7250");
  await expect(page.getByText(/^Leaves \$[\d,.]+ profit, 2\d\.\d% of the price\.$/)).toBeVisible();
  await page.getByRole("button", { name: "Approve and copy" }).click();
  const reply = await copied(page);
  expect(reply).toContain("Our price is $7,250.00 plus tax.");
  expect(reply).not.toMatch(/margin|profit/i);

  await page.getByRole("link", { name: "Quotes", exact: true }).click();
  await page.getByLabel("Status of transformer, Pellworth Power").selectOption("won");
  await expect(page.getByText("Won 1 of 1 decided quotes, worth $7,250.00.")).toBeVisible();
  await page.getByRole("button", { name: "Add to past jobs" }).click();
  await expect(page.getByText("Added to past jobs.")).toBeVisible();
  await page.getByRole("link", { name: "Past jobs", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "All 49 jobs" })).toBeVisible();
});

test("a price can't go out until a person settles two different numbers", async ({ page }) => {
  await openSample(page, "tank");
  await page.getByRole("radio", { name: /Send a price/ }).check();
  await page.getByRole("button", { name: /^Use the suggested/ }).click();
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeDisabled();
  await expect(page.getByText(/^First check the/)).toBeVisible();
  for (const button of await page.getByRole("button", { name: / is right$/ }).all()) await button.waitFor();
  while (await page.getByRole("button", { name: / is right$/ }).count()) await page.getByRole("button", { name: / is right$/ }).first().click();
  await expect(page.getByText(/^First check the/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeEnabled();
});

test("warns about an email that gives orders to an AI", async ({ page }) => {
  await openSample(page, "crusher");
  await expect(page.getByText("This email tries to give orders to an AI:", { exact: false })).toBeVisible();
  await page.getByRole("radio", { name: /Send a price/ }).check();
  await page.getByRole("button", { name: /^Use the suggested/ }).click();
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeDisabled();
});

test("files an email that isn't a quote, and can undo it", async ({ page }) => {
  await openSample(page, "driver");
  await page.getByRole("button", { name: "Not a quote, file it" }).click();
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("ignored");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue("new");
});

test("an edited reply can't go out with old numbers", async ({ page }) => {
  await openSample(page, "transformer");
  const text = page.getByRole("textbox", { name: "Re: Quote - transformer to Sudbury" });
  await text.fill(`${await text.inputValue()}\nPS: Happy holidays`);
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeEnabled();
  await typeInto(page, "Width", "4.2 m");
  await expect(page.getByText("The numbers changed after you edited this reply.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeDisabled();
  await page.getByRole("button", { name: "Rewrite it with the current numbers" }).click();
  await expect(text).toHaveValue(/Width: 4\.20 m/);
  await expect(text).not.toHaveValue(/PS: Happy holidays/);
  await expect(page.getByRole("button", { name: "Approve and copy" })).toBeEnabled();
});

test("every cost can be changed, and goes back with one click", async ({ page }) => {
  await openSample(page, "transformer");
  const price = answer(page, "Suggested price");
  await expect(price).toContainText("$6,865.65");
  await box(page, "Number of escort vehicles").fill("0");
  await expect(price).toContainText("$4,615.65"); // two escorts at $900 each, with 20% profit on top, is $2,250 less
  await page.getByRole("button", { name: "Reset Number of escort vehicles" }).click();
  await expect(price).toContainText("$6,865.65");
  await box(page, "Distance with the load").fill("900");
  await expect(price).not.toContainText("$6,865.65");
  await box(page, "Profit margin").fill("abc");
  await expect(page.getByText("Type a number up to 95.")).toBeVisible();
});

test("a pasted email is only text, whatever is in it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByText("Paste an email first.")).toBeVisible();
  await page.getByLabel("Paste the customer's email").fill(`From: Pat Doe <pat@example.com>\nSubject: <b>Press</b>\n\n<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>\nPress, 4 m wide`);
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByText(`<img src=x onerror="window.hacked=1">`, { exact: false })).toBeVisible();
  // A published copy (SITE=...) has a real AI.
  await expect(page.getByText(process.env.SITE ? /^Read by / : "No AI is set up. You can type the details in yourself.")).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();

  await typeInto(page, "Cargo", "press");
  await typeInto(page, "Length", "6 m");
  await typeInto(page, "Width", "13 ft");
  await typeInto(page, "Height", "3 m");
  await typeInto(page, "Weight", "44,000 lbs");
  await expect(box(page, "Weight")).toHaveValue("19,958 kg");
  await box(page, "Distance with the load").fill("200");
  await expect(answer(page, "Suggested price").locator(".price")).toHaveText(/^\$\d,\d{3}\.\d{2}$/);
  await typeInto(page, "Width", "wide");
  await expect(page.getByText(`Type a size, such as 4.7 m or 15'6".`)).toBeVisible();
});

test("says so when only the distance is missing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill("From: Nadia Okafor <nadia@brightforge.example>\nSubject: Stamping press\n\nGuelph to Kingston please");
  await page.getByRole("button", { name: "Read this email" }).click();
  const facts = { Cargo: "press", Length: "21 ft", Width: `12'9"`, Height: `11'4"`, Weight: "86,000 lbs", Pickup: "Guelph", Delivery: "Kingston", "Ready date": "second week of January", Loading: "crane at the pickup" };
  for (const [name, value] of Object.entries(facts)) await typeInto(page, name, value);
  await expect(answer(page, "Still missing")).toContainText("Distance");
  await expect(answer(page, "Ontario permit")).toContainText("Needs the distance");
  await expect(page.getByText(/^Needs /)).toHaveText(["Needs the distance", "Needs the distance", "Needs the distance."]);
  await page.getByRole("link", { name: "Look up the distance" }).click();
  await expect(box(page, "Distance with the load")).toBeInViewport();
  await box(page, "Distance with the load").fill("320");
  await expect(answer(page, "Still missing")).toContainText("Ready to price");
  await expect(answer(page, "Suggested price").locator(".price")).toHaveText(/^\$\d,\d{3}\.\d{2}$/);
  await expect(page.getByRole("link", { name: "Look over the costs, then set your price" })).toBeVisible();
});

test("opens a saved email file", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Open an .eml file").setInputFiles({ name: "quote.eml", mimeType: "message/rfc822", buffer: Buffer.from("From: Pat Doe <pat@example.com>\r\nSubject: Boiler to Barrie\r\nDate: Sat, 19 Dec 2026 10:00:00 -0500\r\nMessage-ID: <1@example.com>\r\n\r\nBoiler, 4 m wide") });
  await expect(page.getByRole("heading", { level: 1, name: "Boiler to Barrie" })).toBeVisible();
  await expect(page.getByText("Pat Doe, pat@example.com, Dec 19")).toBeVisible();
});

test("points from a customer's answer to their open quote", async ({ page }) => {
  await openSample(page, "transformer");
  await page.getByRole("button", { name: "Approve and copy" }).click();
  await page.getByRole("button", { name: "New quote" }).click();
  await page.getByLabel("Paste the customer's email").fill("From: Dana Whitlock <dana.whitlock@pellworth.example>\nSubject: Re: Quote - transformer to Sudbury\n\nThe height is 3.9 m.");
  await page.getByRole("button", { name: "Read this email" }).click();
  await expect(page.getByText("Dana Whitlock already has an open quote")).toBeVisible();
  await page.getByRole("link", { name: "transformer", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Transformer" })).toBeVisible();
});

test("typing a price always replaces the old one, however it is typed", async ({ page }) => {
  await openSample(page, "transformer");
  await page.getByRole("radio", { name: /Send a price/ }).check();
  const price = box(page, "Your price, before tax");
  const suggest = page.getByRole("button", { name: /^Use the suggested/ });
  const ways: Record<string, () => Promise<void>> = {
    "click, then type": async () => { await price.click(); await page.keyboard.type("7250"); },
    "tab in, then type fast": async () => { await page.getByRole("radio", { name: /Send a price/ }).focus(); await page.keyboard.press("Tab"); await page.keyboard.type("7250"); },
    "paste": async () => { await price.fill("$7,250.00"); },
  };
  for (const [way, type] of Object.entries(ways)) {
    await price.fill("");
    await price.press("Tab");
    await suggest.click();
    await expect(price, way).toHaveValue("6,865.65");
    await type();
    await price.press("Tab");
    await expect(price, way).toHaveValue("7,250.00");
    await expect(page.getByRole("textbox", { name: "Re: Quote - transformer to Sudbury" }), way).toHaveValue(/price is \$7,250\.00 plus tax/);
  }
  await price.fill("6865.657250");
  await expect(page.getByText("Use at most 2 decimals.")).toBeVisible();
  await price.press("Tab");
  await expect(price).toHaveValue("7,250.00");
});
