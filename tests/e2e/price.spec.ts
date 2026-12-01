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
 *
 * What is kept of the litres is a number, and 1.9 is a pump's "1.90" and a rider's short "1.9" alike: typed, it counts
 * to the decimal it shows. Litres a read of the bill's photo saw are the pump's own, and count to its two decimals for as
 * long as the rider has typed no other figure over them (`litresPrinted`).
 */
import { expect, test, type Page } from "@playwright/test";
import { addTyped, idbCount, PNG, signUp } from "./helpers";

/** The day the figures are read on: the periods on Stats count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");
/** Home's card about the price. */
const card = (page: Page) => page.getByText(/^Fuel is \d+% (dearer|cheaper)/);
/** Home with the fill-up of `day` in its list: the figures and the cards are those that count it. */
const homeWith = (page: Page, day: string) => expect(page.getByRole("link").filter({ hasText: new RegExp(`^${day}`) })).toBeVisible();
/** The card of Stats' chart of the price: its title, the price, the sentence, the drawing. */
const chart = (page: Page) => page.getByRole("heading", { name: "Price per L", exact: true }).locator("xpath=ancestor::section[1]");

type Read = { amountMinor: number; quantityMilli: number; date: string };
/**
 * Stand in for the device's reader (src/lib/deviceRead.ts), which needs a real bill and an OCR engine: the page gets the
 * app's own module with `readOnDevice` answering what `addRead` left for it. Everything around the read is the app's.
 */
async function readerAnswers(page: Page) {
  await page.route(/\/src\/lib\/deviceRead\.ts/, async (route) => {
    const res = await route.fetch();
    const body = await res.text();
    expect(body.split("export async function readOnDevice("), "readOnDevice is in src/lib/deviceRead.ts once").toHaveLength(2);
    await route.fulfill({ response: res, body: `${body.replace("export async function readOnDevice(", "async function readOnDeviceItself(")}\nexport async function readOnDevice() { return JSON.parse(localStorage.getItem("e2e-read") ?? "{}"); }\n` });
  });
}
/** Add a fill-up from a photo of its bill, as an account without AI does: the device reads it, the rider may type other litres over the read's, and saves. */
async function addRead(page: Page, read: Read, typedOver?: string) {
  await page.evaluate((r) => localStorage.setItem("e2e-read", JSON.stringify(r)), read);
  await page.goto("/add");
  await page.getByTestId("gallery-input").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Fuel in L")).toHaveValue(String(read.quantityMilli / 1000));
  if (typedOver) await page.getByLabel("Fuel in L").fill(typedOver);
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  // the photo is uploaded and the fill-up sent: from here the list is the server's, with what the read saw kept on it
  await expect.poll(() => idbCount(page, "outbox")).toBe(0);
}
/** On the page of the fill-up of `day`, type `litres` (or leave them) and save. */
async function saveAgain(page: Page, day: string, litres?: string) {
  await page.goto("/");
  await page.getByRole("link").filter({ hasText: new RegExp(`^${day}`) }).click();
  await expect(page.getByLabel("Fuel in L")).toBeVisible();
  if (litres) await page.getByLabel("Fuel in L").fill(litres);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(() => idbCount(page, "outbox")).toBe(0);
  await page.goto("/");
}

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

test("a bill read from a photo counts to the pump's two decimals: a rise is told that the same litres typed do not prove", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await readerAnswers(page);
  await signUp(page);

  // ₹103.00 a litre: the pump prints ₹200 as 1.94 L, ₹500 as 4.85 L and ₹300 as 2.91 L
  await addTyped(page, { date: "2026-10-20", amount: "200", fuel: "1.94", odometer: "11560" });
  await addTyped(page, { date: "2026-11-01", amount: "500", fuel: "4.85", odometer: "11650" });
  await addTyped(page, { date: "2026-11-18", amount: "300", fuel: "2.91", odometer: "11870" });
  // the price rises by 2%, to ₹105.06, where ₹200 is 1.90 L. Typed, 1.9 is 1.85 to 2 and proves nothing; this one is photographed
  await addRead(page, { amountMinor: 20000, quantityMilli: 1900, date: "2026-11-29" });
  await homeWith(page, "29 Nov");
  await expect(page.getByText("Fuel is 2% dearer than at your fill-up before this one.")).toBeVisible();
  await page.goto("/stats");
  await expect(chart(page)).toContainText("2% dearer since 29 Nov: about ₹6 more for your usual 2.90 L.");

  // its page saves every field again: with no other figure typed, the litres are still the read's
  await saveAgain(page, "29 Nov");
  await homeWith(page, "29 Nov");
  await expect(page.getByText("Fuel is 2% dearer than at your fill-up before this one.")).toBeVisible();
});

test("litres a rider types over a read are the rider's again: rounded before saving or afterwards, they are no change of price", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(TODAY);
  await readerAnswers(page);
  await signUp(page);

  // ₹103.00 a litre all along: ₹500 is 4.85 L, ₹300 is 2.91 L, ₹200 is 1.94 L
  await addTyped(page, { date: "2026-11-01", amount: "500", fuel: "4.85", odometer: "11650" });
  await addTyped(page, { date: "2026-11-18", amount: "300", fuel: "2.91", odometer: "11870" });
  // the read sees 1.94 L and the rider types 1.9 over it before saving. Taken for a pump's 1.90 it read "Fuel is 2% dearer"
  await addRead(page, { amountMinor: 20000, quantityMilli: 1940, date: "2026-11-24" }, "1.9");
  await homeWith(page, "24 Nov");
  await expect.soft(card(page)).toHaveCount(0);

  await addTyped(page, { date: "2026-11-26", amount: "500", fuel: "4.85", odometer: "12180" });
  // saved as read, 1.94 L is no change either; then the rider rounds it to 1.9 on its page
  await addRead(page, { amountMinor: 20000, quantityMilli: 1940, date: "2026-11-29" });
  await homeWith(page, "29 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await saveAgain(page, "29 Nov", "1.9");
  await homeWith(page, "29 Nov");
  await expect.soft(card(page)).toHaveCount(0);
  await page.goto("/stats");
  await expect(chart(page)).toContainText("₹105.26");
  await expect.soft(chart(page)).not.toContainText(/dearer|cheaper/);
});
