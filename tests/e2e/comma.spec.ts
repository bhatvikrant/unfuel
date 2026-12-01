import { expect, test, type Page } from "@playwright/test";
import { addTyped, keepAmounts, keptCurrency, signUp } from "./helpers";

/**
 * A number typed with a comma. A keyboard whose decimal key is a comma types 75.750 dinars as "75,750", the way Tunisia
 * writes them. Before three digits the comma was read as a thousands separator in every currency: the fill-up was saved
 * as 75,750 dinars, with "Fill-up saved". In a currency with three decimals a lone comma is the decimal mark, and in the
 * Fuel box it is one in every currency. An amount with more decimals than its currency has is refused in words that say so.
 */

/** The day the figures are read on: the months of the budget's chart count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");

/** The rider's currency, picked where a rider picks it: More, "Currency". Amounts the account already holds stay as they are. */
async function ridesIn(page: Page, code: string) {
  await page.goto("/more/preferences");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  await keepAmounts(page, code);
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  // the server has it: a page loaded before that starts from the old currency
  await expect.poll(() => keptCurrency(page)).toBe(code);
}

const amount = (page: Page) => page.getByLabel("Amount paid");
const fuel = (page: Page) => page.getByLabel("Fuel in L");
const price = (page: Page) => page.getByLabel("Price per L");
/** A day's row on History, read from the server's answer: the page is loaded anew. */
async function row(page: Page, day: string) {
  await page.goto("/history");
  return page.getByRole("link", { name: new RegExp(`^${day}`) });
}
/** Add's typed form on a day, empty. */
async function typing(page: Page, date: string) {
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill(date);
}
const saveFill = async (page: Page) => {
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
};
/** What the app answers a save it does not take. */
const told = (page: Page, sentence: string) => page.locator("[data-sonner-toast]").filter({ hasText: sentence });

test("in dinars an amount, a price and a fuel quantity typed with a comma are read as they were meant, on Add and on the fill-up's own page", async ({ page }) => {
  test.setTimeout(120_000);
  await signUp(page);
  await ridesIn(page, "TND");

  // the amount as the bill prints it: it was taken for 75,750 dinars, and the price read "2525"
  await typing(page, "2026-10-01");
  await amount(page).fill("75,750");
  await fuel(page).fill("30");
  await expect.soft(price(page)).toHaveValue("2.525");
  await saveFill(page);
  await expect.soft(await row(page, "1 Oct")).toContainText("TND 75.750");

  // the pump's price: it was taken for 2525, and the amount worked out read "50500"
  await typing(page, "2026-11-10");
  await fuel(page).fill("20");
  await price(page).fill("2,525");
  await expect.soft(amount(page)).toHaveValue("50.5");
  await saveFill(page);
  await expect.soft(await row(page, "10 Nov")).toContainText("TND 50.500");

  // the fill-up's own page: Amount emptied and another price typed, so the form works the amount out again
  const first = await row(page, "1 Oct");
  await expect(first).toHaveAttribute("href", /^\/fill\/(?!tmp_)/);
  await first.click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await amount(page).fill("");
  await price(page).fill("2,625");
  await expect.soft(amount(page)).toHaveValue("78.75");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/history");
  await expect.soft(await row(page, "1 Oct")).toContainText("TND 78.750");

  // fuel: 39,604 L was taken for 39604, the price read "0.003" and Save answered "That fuel quantity does not look right"
  await typing(page, "2026-11-12");
  await amount(page).fill("100");
  await fuel(page).fill("39,604");
  await expect.soft(price(page)).toHaveValue("2.525");
  await saveFill(page);
  await expect(await row(page, "12 Nov")).toContainText("39.60 L");
});

test("in dinars an Upkeep cost and a monthly budget typed with a comma are dinars and millimes, not thousands of dinars", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);
  await ridesIn(page, "TND");
  // two fill-ups a month apart, typed with points: Stats then has months of fuel cost to set a budget against
  await addTyped(page, { date: "2026-10-01", amount: "75.750", fuel: "30", odometer: "12000" });
  await addTyped(page, { date: "2026-11-10", amount: "50.500", fuel: "20", odometer: "12410" });

  // a service of 45.500 dinars: it was saved as 45,500 dinars, and its row read "TND 45,500", just as it was typed
  await page.goto("/upkeep");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Oil change");
  await dialog.getByLabel("Cost").fill("45,500");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect.soft(page.getByRole("button", { name: /^Oil change/ })).toContainText("TND 45.500");

  // a budget of 300 dinars a month: it was saved as 300,000 dinars
  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await dialog.getByRole("textbox").fill("300,000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText(/over your .* budget/)).toContainText("your TND 300 budget");
});

test("an amount with more decimals than its currency has is refused in words that say so, and a comma before three digits is still a thousands separator in rupees and yen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);
  // rupees: "1,250" is a thousand two hundred and fifty, as it was
  await addTyped(page, { date: "2026-10-01", amount: "1,250", fuel: "11.8", odometer: "12000" });
  await addTyped(page, { date: "2026-11-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  await expect(await row(page, "1 Oct")).toContainText("₹1,250");

  // "1.200" has a decimal more than a rupee: the three boxes said "Type the amount paid", "That amount does not look right" and "That budget does not look right"
  const said = "An amount in INR has two decimals at most";
  await typing(page, "2026-11-12");
  await amount(page).fill("1.200");
  await fuel(page).fill("9.43");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect.soft(told(page, said)).toBeVisible();
  await expect(page).toHaveURL("/add");
  // fuel's comma is a decimal mark in rupees too: 9,434 L was taken for 9434, and the price read "0.11"
  await amount(page).fill("1000");
  await fuel(page).fill("9,434");
  await expect.soft(price(page)).toHaveValue("106");

  await page.goto("/upkeep");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Cost").fill("1.200");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect.soft(told(page, said)).toBeVisible();
  await expect(dialog).toBeVisible();

  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await dialog.getByRole("textbox").fill("1.200");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect.soft(told(page, said)).toBeVisible();
  await expect(dialog).toBeVisible();

  // yen has none: "1500.5" was answered "Type the amount paid", on Add and on a fill-up's own page
  await ridesIn(page, "JPY");
  await typing(page, "2026-11-13");
  await amount(page).fill("1500.5");
  await fuel(page).fill("9.43");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect.soft(told(page, "An amount in JPY has no decimals")).toBeVisible();
  await expect(page).toHaveURL("/add");
  // a thousands comma is one in yen
  await amount(page).fill("1,500");
  await saveFill(page);
  const yen = await row(page, "13 Nov");
  await expect(yen).toContainText("¥1,500");

  await expect(yen).toHaveAttribute("href", /^\/fill\/(?!tmp_)/);
  await yen.click();
  await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
  await amount(page).fill("1500,5");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(told(page, "An amount in JPY has no decimals")).toBeVisible();
  await expect(page).toHaveURL(/\/fill\//);
});
