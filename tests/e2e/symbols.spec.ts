import { expect, test } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

test("a form's label names its currency the way the amounts beside it are written", async ({ page }) => {
  await signUp(page);
  // patacas, which the browser writes with their code, "MOP 106.04": the labels once took "MOP$" from a list of the app's own
  await page.goto("/more/preferences");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "MOP · Macanese Pataca" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText("MOP");
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", odometer: "12000" });
  await addTyped(page, { date: "2026-01-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  const units = (root = page.locator("body")) => root.locator("label").filter({ hasText: /\((?!L\)|km\))/ });

  // Add: both labels, and the last price paid beside the second
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await expect(units()).toHaveText(["Amount (MOP)", "Price per L (MOP)"]);
  await expect(page.getByText(/^last time MOP\s105\.26\/L$/)).toBeVisible();

  // a fill-up's own page: the same two labels under what its tank cost
  await page.goto("/history");
  await page.getByRole("link", { name: /10 Jan/ }).click();
  await expect(page.getByText(/· MOP\s2\.44\/km$/)).toBeVisible();
  await expect(units()).toHaveText(["Amount (MOP)", "Price per L (MOP)"]);

  // Upkeep: the entry's cost, and the row it makes
  const dialog = page.getByRole("dialog");
  await page.goto("/upkeep");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  await expect(units(dialog)).toHaveText(["Cost (MOP)"]);
  await dialog.getByLabel("Name").fill("Rear tyre");
  await dialog.getByLabel("Cost").fill("1240");
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("button", { name: /^Rear tyre/ })).toContainText(/MOP\s1,240/);

  // Stats: the monthly budget, its box named the same way, and the sentence it makes
  await page.goto("/stats");
  await page.getByRole("radio", { name: "All", exact: true }).click(); // the fill-ups above stay in the chart however old they get
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await expect(units(dialog)).toHaveText(["Budget per month (MOP)"]);
  await dialog.getByLabel("Monthly fuel budget in MOP").fill("600");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/over your MOP\s600 budget/)).toBeVisible();
});
