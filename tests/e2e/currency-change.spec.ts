import { expect, test, type Page } from "@playwright/test";
import { addTyped, keptCurrency, otherDevice, signUp } from "./helpers";

/** The day the figures are read on: the periods on Stats count back from it. */
const TODAY = new Date("2026-11-30T12:00:00");

const currency = (page: Page) => page.getByRole("combobox", { name: "Currency" });
/** What the app asks when the currency changes while the account holds amounts in the old one. */
const question = (page: Page) => page.getByRole("alertdialog");
const tab = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();

/** More › Preferences › Currency, picked as a rider picks it, with no reload on the way. What the app asks then is the test's to answer. */
async function pick(page: Page, code: string) {
  await tab(page, "More");
  await page.getByRole("link", { name: /^Preferences/ }).click();
  await currency(page).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
}
/** The account is in `code`, and this device has it from the server: a page loaded before that starts from the old currency. */
async function ridesIn(page: Page, code: string) {
  await expect(currency(page)).toContainText(code);
  await expect.poll(() => keptCurrency(page)).toBe(code);
}

async function addEntry(page: Page, name: string, cost: string) {
  await page.goto("/upkeep");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Cost").fill(cost);
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${name}`) })).toBeVisible();
}
async function setBudget(page: Page, amount: string) {
  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill(amount);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/over your .* budget/)).toBeVisible();
}

const figures = (page: Page) => page.getByRole("region", { name: "Your figures" });
const leftOut = (page: Page) => page.getByText(/not in the cost figures\.$/);
/** A line of the facts card on Stats: its label, its figure and its note. */
const fact = (page: Page, label: string) => page.getByText(label, { exact: true }).locator("xpath=..");
const month = (page: Page, name: string) => page.getByRole("heading", { name }).locator("xpath=..");
/** A fill-up's row, on Home and in History, by its day. */
const fill = (page: Page, day: string) => page.getByRole("link", { name: new RegExp(`^${day}`) });

test("changing the currency asks what becomes of the earlier amounts: kept, they stay as they were; changed, every figure reads the same in the new currency, and can be changed back", async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);

  // nothing typed yet: there is nothing to ask about
  await pick(page, "EUR");
  await ridesIn(page, "EUR");
  await expect(question(page)).toHaveCount(0);
  await pick(page, "INR");
  await ridesIn(page, "INR");

  // two fill-ups, a service and a monthly budget, typed under rupees, which the suite's device points to (playwright.config.ts)
  await addTyped(page, { date: "2026-10-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addTyped(page, { date: "2026-11-10", amount: "1500.50", fuel: "14.2", odometer: "12410" });
  await addEntry(page, "Service", "1800");
  await setBudget(page, "3000");
  await tab(page, "Home");
  await expect(figures(page)).toContainText("₹2.44/km");
  await expect(figures(page)).toContainText("₹1,141");
  await expect(figures(page)).toContainText("of ₹3,000");

  // the question says what is in rupees and what one of them would become. Closed unanswered, nothing has changed, the currency neither
  await pick(page, "USD");
  await expect(question(page).getByRole("heading", { name: "Change earlier amounts to $ too?" })).toBeVisible();
  await expect(question(page)).toContainText("2 fill-ups, 1 upkeep entry and your budget are in ₹.");
  await expect(question(page)).toContainText("Were they $ all along? Then change them, and ₹1,000 becomes $1,000. If they really are ₹, keep them.");
  await question(page).getByRole("button", { name: "Cancel" }).click();
  await expect(question(page)).toBeHidden();
  await expect(currency(page)).toContainText("INR");
  await expect(currency(page)).toBeFocused();
  // by keyboard alone: the list is searched and picked from, Escape closes the question, and focus is back on the box, not left on the page
  await page.keyboard.press("Enter");
  await page.keyboard.type("USD");
  await page.keyboard.press("Enter");
  await expect(question(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(question(page)).toBeHidden();
  await expect(currency(page)).toBeFocused();
  await expect(currency(page)).toContainText("INR");

  // with no connection the amounts cannot be changed: the rider is told, and the currency stays
  await page.context().setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline");
  await pick(page, "USD");
  await question(page).getByRole("button", { name: "Change them to $" }).click();
  await expect(page.getByText(/You’re offline/)).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 20_000 });
  await expect(currency(page)).toContainText("INR");

  // kept: the rider is in dollars, and what was typed is in rupees still, outside the dollar figures
  await pick(page, "USD");
  await question(page).getByRole("button", { name: "Keep them in ₹" }).click();
  await ridesIn(page, "USD");
  await tab(page, "Home");
  await expect(leftOut(page)).toHaveText("2 fill-ups in ₹ are not in the cost figures.");
  await expect(figures(page)).not.toContainText("2.44/km");
  await expect(figures(page)).not.toContainText(/of [₹$]/);
  await expect(fill(page, "10 Nov")).toContainText("₹1,500.50");

  // back to rupees there is nothing in dollars to ask about; then to dollars again, and this time they are changed
  await pick(page, "INR");
  await ridesIn(page, "INR");
  await expect(question(page)).toHaveCount(0);
  await pick(page, "USD");
  await question(page).getByRole("button", { name: "Change them to $" }).click();
  await expect(page.getByText("Earlier amounts are now in $")).toBeVisible();
  await ridesIn(page, "USD");

  // every figure is the one it was, in dollars: nothing is left out, and the budget is beside the monthly cost again
  await tab(page, "Home");
  await expect(figures(page)).toContainText("$2.44/km");
  await expect(figures(page)).toContainText("$1,141");
  await expect(figures(page)).toContainText("of $3,000");
  await expect(leftOut(page)).toHaveCount(0);
  await expect(fill(page, "10 Nov")).toContainText("$1,500.50");
  await expect(fill(page, "1 Oct")).toContainText("$1,000");
  await tab(page, "History");
  await expect(month(page, "November 2026")).toContainText("$1,500.50 · 92 km");
  await expect(month(page, "October 2026")).toContainText("$1,000 · 318 km");
  await tab(page, "Stats");
  await expect(fact(page, "Spent")).toContainText("$2,500.50");
  await expect(fact(page, "Other costs")).toContainText("$1,800");
  await expect(fact(page, "All in, per km")).toContainText("$6.83/km");
  await expect(fact(page, "Usual fill-up")).toContainText("$1,250.25");
  await expect(page.getByText("0 of 2 months over your $3,000 budget")).toBeVisible();
  // the entry is asked for in dollars now, with the figure that was typed
  await page.goto("/upkeep");
  await page.getByRole("button", { name: /^Service/ }).click();
  await expect(page.getByRole("dialog").getByText("Cost ($)")).toBeVisible();
  await expect(page.getByRole("dialog").getByLabel("Cost")).toHaveValue("1800.00");
  await page.keyboard.press("Escape");

  // and back: the question is about what is in dollars now, and the rupee figures are the ones first typed
  await pick(page, "INR");
  await expect(question(page)).toContainText("2 fill-ups, 1 upkeep entry and your budget are in $.");
  await question(page).getByRole("button", { name: "Change them to ₹" }).click();
  await ridesIn(page, "INR");
  await tab(page, "Home");
  await expect(figures(page)).toContainText("₹2.44/km");
  await expect(figures(page)).toContainText("of ₹3,000");
  await expect(fill(page, "10 Nov")).toContainText("₹1,500.50");
});

test("an amount the new currency cannot hold stays as it is, and the question names it before the rider answers; the rest change, also into a currency with more decimals", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.clock.setFixedTime(TODAY);
  const email = await signUp(page);

  // ₹1,500.50 alone: yen has no decimals, so there is no changing to offer. The rider is told it stays, and may still call the change off
  await addTyped(page, { date: "2026-11-10", amount: "1500.50", fuel: "14.2", odometer: "12410" });
  await pick(page, "JPY");
  await expect(question(page).getByRole("heading", { name: "Earlier amounts stay in ₹" })).toBeVisible();
  await expect(question(page)).toContainText("1 fill-up is in ₹.");
  await expect(question(page)).toContainText("₹1,500.50 cannot be written in ¥, so it stays in ₹.");
  await expect(question(page).getByRole("button")).toHaveText(["Cancel", "Change currency"]);
  await question(page).getByRole("button", { name: "Cancel" }).click();
  await expect(currency(page)).toContainText("INR");

  // with a fill-up of ₹1,000, a service and a budget beside it: those change, and ₹1,500.50 is named as the one that stays
  await addTyped(page, { date: "2026-10-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addEntry(page, "Service", "1800");
  await setBudget(page, "3000");
  // meanwhile the fill-up of 1 October is open on another of the rider's devices
  const other = await otherDevice(browser, email);
  await other.goto("/history");
  await other.getByRole("link", { name: /^1 Oct/ }).click();
  await expect(other.getByText("Amount (₹)")).toBeVisible();
  await expect(other.getByLabel("Amount paid")).toHaveValue("1000.00");
  await pick(page, "JPY");
  await expect(question(page)).toContainText("2 fill-ups, 1 upkeep entry and your budget are in ₹.");
  await expect(question(page)).toContainText("and ₹1,000 becomes ¥1,000.");
  await expect(question(page)).toContainText("₹1,500.50 cannot be written in ¥, so it stays in ₹.");
  await question(page).getByRole("button", { name: "Change them to ¥" }).click();
  await expect(page.getByText("Earlier amounts are now in ¥")).toBeVisible();
  await ridesIn(page, "JPY");
  // on the other device the open form is drawn again, in yen: its box does not keep "1000.00" under a label that now says ¥
  await expect(other.getByText("Amount (¥)")).toBeVisible();
  await expect(other.getByLabel("Amount paid")).toHaveValue("1000");
  await other.context().close();

  // ¥1,000 over the 410 km it was burnt on; the fill-up that stayed is the one thing left out
  await tab(page, "Home");
  await expect(figures(page)).toContainText("¥2.4/km");
  await expect(leftOut(page)).toHaveText("1 fill-up in ₹ is not in the cost figures.");
  await expect(fill(page, "10 Nov")).toContainText("₹1,500.50");
  await expect(fill(page, "1 Oct")).toContainText("¥1,000");
  await tab(page, "History");
  await expect(month(page, "November 2026")).toContainText("₹1,500.50 · 92 km");
  await expect(month(page, "October 2026")).toContainText("¥1,000 · 318 km");
  await page.goto("/upkeep");
  await expect(page.getByRole("button", { name: /^Service/ })).toContainText("¥1,800");

  // on to dinars, which have three decimals: what is in yen now is asked about (the budget with it), and ¥1,000 is KWD 1,000.000
  await pick(page, "KWD");
  await expect(question(page)).toContainText("1 fill-up, 1 upkeep entry and your budget are in ¥.");
  await expect(question(page)).toContainText("and ¥1,000 becomes KWD 1,000.");
  await question(page).getByRole("button", { name: "Change them to KWD" }).click();
  await ridesIn(page, "KWD");
  await tab(page, "History");
  await expect(fill(page, "1 Oct")).toContainText("KWD 1,000");
  await expect(fill(page, "10 Nov")).toContainText("₹1,500.50");
  await page.getByRole("link", { name: /^1 Oct/ }).click();
  await expect(page.getByLabel("Amount paid")).toHaveValue("1000.000");
  await page.goto("/upkeep");
  await expect(page.getByRole("button", { name: /^Service/ })).toContainText("KWD 1,800");
});
