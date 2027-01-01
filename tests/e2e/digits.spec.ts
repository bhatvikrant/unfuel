/**
 * Numbers under a browser whose language writes them in digits of its own (Arabic, Persian, Bangla, Marathi) or is written
 * from right to left. The app's words, dates and boxes are English, so its numbers are too ("KWD 1.200"), and a box
 * takes a number typed in another script's digits. Each rider here is a browser set to a language and a clock.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { addTyped, signIn, signUp } from "./helpers";

/** The day every device here is on: the app leaves the year off a day of this year, so the days below read the same whenever the tests run. */
const TODAY = new Date("2026-11-30T12:00:00");
/** A page on a device that says it is somewhere: the browser's language, and its time zone. */
async function device(browser: Browser, locale: string, timezoneId: string) {
  const page = await (await browser.newContext({ locale, timezoneId })).newPage();
  await page.clock.setFixedTime(TODAY);
  return page;
}
/** What an English screen should not hold: a digit of another script, a letter written right to left, a direction mark. */
const NOT_ENGLISH = /[^\P{Nd}0-9]|\p{Script=Arabic}|\p{Script=Hebrew}|\p{Bidi_Control}/u;
const english = async (page: Page) => expect(await page.locator("body").innerText()).not.toMatch(NOT_ENGLISH);

/** Where a script's zero is, and the decimal mark an Arabic keyboard types. */
const ARABIC = 0x660, DEVANAGARI = 0x966, MARK = String.fromCodePoint(0x66b);
/** A number as a keyboard of that script types it: each Latin digit swapped for the script's, a point for `mark`. */
const typed = (zero: number, text: string, mark = ".") => text.replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d))).replace(".", mark);
/** The unit Home's Mileage tile sets apart from its figure, which it can only do after a digit it knows: with none, the tile was cut. */
const mileageUnit = (page: Page) => page.getByRole("region", { name: "Your figures" }).locator("span").filter({ hasText: /^\s?km\/l$/ });

test("a rider whose browser is set to Arabic reads a dinar account in English numbers, and types in Arabic-Indic digits", async ({ browser }) => {
  test.slow(); // a first vehicle, two fill-ups, an upkeep entry, a budget, and every screen that prints them
  const page = await device(browser, "ar-KW", "Asia/Kuwait");
  const email = await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Continue" }).click();
  // the vehicle's three numbers, as an Arabic keyboard types them: none is marked wrong, and the step is passed
  await page.locator("#v-cc").fill(typed(ARABIC, "349"));
  await page.locator("#v-tank").fill(typed(ARABIC, "15"));
  await page.locator("#v-year").fill(typed(ARABIC, "2023"));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toHaveText("KWD · Kuwaiti Dinar");
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await expect(page.getByText(/· 349 cc/)).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();

  // one fill-up in Latin digits, one as the Arabic keyboard types it: 1.200 dinars, 14.1 L, 12410 km
  await addTyped(page, { date: "2026-01-01", amount: "1.150", fuel: "13.5", odometer: "12000" });
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await expect(page.locator("label").filter({ hasText: /\((?!L\)|km\))/ })).toHaveText(["Amount (KWD)", "Price per L (KWD)"]);
  await expect(page.getByText(/^last time KWD\s0\.085\/L$/)).toBeVisible();
  await english(page);
  await page.locator('input[type="date"]').fill("2026-01-10");
  await page.getByLabel("Amount paid").fill(typed(ARABIC, "1.200", MARK));
  await page.getByLabel("Fuel in L").fill(typed(ARABIC, "14.1", MARK));
  await expect(page.getByLabel("Price per L")).toHaveValue("0.085"); // worked out from the two
  await page.getByLabel("Odometer in km").fill(typed(ARABIC, "12410"));
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");

  // Home: the amount, the litres and the mileage in the digits the dates are in, and the Mileage tile whole
  const row = page.getByRole("link").filter({ hasText: /^10 Jan/ });
  await expect(row).toContainText(/KWD\s1\.200/);
  await expect(row).toContainText("14.10 L · ≈ 30.4 km/l");
  await expect(mileageUnit(page)).toHaveCount(1);
  await english(page);

  // History: amount, then distance. With the dinar's Arabic sign the two changed places on the screen
  await page.goto("/history");
  await expect(page.getByText(/^KWD\s2\.350 · 410 km$/)).toBeVisible();
  await english(page);

  // the fill-up's own page: what was typed in Arabic-Indic digits is the number it was
  await row.click();
  await expect(page.getByText(/≈ 30\.4 km\/l · KWD\s0\.0028\/km/)).toBeVisible();
  await expect(page.getByLabel("Amount paid")).toHaveValue("1.200");
  await expect(page.getByLabel("Fuel in L")).toHaveValue("14.1");
  await expect(page.getByLabel("Odometer in km")).toHaveValue("12410");
  await english(page);

  // Upkeep: a cost and two readings typed the same way
  const dialog = page.getByRole("dialog");
  await page.goto("/upkeep");
  await page.getByRole("button", { name: "Add entry" }).first().click();
  await dialog.getByLabel("Date", { exact: true }).fill("2026-01-12");
  await dialog.getByLabel("Cost", { exact: true }).fill(typed(ARABIC, "45.500", MARK));
  await dialog.getByLabel("Odometer in km").fill(typed(ARABIC, "12200"));
  await dialog.getByLabel("Next due at km").fill(typed(ARABIC, "15000"));
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Service/ }).last()).toContainText(/12 Jan · 12,200 km.*KWD\s45\.500/);
  await expect(page.getByText(/at 15,000 km$/)).toBeVisible();
  await english(page);

  // Stats: the budget typed the same way, and every figure and sentence
  await page.goto("/stats");
  await page.getByRole("radio", { name: "All", exact: true }).click(); // the fill-ups above stay in the chart however old they get
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await dialog.getByLabel("Monthly fuel budget in KWD").fill(typed(ARABIC, "20"));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/over your KWD\s20 budget/)).toBeVisible();
  await expect(page.getByText("27.60 L", { exact: true })).toBeVisible();
  await english(page);

  // the same account on a phone set to Arabic in the Emirates, whose own digits are Latin: its dinar sign was Arabic too
  const emirates = await device(browser, "ar-AE", "Asia/Dubai");
  await signIn(emirates, email, "signIn");
  await expect(emirates.getByRole("link").filter({ hasText: /^10 Jan/ })).toContainText(/KWD\s1\.200/);
  await english(emirates);
});

test("a rupee account on a phone set to Marathi reads its litres and mileage in the digits its rupees are in", async ({ browser }) => {
  // rupees were always written the Indian English way; litres and km/l followed the phone, in Devanagari digits beside them
  const page = await device(browser, "mr-IN", "Asia/Kolkata");
  await signUp(page);
  await addTyped(page, { date: "2026-01-01", amount: "1150", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-01-10", amount: typed(DEVANAGARI, "1200.50"), fuel: typed(DEVANAGARI, "14.1"), odometer: typed(DEVANAGARI, "12410") });
  const row = page.getByRole("link").filter({ hasText: /^10 Jan/ });
  await expect(row).toContainText("₹1,200.50");
  await expect(row).toContainText("14.10 L · ≈ 30.4 km/l");
  await expect(mileageUnit(page)).toHaveCount(1);
  await english(page);
  await page.goto("/stats");
  await page.getByRole("radio", { name: "All", exact: true }).click();
  await expect(page.getByText("27.60 L", { exact: true })).toBeVisible();
  await english(page);
});

test("a rider whose language writes numbers in Latin digits from left to right keeps them as the language writes them", async ({ browser }) => {
  const page = await device(browser, "de-DE", "Europe/Berlin");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toHaveText("EUR · Euro");
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await addTyped(page, { date: "2026-01-10", amount: "72.50", fuel: "41.3" });
  const row = page.getByRole("link").filter({ hasText: /^10 Jan/ });
  await expect(row).toContainText(/72,50\s€/);
  await expect(row).toContainText("41,30 L");
});
