import { expect, type Browser, type Page } from "@playwright/test";

/** A 1×1 PNG: enough of a photo for the upload path. */
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

/**
 * A fresh account through the test-only password provider (convex/auth.ts: local deployments with
 * E2E_AUTH=1 only; src/pages/Landing.tsx exposes the hook in dev builds), or the same one again
 * on another device (`flow` "signIn"). Ends on whatever the app shows that rider first.
 */
export async function signIn(page: Page, email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@unfuel.test`, flow: "signUp" | "signIn" = "signUp"): Promise<string> {
  await page.goto("/");
  await page.waitForFunction(() => typeof window.__e2eSignIn === "function");
  await page.evaluate(([e, f]) => window.__e2eSignIn!({ email: e, password: "e2e-password-1", flow: f, name: "E2E Rider" }), [email, flow]);
  return email;
}

/**
 * Sign up a fresh account and take it through its first vehicle. The suite's browser is in India
 * (playwright.config.ts), so the step the vehicle ends on is already answered with rupees.
 */
export async function signUp(page: Page, email?: string): Promise<string> {
  email = await signIn(page, email);
  // a new account is asked for its vehicle before anything else: take every step as it comes
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toHaveText("INR · Indian Rupee");
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  return email;
}

/** Another of the rider's devices: a browser window of its own, signed in to the same account. */
export async function otherDevice(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await page.waitForFunction(() => typeof window.__e2eSignIn === "function");
  await page.evaluate((e) => window.__e2eSignIn!({ email: e, password: "e2e-password-1", flow: "signIn" }), email);
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();
  return page;
}

export type Typed = { date: string; amount: string; fuel: string; odometer?: string; note?: string; photo?: boolean; station?: string };

/** Add a fill-up by typing it, as a rider would. */
export async function addTyped(page: Page, f: Typed) {
  await page.goto("/add");
  if (f.photo) await page.getByTestId("gallery-input").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Type it instead" }).click();
  await page.locator('input[type="date"]').fill(f.date);
  await page.getByLabel("Amount paid").fill(f.amount);
  await page.getByLabel("Fuel in L").fill(f.fuel);
  if (f.odometer) await page.getByLabel("Odometer in km").fill(f.odometer);
  if (f.note) await page.getByPlaceholder("Serviced, highway trip…").fill(f.note);
  if (f.station) {
    await page.getByRole("button", { name: "Choose the fuel station" }).click();
    await page.getByRole("combobox", { name: "Fuel station" }).fill(f.station);
    // one of the rider's own once it is there, added by its name the first time
    await page.getByRole("option", { name: f.station, exact: true }).or(page.getByRole("option", { name: `Use “${f.station}”` })).first().click();
    await expect(page.getByRole("button", { name: f.station, exact: true })).toBeVisible();
  }
  await page.getByRole("button", { name: "Save fill-up" }).click();
  await expect(page).toHaveURL("/");
}

/** The server's last answer to a query ("vehicles:list") as this device kept it (src/offline/store.ts keeps each one), or undefined when it kept none. */
export const kept = <T>(page: Page, query: string) => page.evaluate((name) => new Promise<T | undefined>((resolve) => {
  const open = indexedDB.open("unfuel-offline");
  open.onerror = () => resolve(undefined);
  open.onsuccess = () => {
    const all = open.result.transaction("queries", "readonly").objectStore("queries").getAll();
    all.onsuccess = () => { resolve((all.result as { name: string; value?: T }[]).find((q) => q.name === name)?.value); open.result.close(); };
    all.onerror = () => { resolve(undefined); open.result.close(); };
  };
}), query);

/** The rider's currency as the server last told this device. */
export const keptCurrency = (page: Page) => kept<{ currency?: string }>(page, "settings:get").then((s) => s?.currency);

/**
 * After a currency is picked under More › Preferences. With amounts in the one left behind, the app asks what becomes of them
 * (tests/e2e/currency-change.spec.ts): here they are kept as they are. With none it asks nothing, and the box shows `code`.
 */
export async function keepAmounts(page: Page, code: string) {
  const keep = page.getByRole("alertdialog").getByRole("button", { name: /^Keep (it|them) in / });
  await expect(page.getByRole("combobox", { name: "Currency" }).filter({ hasText: code }).or(keep)).toBeVisible();
  if (await keep.isVisible()) await keep.click();
}

/** Rows of a table in the device's offline store (src/offline/db.ts). */
export const idbCount = (page: Page, store: "queries" | "outbox" | "blobs") => page.evaluate((s) => new Promise<number>((resolve) => {
  const open = indexedDB.open("unfuel-offline");
  open.onsuccess = () => {
    const count = open.result.transaction(s, "readonly").objectStore(s).count();
    count.onsuccess = () => { resolve(count.result); open.result.close(); };
  };
  open.onerror = () => resolve(-1);
}), store);
