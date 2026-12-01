/**
 * A rider with stations, on a narrow phone. In a currency an English browser writes as a word, a station's "Average price"
 * read "KWD 0.0…" at 320 and 360 px. In any currency the stations list cut the app's own sentence under a station's name at
 * 320 px ("2% worse than your a…"), and Home's line under the vehicle's name was cut there whenever a date carried its
 * year ("…next around 12 Jan 20…"). The checks are soft, so a run on screens that have these wrong lists every one of them.
 */
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { addTyped, signIn, signUp } from "./helpers";

/** The day the screens are read on: a date outside its year is written with the year. */
const TODAY = new Date("2026-12-01T12:00:00");
const WIDTHS = [320, 360, 390];

/** A new rider on a phone in English (US) that says it is in `timezoneId`, taken through their first vehicle: the currency step reads `currency`. */
async function rider(browser: Browser, timezoneId: string, currency: string): Promise<Page> {
  const page = await (await browser.newContext({ locale: "en-US", timezoneId })).newPage();
  await page.clock.setFixedTime(TODAY);
  await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toHaveText(currency);
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  return page;
}

/** A bike that fills up every 43 days: once at one station, then three times at another. The next fill-up falls on 12 January. */
async function fillUps(page: Page, amounts: string[]) {
  const days = ["2026-07-24", "2026-09-05", "2026-10-18", "2026-11-30"], litres = ["13.0", "12.4", "13.5", "14.1"], km = ["11110", "11560", "12000", "12410"];
  for (const [i, amount] of amounts.entries()) await addTyped(page, { date: days[i], amount, fuel: litres[i], odometer: km[i], station: i ? "Ring Road" : "Corner Pump" });
}

/** The texts of the screen that are wider than the box that clips them: a figure, a sentence or a name that ends in an ellipsis. */
const cut = (page: Page) => page.locator("main").evaluate((main) => [...main.querySelectorAll("*")]
  .filter((el) => ["hidden", "clip"].includes(getComputedStyle(el).overflowX) && el.clientWidth > 1 && el.scrollWidth > el.clientWidth)
  .map((el) => el.textContent));
/** How many lines of text a box holds. */
const lines = (text: Locator) => text.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
/** What of a one-line figure is drawn inside its box: a part that wrapped under it, or runs past its edge, is not read. */
const read = (figure: Locator) => figure.evaluate((el) => {
  const box = el.getBoundingClientRect();
  let seen = "";
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width && r.top < box.bottom - 1 && r.left >= box.left - 0.01 && r.right <= box.right + 0.01) seen += node.textContent;
  }
  return seen.replace(/\p{Z}/gu, " ");
});
/** Where a piece of a text is drawn, from the left edge of its box: where it begins and where it ends. */
const drawn = (text: Locator, piece: string) => text.evaluate((el, word) => {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const at = node.textContent!.indexOf(word);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + word.length);
    const r = range.getBoundingClientRect(), edge = el.getBoundingClientRect().left;
    return { from: r.left - edge, to: r.right - edge };
  }
  return null;
}, piece);

for (const who of [
  // 85 fils a litre: the price and both its units fit half of a 320 px phone once the number comes first
  { zone: "Asia/Kuwait", currency: "KWD · Kuwaiti Dinar", amounts: ["1.125", "1.050", "1.150", "1.200"], price: "0.085 KWD/L", narrow: "0.085 KWD/L" },
  // 265 rupees a litre: the number and the code fit there, the "/L" gives way
  { zone: "Asia/Karachi", currency: "PKR · Pakistani Rupee", amounts: ["3515", "3286", "3578", "3737"], price: "265.03 PKR/L", narrow: "265.03 PKR" },
]) {
  test(`with ${who.currency}, a station's average price is whole on a narrow phone, and the stations list's sentence and Home's line take a second line where one has no room`, async ({ browser }) => {
    test.setTimeout(180_000); // room for every soft check to wait its ten seconds where the screens are wrong
    const page = await rider(browser, who.zone, who.currency);
    await fillUps(page, who.amounts);

    // Home: one line where it fits. At 320 px the year leaves no room: it read "…next around 12 Jan 20…"
    const line = page.locator("main h1 + p");
    await expect.soft(line).toHaveText("Last filled 30 Nov · next around 12 Jan 2027");
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect.soft(await cut(page), `cut on Home at ${width} px`).toEqual([]);
      expect.soft(await lines(line), `lines under the name at ${width} px`).toBe(width === 320 ? 2 : 1);
    }
    // the second line begins with its words: the dot that joins the two on one line is drawn left of the edge, out of sight
    await page.setViewportSize({ width: 320, height: 800 });
    expect.soft((await drawn(line, "·"))?.to, "where the dot ends").toBeLessThanOrEqual(0.5);
    expect.soft(Math.abs((await drawn(line, "next"))?.from ?? 99), "where the second line begins").toBeLessThan(1);

    // the list: the price beside a name does not shrink, so the sentence under the name had no room. It read "2% worse than your a…"
    await page.goto("/stations");
    const row = page.getByRole("link", { name: /Ring Road/ });
    const sentence = row.getByText(/^\d+% (better|worse) than your average$/);
    await expect.soft(sentence).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect.soft(await cut(page), `cut on Stations at ${width} px`).toEqual([]);
      expect.soft(await lines(sentence), `lines of the sentence at ${width} px`).toBe(width === 320 ? 2 : 1);
    }

    // the station's page: the code stands behind its number as a unit, so the number is whole. It read "KWD 0.0…" and "PKR 265.…"
    await row.click();
    const price = page.getByText("Average price", { exact: true }).locator("xpath=following-sibling::div");
    await expect.soft(price).toHaveText(who.price);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      expect.soft(await cut(page), `cut on the station's page at ${width} px`).toEqual([]);
      expect.soft(await read(price), `the price as read at ${width} px`).toBe(width === 320 ? who.narrow : who.price);
    }
  });
}

test("in rupees a station's average price is drawn as it was: the sign with its number, in one piece and one size", async ({ page }) => {
  await signUp(page);
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43", station: "Ring Road" });
  await page.goto("/stations");
  await page.getByRole("link", { name: /Ring Road/ }).click();
  const price = page.getByText("Average price", { exact: true }).locator("xpath=following-sibling::div");
  await expect(price).toHaveText("₹106.04/L");
  expect(await price.evaluate((el) => el.childElementCount)).toBe(0);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    expect(await read(price), `the price as read at ${width} px`).toBe("₹106.04/L");
  }
});
