import { expect, test, type Browser, type Page } from "@playwright/test";
import { addTyped, idbCount, keepAmounts, signUp } from "./helpers";

/** The rider's currency, changed where a rider changes it (More, "Currency"), and taken by the server. */
async function ridesIn(page: Page, code: string) {
  await page.goto("/more");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  // what was typed in the currency left behind stays in it: that is what these tests are about
  await keepAmounts(page, code);
  // the box shows it once the change is queued, and the queue is empty once the server has it
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  await expect.poll(() => idbCount(page, "outbox")).toBe(0);
}

/** Another of the rider's devices: a browser window of its own, signed in to the same account. */
async function otherDevice(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.waitForFunction(() => typeof window.__e2eSignIn === "function");
  await page.evaluate((e) => window.__e2eSignIn!({ email: e, password: "e2e-password-1", flow: "signIn" }), email);
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  return page;
}

/** The writes waiting on the device to be sent (src/offline/db.ts). */
const queued = (page: Page) => page.evaluate(() => new Promise<{ fn: string; args: Record<string, unknown> }[]>((resolve) => {
  const open = indexedDB.open("unfuel-offline");
  open.onerror = () => resolve([]);
  open.onsuccess = () => {
    const all = open.result.transaction("outbox", "readonly").objectStore("outbox").getAll();
    all.onsuccess = () => { resolve(all.result); open.result.close(); };
    all.onerror = () => { resolve([]); open.result.close(); };
  };
}));

/**
 * The typed form on Add, opened while there is a connection and filled in after it has gone. The connection goes once the
 * form is in the rider's currency: a page just loaded starts from what the device kept, which can be the one before.
 */
async function typeOffline(page: Page, symbol: string, f: { date: string; amount: string; fuel: string; odometer?: string }) {
  await page.goto("/add");
  await page.getByRole("button", { name: "Type it instead" }).click();
  await expect(page.getByText(`Amount (${symbol})`)).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline");
  await page.locator('input[type="date"]').fill(f.date);
  await page.getByLabel("Amount paid").fill(f.amount);
  await page.getByLabel("Fuel in L").fill(f.fuel);
  if (f.odometer) await page.getByLabel("Odometer in km").fill(f.odometer);
}

test("a fill-up typed with no connection is stored in the currency it was typed in, though the account was moved to another on a second device before it arrived", async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  const email = await signUp(page);
  await ridesIn(page, "JPY");
  const other = await otherDevice(browser, email);
  const row = page.getByRole("link", { name: /10 Jan/ });

  // typed in yen, which has no decimals, and kept on the device
  await typeOffline(page, "¥", { date: "2026-01-10", amount: "1500", fuel: "9.43" });
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await expect(row).toContainText("¥1,500");

  // meanwhile the rider moves the account to rupees on the other device
  await ridesIn(other, "INR");

  // it arrives, and is the server's row now: still ¥1,500 on both devices. Given the account's currency it was 1500 paise, and read "₹15"
  await context.setOffline(false);
  await expect.poll(() => idbCount(page, "outbox"), { timeout: 20_000 }).toBe(0);
  await expect(row).toHaveAttribute("href", /^\/fill\/(?!tmp_)/);
  await expect(row).toContainText("¥1,500");
  // this device has the account's new currency too: the yen fill-up is in no rupee figure
  await expect(page.getByText("1 fill-up in ¥ is not in the cost figures.")).toBeVisible();
  await other.goto("/history");
  await expect(other.getByRole("link", { name: /10 Jan/ })).toContainText("¥1,500");

  // an edit goes with the currency its form shows as well (fillUps.update). The server's row can only come to differ from the
  // form's through an AI read, which this backend does not make: so the write is read where it waits, with no connection
  await row.click();
  await expect(page.getByText("Amount (¥)")).toBeVisible();
  await expect(page.getByLabel("Amount paid")).toHaveValue("1500");
  await context.setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline");
  await page.getByLabel("Amount paid").fill("1600");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => queued(page)).toMatchObject([{ fn: "fillUps:update", args: { amountMinor: 1600, currency: "JPY" } }]);
  await context.setOffline(false);
  await expect.poll(() => idbCount(page, "outbox"), { timeout: 20_000 }).toBe(0);
  await expect(other.getByRole("link", { name: /10 Jan/ })).toContainText("¥1,600");
  await other.context().close();
});

test("“Fix it” on a fill-up the server refused shows its amount in the currency it was typed in, and saves it in that, after the rider's currency has changed", async ({ page, context }) => {
  test.setTimeout(120_000);
  await signUp(page);
  await addTyped(page, { date: "2026-01-05", amount: "500", fuel: "4.7", odometer: "12500" });

  // typed with no connection, with an odometer reading lower than the fill-up before it: the server refuses it when it arrives
  await typeOffline(page, "₹", { date: "2026-01-10", amount: "1000", fuel: "9.5", odometer: "12410" });
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await context.setOffline(false);
  await expect(page.getByText("Could not sync")).toBeVisible({ timeout: 20_000 });

  // the rider moves to yen before fixing it, and Home knows: the rupee fill-up is in no yen figure
  await ridesIn(page, "JPY");
  await page.goto("/");
  await expect(page.getByText("1 fill-up in ₹ is not in the cost figures.")).toBeVisible();
  await page.getByRole("link", { name: "Fix it" }).click();
  // ₹1,000.00 is kept as 100000 paise: read as yen, the box said "100000" under "Amount (¥)" and saving it stored ¥100,000
  await expect(page.getByText("Amount (₹)")).toBeVisible();
  await expect(page.getByLabel("Amount paid")).toHaveValue("1000.00");
  await page.getByLabel("Odometer in km").fill("12600");
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Could not sync")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /10 Jan/ })).toContainText("₹1,000");
  // the server's answer, not what this device remembers of it
  await page.reload();
  await expect(page.getByRole("link", { name: /10 Jan/ })).toContainText("₹1,000");
  await expect(page.getByRole("link", { name: /10 Jan/ })).toHaveAttribute("href", /^\/fill\/(?!tmp_)/);
});
