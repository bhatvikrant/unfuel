import { expect, test, type Page } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

/** The day the figures are read on: "Per month" on Home and the periods on Stats count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");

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

/** The rider's currency, changed where a rider changes it: More, "Currency". */
async function ridesIn(page: Page, code: string) {
  await page.goto("/more");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  // the server has it: a page loaded before that starts from the old currency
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

const figures = (page: Page) => page.getByRole("region", { name: "Your figures" });
/** A line of the facts card on Stats: its label, its figure and its note. */
const fact = (page: Page, label: string) => page.getByText(label, { exact: true }).locator("xpath=..");
/** A chart card's heading on Stats: its title and the figure beside it. */
const chart = (page: Page, title: string) => page.getByRole("heading", { name: title, exact: true }).locator("xpath=..");
const month = (page: Page, name: string) => page.getByRole("heading", { name }).locator("xpath=..");

test("with fill-ups in two currencies a sum gives a figure for each, a cost figure counts the rider's own, and the screen says what it left out", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);

  // a fill-up and a service paid in yen, which has no decimals; then two fill-ups and a tyre in rupees
  await ridesIn(page, "JPY");
  await addTyped(page, { date: "2026-10-01", amount: "1500", fuel: "9.43", odometer: "12000" });
  await addEntry(page, "Yen service", "5000");
  await ridesIn(page, "INR");
  await addTyped(page, { date: "2026-11-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  await addTyped(page, { date: "2026-11-24", amount: "1050", fuel: "9.9", odometer: "12830" });
  await addEntry(page, "Rupee tyre", "1800");

  // Home, in rupees: the mileage counts both stretches, the money only what was paid in rupees.
  // 420 km on the ₹1,000 of 10 November; ₹1,050 over the 14 days since. With 1500 yen read as 1500 paise these were ₹1.22/km and ₹1,155
  await page.goto("/");
  await expect(figures(page)).toContainText("≈ 43.8 km/l");
  await expect(figures(page)).toContainText("₹2.38/km");
  await expect(figures(page)).toContainText("₹2,281");
  await expect(page.getByText("1 fill-up in ¥ is not in the cost figures.")).toBeVisible();
  // both of the newest two were paid in rupees: their prices compare
  await expect(page.getByText("Fuel is 1% dearer")).toBeVisible();

  // History: each month's total in the currency its fill-ups were paid in. October read "₹15"
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(month(page, "November 2026")).toContainText("₹2,050 · 512 km");
  await expect(month(page, "October 2026")).toContainText("¥1,500 · 318 km");
  // the stretch that ended on 10 November burnt the yen fill-up's fuel: its cost is in yen, not "₹0.04/km"
  await page.getByRole("link", { name: /10 Nov/ }).click();
  await expect(page.getByText("≈ 43.5 km/l · ¥4/km")).toBeVisible();

  // Stats: sums per currency, rates and averages in rupees alone
  await page.goto("/stats");
  await expect(fact(page, "Spent")).toContainText("₹2,050 · ¥1,500");
  await expect(fact(page, "Spent")).toContainText("3 fill-ups");
  await expect(fact(page, "Other costs")).toContainText("₹1,800 · ¥5,000");
  await expect(fact(page, "Usual fill-up")).toContainText("₹1,025");
  // ₹2.38 of fuel and ₹1,800 over the 830 km ridden
  await expect(fact(page, "All in, per km")).toContainText("₹4.55/km");
  await expect(chart(page, "Cost per km")).toContainText("₹2.38/km");
  await expect(chart(page, "Price per L")).toContainText("₹106.06");
  await expect(chart(page, "Fuel cost per month")).toContainText("₹2,281/month");
  await expect(page.getByText("1 fill-up and 1 upkeep entry in ¥ are not in the cost figures.")).toBeVisible();

  // the rider moves to yen: the sums read the same, the cost figures now count the yen fill-up alone
  await ridesIn(page, "JPY");
  await page.goto("/");
  await expect(figures(page)).toContainText("¥4/km");
  await expect(figures(page)).toContainText("after one more fill-up");
  await expect(figures(page)).not.toContainText("₹2,281");
  await expect(page.getByText("2 fill-ups in ₹ are not in the cost figures.")).toBeVisible();
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(month(page, "November 2026")).toContainText("₹2,050 · 512 km");
  await expect(month(page, "October 2026")).toContainText("¥1,500 · 318 km");
  await page.goto("/stats");
  await expect(fact(page, "Spent")).toContainText("₹2,050 · ¥1,500");
  await expect(fact(page, "Usual fill-up")).toContainText("¥1,500");
  await expect(chart(page, "Cost per km")).toContainText("¥4/km");
  // one yen fill-up is no price to chart and no month to cost; the distance is not money and stays
  await expect(page.getByRole("heading", { name: "Price per L" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fuel cost per month" })).toHaveCount(0);
  await expect(chart(page, "Distance per month")).toContainText("830 km");
  await expect(page.getByText("2 fill-ups and 1 upkeep entry in ₹ are not in the cost figures.")).toBeVisible();
});

test("a monthly fuel budget keeps the currency it was set in: it is not shown as an amount of another, and is there again when the rider is back", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);
  await addTyped(page, { date: "2026-10-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addTyped(page, { date: "2026-11-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  const dialog = page.getByRole("dialog");
  const budget = page.getByText(/over your .* budget/);

  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await expect(dialog.getByText("Budget per month (₹)")).toBeVisible();
  await dialog.getByRole("textbox").fill("3000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(budget).toContainText("0 of 2 months over your ₹3,000 budget");
  await page.goto("/");
  await expect(figures(page)).toContainText("budget ₹3,000");

  // in yen it read "budget ¥300,000". The rupee fill-ups are in no yen figure either
  await ridesIn(page, "JPY");
  await page.goto("/");
  await expect(figures(page)).not.toContainText("budget");
  await expect(figures(page)).not.toContainText("300,000");
  await expect(page.getByText("2 fill-ups in ₹ are not in the cost figures.")).toBeVisible();
  // with fuel paid in yen there is a monthly cost again, and a budget to set for it: the box does not offer the rupee figure
  await addTyped(page, { date: "2026-11-20", amount: "1500", fuel: "9.4", odometer: "12800" });
  await addTyped(page, { date: "2026-11-28", amount: "1600", fuel: "9.6", odometer: "13200" });
  await expect(figures(page)).toContainText("¥6,083");
  await page.goto("/stats");
  await expect(budget).toHaveCount(0);
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await expect(dialog.getByText("Budget per month (¥)")).toBeVisible();
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  // saved empty, it leaves the rupee budget alone
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await ridesIn(page, "INR");
  await page.goto("/");
  await expect(figures(page)).toContainText("budget ₹3,000");
  await page.goto("/stats");
  await expect(budget).toContainText("your ₹3,000 budget");

  // a budget typed in yen is one of yen
  await ridesIn(page, "JPY");
  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await dialog.getByRole("textbox").fill("30000");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(budget).toContainText("your ¥30,000 budget");
  await page.goto("/");
  await expect(figures(page)).toContainText("budget ¥30,000");
});
