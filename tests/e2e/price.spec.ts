/**
 * A price that did not change is not said to have changed. A fill-up's price is its amount over its litres, and a pump
 * prints the litres to two decimals: ₹100 for 0.97 L and ₹200 for 1.93 L are both ₹103.50 a litre, and stand 0.52% apart.
 * Home said "Fuel is 1% dearer" and Stats "1% dearer since 27 Nov" to a rider who pays a round amount at one price. A
 * change is said when the two bills prove it (convex/lib/mileage.ts, `priceMove`). The checks of what is not said are
 * soft, so a run on screens that say it lists every place. A dinar account at one price is in figures.spec.ts.
 *
 * A figure of litres is not always rounded. A pump can show 0.4899 L as 0.48, and a rider can type the pump's 3.18 as 3.1:
 * the rest is cut off, and the litres are up to a whole last decimal more than the figure. Taken as rounded, such a bill
 * read "Fuel is 2% dearer" at one price.
 */
import { expect, test, type Page } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

/** The day the figures are read on: the periods on Stats count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");
/** Home's card about the price. */
const card = (page: Page) => page.getByText(/^Fuel is \d+% (dearer|cheaper)/);
/** Home with the fill-up of `day` in its list: the figures and the cards are those that count it. */
const homeWith = (page: Page, day: string) => expect(page.getByRole("link").filter({ hasText: new RegExp(`^${day}`) })).toBeVisible();
/** The card of Stats' chart of the price: its title, the price, the sentence, the drawing. */
const chart = (page: Page) => page.getByRole("heading", { name: "Price per L", exact: true }).locator("xpath=ancestor::section[1]");

test("a rider who pays a round amount at one price is not told that the price changed, and is told when it does", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);

  // ₹103.50 a litre, three times: the pump prints ₹200 as 1.93 L and ₹100 as 0.97 L
  await addTyped(page, { date: "2026-11-15", amount: "200", fuel: "1.93", odometer: "12090" });
  await addTyped(page, { date: "2026-11-23", amount: "100", fuel: "0.97", odometer: "12180" });
  // it read "Fuel is 1% cheaper than at your fill-up before this one."
  await homeWith(page, "23 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await addTyped(page, { date: "2026-11-27", amount: "200", fuel: "1.93", odometer: "12225" });
  // it read "Fuel is 1% dearer than at your fill-up before this one."
  await homeWith(page, "27 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await page.goto("/stats");
  await expect(chart(page)).toContainText("₹103.63");
  // it read "1% dearer since 27 Nov: about ₹0.86 more for your usual 1.61 L."
  await expect.soft(chart(page)).not.toContainText(/dearer|cheaper/);

  // the price rises by ₹2, to ₹105.50: ₹500 is 4.74 L where it would have been 4.83
  await addTyped(page, { date: "2026-11-30", amount: "500", fuel: "4.74", odometer: "12310" });
  await expect(page.getByText("Fuel is 2% dearer than at your fill-up before this one.")).toBeVisible();
  await page.goto("/stats");
  await expect(chart(page)).toContainText("2% dearer since 30 Nov: about ₹4 more for your usual 2.39 L.");
});

test("a figure of litres that was cut off, by the pump or by the rider, is not a change of price", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await signUp(page);

  // ₹102.06 a litre all along, at a pump that cuts the litres off: ₹500 is 4.899 L, shown as 4.89, and ₹50 is 0.4899 L, shown as 0.48
  await addTyped(page, { date: "2026-11-19", amount: "500", fuel: "4.89", odometer: "11700" });
  await addTyped(page, { date: "2026-11-24", amount: "50", fuel: "0.48", odometer: "11930" });
  // it read "Fuel is 2% dearer than at your fill-up before this one."
  await homeWith(page, "24 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await page.goto("/stats");
  await expect(chart(page)).toContainText("₹104.17");
  // it read "2% dearer since 24 Nov"
  await expect.soft(chart(page)).not.toContainText(/dearer|cheaper/);

  // a fill of 3.18 L for ₹324.55, typed as 3.1: the 8 is dropped, not rounded
  await addTyped(page, { date: "2026-11-29", amount: "324.55", fuel: "3.1", odometer: "12080" });
  await homeWith(page, "29 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await page.goto("/stats");
  await expect(chart(page)).toContainText("₹104.69");
  // against the ₹500 bill it read "2% dearer since 24 Nov"
  await expect.soft(chart(page)).not.toContainText(/dearer|cheaper/);
});
