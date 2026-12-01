/**
 * A new account's currency: the app guesses it from where the device is and shows the guess as the
 * last step of adding the first vehicle, for the rider to confirm or change, so nobody outside India
 * types their first bill under rupees. Each rider here is a browser set to a language and a clock.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/** A page on a device that says it is somewhere: the browser's language, and its time zone. */
const device = async (browser: Browser, locale: string, timezoneId: string) => (await browser.newContext({ locale, timezoneId })).newPage();
const currencyBox = (page: Page) => page.getByRole("combobox", { name: "Currency" });
const question = (page: Page) => page.getByRole("heading", { name: "Which currency do you pay in?" });

/** A new account, taken to the last step of adding its first vehicle. */
async function toCurrencyStep(page: Page) {
  await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continue" }).click();
  await expect(question(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Step 7 of 7: Currency" })).toHaveAttribute("aria-current", "step");
}

/** From the step to the form a first fill-up is typed in. */
async function toFirstForm(page: Page) {
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Add your first fill-up" }).click();
  await page.getByRole("button", { name: "Type it instead" }).click();
}

async function typeBill(page: Page, amount: string) {
  await page.getByLabel("Amount paid").fill(amount);
  await page.getByLabel("Fuel in L").fill("14.1");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
}

async function pick(page: Page, code: string) {
  await currencyBox(page).click();
  await page.getByRole("option", { name: new RegExp(`^${code} ·`) }).click();
}

/** The Convex backend the app talks to (its own socket gives the address away), called as the page's rider: for what no screen can make any more. */
async function asRider(page: Page) {
  const socket = page.waitForEvent("websocket", (ws) => ws.url().endsWith("/sync"));
  await page.reload();
  const origin = new URL((await socket).url()).origin.replace(/^ws/, "http");
  const token = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith("__convexAuthJWT"))?.[1]);
  return async (path: string, args: Record<string, unknown>) => {
    const res = await page.request.post(`${origin}/api/mutation`, { headers: { Authorization: `Bearer ${token}` }, data: { path, args, format: "json" } });
    const body = await res.json();
    expect(body.status, JSON.stringify(body).slice(0, 300)).toBe("success");
    return body.value;
  };
}

test("a new rider is shown the currency of where their device is, and types their first bill in it", async ({ browser }) => {
  // Japan, on a phone in English (US): the clock says where the rider pays, the language does not
  const japan = await device(browser, "en-US", "Asia/Tokyo");
  await toCurrencyStep(japan);
  await expect(currencyBox(japan)).toHaveText("JPY · Japanese Yen");
  await expect(japan.getByText(/^Picked from this device/)).toBeVisible();
  await toFirstForm(japan);
  await expect(japan.getByText("Amount (¥)")).toBeVisible();
  await typeBill(japan, "2400");
  await expect(japan.getByRole("link", { name: /¥2,400/ })).toBeVisible();
  await japan.goto("/more/preferences");
  await expect(currencyBox(japan)).toHaveText("JPY · Japanese Yen");

  // Kuwait: a dinar has three decimals, which rupees refused
  const kuwait = await device(browser, "en-GB", "Asia/Kuwait");
  await toCurrencyStep(kuwait);
  await expect(currencyBox(kuwait)).toHaveText("KWD · Kuwaiti Dinar");
  await toFirstForm(kuwait);
  await typeBill(kuwait, "1.200");
  await expect(kuwait.getByRole("link", { name: /KWD\s1\.200/ })).toBeVisible();
});

test("a wrong guess is put right at the step, and with nothing to go by the rider has to choose", async ({ browser }) => {
  // a rider from India on a trip to Japan: the device points to yen, and they pay in rupees
  const trip = await device(browser, "en-IN", "Asia/Tokyo");
  await toCurrencyStep(trip);
  await expect(currencyBox(trip)).toHaveText("JPY · Japanese Yen");
  await pick(trip, "INR");
  await expect(currencyBox(trip)).toHaveText("INR · Indian Rupee");
  await expect(trip.getByText(/^Picked from this device/)).toHaveCount(0);
  await toFirstForm(trip);
  await expect(trip.getByText("Amount (₹)")).toBeVisible();

  // a clock on UTC and a language that names no country: nothing is chosen for the rider, and the step is not passed without an answer
  const nowhere = await device(browser, "en", "UTC");
  await toCurrencyStep(nowhere);
  await expect(currencyBox(nowhere)).toHaveText("Choose a currency");
  await nowhere.getByRole("button", { name: "Add vehicle" }).click();
  await expect(nowhere.getByText("Choose the currency you pay in.")).toBeVisible();
  await expect(question(nowhere)).toBeVisible();
  await expect(currencyBox(nowhere)).toHaveAttribute("aria-invalid", "true");
  await pick(nowhere, "USD");
  await expect(nowhere.getByText("Choose the currency you pay in.")).toHaveCount(0);
  await toFirstForm(nowhere);
  await expect(nowhere.getByText("Amount ($)")).toBeVisible();
});

test("an account from before the question, with a vehicle and no amount, is asked once where the device points elsewhere", async ({ page, browser }) => {
  // as accounts were made before: a vehicle, rupees by default, and nobody asked. No screen makes one now, so the server is told directly.
  const email = await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  const call = await asRider(page);
  await call("vehicles:create", { name: "Old bike", kind: "bike", fuelType: "petrol", body: "commuter" });

  // on a device in India the account is in the currency the device points to: nothing is asked
  const india = await device(browser, "en-IN", "Asia/Kolkata");
  await signIn(india, email, "signIn");
  await expect(india.getByRole("heading", { name: "Old bike" })).toBeVisible();
  await expect(question(india)).toHaveCount(0);

  // on a device in Japan it is asked, before any screen of the app, with yen as the answer
  const japan = await device(browser, "en-US", "Asia/Tokyo");
  await signIn(japan, email, "signIn");
  await expect(question(japan)).toBeVisible();
  await expect(currencyBox(japan)).toHaveText("JPY · Japanese Yen");
  await expect(japan.getByRole("heading", { name: "Old bike" })).toHaveCount(0);
  await expect(japan.getByRole("link", { name: "Add fill-up" })).toHaveCount(0);
  await japan.getByRole("button", { name: "Continue" }).click();
  await expect(japan.getByRole("heading", { name: "Old bike" })).toBeVisible();
  await japan.goto("/add");
  await japan.getByRole("button", { name: "Type it instead" }).click();
  await expect(japan.getByText("Amount (¥)")).toBeVisible();

  // once: a device that points to yet another currency does not ask again, and the account is in yen on every device
  const kuwait = await device(browser, "en-US", "Asia/Kuwait");
  await signIn(kuwait, email, "signIn");
  await expect(kuwait.getByRole("heading", { name: "Old bike" })).toBeVisible();
  await expect(question(kuwait)).toHaveCount(0);
  await india.goto("/more/preferences");
  await expect(currencyBox(india)).toHaveText("JPY · Japanese Yen");
});

test("an account that holds an amount is never asked: its currency is changed under More, where the amounts are asked about", async ({ page, browser }) => {
  const email = await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  const call = await asRider(page);
  const vehicleId = await call("vehicles:create", { name: "Old bike", kind: "bike", fuelType: "petrol", body: "commuter" });
  await call("fillUps:createManual", { vehicleId, date: "2026-01-01", amountMinor: 100_000, quantityMilli: 9430, fullTank: false });

  const japan = await device(browser, "en-US", "Asia/Tokyo");
  await signIn(japan, email, "signIn");
  await expect(japan.getByRole("heading", { name: "Old bike" })).toBeVisible();
  await expect(japan.getByRole("link", { name: /₹1,000/ })).toBeVisible();
  await expect(question(japan)).toHaveCount(0);
});
