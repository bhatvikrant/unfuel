import { expect, test, type Page } from "@playwright/test";
import { keepAmounts, signUp } from "./helpers";

/** The rider's currency, changed where a rider changes it (More), then on to Upkeep by its row: no reload on the way. */
async function ridesIn(page: Page, code: string) {
  await page.getByRole("link", { name: "More", exact: true }).click();
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  // an entry keeps the currency it was saved in: that is what this test is about
  await keepAmounts(page, code);
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  await page.getByRole("link", { name: /^Upkeep/ }).click();
  await expect(page.getByRole("heading", { name: "Upkeep" })).toBeVisible();
}

test("an Upkeep entry is edited in the currency it was saved in, whatever the rider's is by then; a new entry takes the rider's; the total is one figure per currency", async ({ page }) => {
  await signUp(page);
  const dialog = page.getByRole("dialog");
  const cost = dialog.getByLabel("Cost");
  const entry = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
  // the figure beside "Log"
  const total = page.getByRole("heading", { name: "Log", exact: true }).locator("xpath=following-sibling::span");

  // a service paid in yen, which has no decimals
  await ridesIn(page, "JPY");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  await expect(dialog.getByText("Cost (¥)")).toBeVisible();
  await dialog.getByLabel("Name").fill("Yen service");
  await cost.fill("5000");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(entry("Yen service")).toContainText("¥5,000");

  // the rider moves to rupees, which have two: the entry is still asked for in yen, and saving it leaves 5000 yen, not 500000
  await ridesIn(page, "INR");
  await entry("Yen service").click();
  await expect(dialog.getByText("Cost (¥)")).toBeVisible();
  await expect(cost).toHaveValue("5000");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(entry("Yen service")).toContainText("¥5,000");
  // the total is the yen it was paid in, not the same number read as paise
  await expect(total).toHaveText("¥5,000");

  // an entry added now is in rupees, and is not added to the yen
  await page.getByRole("button", { name: "Add entry" }).click();
  await expect(dialog.getByText("Cost (₹)")).toBeVisible();
  await dialog.getByLabel("Name").fill("Rupee tyre");
  await cost.fill("1800");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(entry("Rupee tyre")).toContainText("₹1,800");
  await expect(total).toHaveText("₹1,800 · ¥5,000");

  // back in yen the rupee entry keeps its paise: "1800.00" is not refused, and an amount with paise is saved as typed
  await ridesIn(page, "JPY");
  await entry("Rupee tyre").click();
  await expect(dialog.getByText("Cost (₹)")).toBeVisible();
  await expect(cost).toHaveValue("1800.00");
  await cost.fill("1850.50");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(entry("Rupee tyre")).toContainText("₹1,850.50");
  // whatever the rider's currency is by now, each total stays in its own
  await expect(total).toHaveText("₹1,850.50 · ¥5,000");
});
