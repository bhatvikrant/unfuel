import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * The fill form works out the third of amount, fuel and price per litre. An amount it works out has to be one its
 * currency can hold: yen has no decimals and a dinar has three, and the form rounded every amount to two.
 */

/** The rider's currency as the server last told this device (src/offline/store.ts keeps each query's answer). */
const keptCurrency = (page: Page) => page.evaluate(() => new Promise<string | undefined>((resolve) => {
  const open = indexedDB.open("unfuel-offline");
  open.onerror = () => resolve(undefined);
  open.onsuccess = () => {
    const all = open.result.transaction("queries", "readonly").objectStore("queries").getAll();
    all.onsuccess = () => { resolve((all.result as { name: string; value?: { currency?: string } }[]).find((q) => q.name === "settings:get")?.value?.currency); open.result.close(); };
    all.onerror = () => { resolve(undefined); open.result.close(); };
  };
}));

/** The rider's currency, picked where a rider picks it (More, "Currency") while the account holds no amount in the one before. */
async function ridesIn(page: Page, code: string) {
  await page.goto("/more/preferences");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  // the server has it: a page loaded before that starts from the old currency
  await expect.poll(() => keptCurrency(page)).toBe(code);
}

const amount = (page: Page) => page.getByLabel("Amount paid");
const row = (page: Page) => page.getByRole("link", { name: /10 Jan/ });

/** On a fill-up's own page: Amount emptied and a price typed, so the form works the amount out again; then saved. */
async function workedOutAgain(page: Page, price: string, shows: string, reads: string) {
  // the server's row: the one the device made is replaced as the fill-up arrives, and its page with it
  await expect(row(page)).toHaveAttribute("href", /^\/fill\/(?!tmp_)/);
  await row(page).click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await amount(page).fill("");
  await page.getByLabel("Price per L").fill(price);
  await expect(amount(page)).toHaveValue(shows);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(row(page)).toContainText(reads);
  // the server's answer, not what this device remembers of it
  await page.reload();
  await expect(row(page)).toContainText(reads);
}

for (const c of [
  // 9.43 L at ¥159 is 1499.37, and at ¥160 is 1508.8: the box read "1499.37" and Save answered "Type the amount paid"
  { code: "JPY", fuel: "9.43", price: "159", shows: "1499", reads: "¥1,499", again: { price: "160", shows: "1509", reads: "¥1,509" } },
  // 35.2 L at 0.105 is 3.696, and at 0.085 is 2.992: the box read "3.7" and the fill-up was saved 4 fils over
  { code: "KWD", fuel: "35.2", price: "0.105", shows: "3.696", reads: "KWD 3.696", again: { price: "0.085", shows: "2.992", reads: "KWD 2.992" } },
]) {
  test(`in ${c.code} an amount the form works out from fuel and price is one the currency can hold, and is saved as the box shows it, on Add and on the fill-up's own page`, async ({ page }) => {
    await signUp(page);
    await ridesIn(page, c.code);

    await page.goto("/add");
    await page.getByRole("button", { name: "Type it instead" }).click();
    await page.locator('input[type="date"]').fill("2026-01-10");
    await page.getByLabel("Fuel in L").fill(c.fuel);
    await page.getByLabel("Price per L").fill(c.price);
    await expect(amount(page)).toHaveValue(c.shows);
    await page.getByRole("button", { name: "Save fill-up" }).click();
    await expect(page).toHaveURL("/");
    await expect(row(page)).toContainText(c.reads);

    await workedOutAgain(page, c.again.price, c.again.shows, c.again.reads);
  });
}

test("a fill-up typed in yen and refused is worked out in yen after the rider has moved to rupees, on “Fix it” and then on its own page", async ({ page, context }) => {
  test.setTimeout(120_000);
  await signUp(page);
  await ridesIn(page, "JPY");

  // typed with no connection, with an odometer reading past what the server takes (2,000,000 km): it is refused when it arrives.
  // The connection goes once the form is in yen: a page just loaded starts from what the device kept
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await expect(page.getByText("Amount (¥)")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline");
  await page.locator('input[type="date"]').fill("2026-01-10");
  await amount(page).fill("1500");
  await page.getByLabel("Fuel in L").fill("9.43");
  await page.getByLabel("Odometer in km").fill("2500000");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await context.setOffline(false);
  await expect(page.getByText("Could not sync")).toBeVisible({ timeout: 20_000 });

  // the rider moves to rupees before fixing it. The form is still in yen, the currency the fill-up was typed in: worked
  // out with the rupee's two decimals the amount read "1499.37", which yen cannot hold
  await ridesIn(page, "INR");
  await page.goto("/");
  await page.getByRole("link", { name: "Fix it" }).click();
  await expect(page.getByText("Amount (¥)")).toBeVisible();
  await expect(amount(page)).toHaveValue("1500");
  await page.getByLabel("Odometer in km").fill("12600");
  await amount(page).fill("");
  await page.getByLabel("Price per L").fill("159");
  await expect(amount(page)).toHaveValue("1499");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Could not sync")).toHaveCount(0);
  await expect(row(page)).toContainText("¥1,499");

  // its own page is in yen too, under a rider in rupees
  await workedOutAgain(page, "160", "1509", "¥1,509");
});
