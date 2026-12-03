/**
 * The first vehicle, on a rider's second device. An account with no vehicle is shown the steps of adding one on
 * every device it is opened on (components/shell/AppShell.tsx). Once one device has added it, the others show
 * the app with that vehicle: a device that kept "no vehicle" does not open on the steps again, and steps left
 * open are let go, since their "Add vehicle" would write their own answers over it. The steps that saved it keep
 * their last screen, and with the server out of reach a device still opens on what it kept.
 */
import { expect, test, type Browser, type Page, type WebSocketRoute } from "@playwright/test";
import { kept, signIn } from "./helpers";

declare global {
  interface Window {
    /** Set by this file's devices: the steps of a first vehicle were on the page at some moment since it loaded. */
    __stepsShown?: boolean;
  }
}

const steps = (page: Page) => page.getByRole("heading", { name: "What do you want to track?" });
const home = (page: Page, vehicle: string) => page.getByRole("heading", { name: vehicle });
const lastScreen = (page: Page) => page.getByRole("button", { name: "Add your first fill-up" });

/** The vehicle set up on device A, as the server keeps it. */
const THAR = { name: "Thar", body: "suv", fuelType: "diesel", color: "#b3261e", plate: "MH 12 AB 1234" };

// two windows on the steps at once, and the sign-ins before them: more than the suite's minute on a busy machine
test.describe.configure({ timeout: 120_000 });

/**
 * One of the rider's devices: a browser window of its own. Its line to the server can be cut while its pages still
 * load, as on a phone with no signal (the dev server has no service worker: with no network at all nothing would load).
 * It asks for reduced motion: each window on the steps turns a 3D model, and this way draws it once.
 */
async function device(browser: Browser) {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const line = { server: "", cut: false, open: [] as WebSocketRoute[] };
  await context.routeWebSocket(/\/sync$/, (ws) => {
    line.server = new URL(ws.url()).origin.replace(/^ws/, "http");
    if (line.cut) return void ws.close();
    ws.connectToServer();
    line.open.push(ws);
  });
  // steps that were drawn and then taken away were still shown: seen here however briefly they were up
  await context.addInitScript(() => {
    new MutationObserver(() => { if (document.querySelector('nav[aria-label="Steps"]')) window.__stepsShown = true; }).observe(document, { childList: true, subtree: true });
  });
  return {
    context,
    page: await context.newPage(),
    cut() { line.cut = true; for (const ws of line.open.splice(0)) void ws.close(); },
    mend() { line.cut = false; },
    /** The account's vehicles as the server holds them, asked over its HTTP API with this device's sign-in. */
    async stored(page: Page) {
      const token = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith("__convexAuthJWT"))?.[1]);
      const res = await page.request.post(`${line.server}/api/query`, { headers: { Authorization: `Bearer ${token}` }, data: { path: "vehicles:list", args: {}, format: "json" } });
      const answer = await res.json();
      expect(answer.status, JSON.stringify(answer).slice(0, 300)).toBe("success");
      return (answer.value as Record<string, unknown>[]).map(({ name, body, fuelType, color, plate }) => ({ name, body, fuelType, color, plate }));
    },
  };
}

/** A rider with no vehicle yet, signed in on two devices. Both show the steps, and B has kept the server's "no vehicle". */
async function rider(browser: Browser) {
  const a = await device(browser), b = await device(browser);
  const email = await signIn(a.page);
  await expect(steps(a.page)).toBeVisible();
  await signIn(b.page, email, "signIn");
  await expect(steps(b.page)).toBeVisible();
  // the upkeep log is the last answer the shell waits for, and the last one kept
  await expect.poll(() => kept(b.page, "upkeep:list")).toEqual([]);
  expect(await kept(b.page, "vehicles:list")).toEqual([]);
  return { a, b };
}

/** The rider sets up their vehicle, with an answer of their own at each step, as far as the steps' last screen. */
async function addThar(page: Page) {
  const next = () => page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /^Four-wheeler/ }).click();
  await next();
  await page.getByRole("button", { name: "SUV", exact: true }).click();
  await next();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Thar");
  await next();
  await page.getByRole("button", { name: "Red", exact: true }).click();
  await next();
  await page.getByRole("textbox", { name: "Number plate" }).fill("MH 12 AB 1234");
  await next();
  await page.getByRole("button", { name: "Diesel" }).click();
  await next();
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await expect(lastScreen(page)).toBeVisible();
}

test("a device that kept “no vehicle” opens on the vehicle another device has added since, and at no moment on the steps", async ({ browser }) => {
  const { a, b } = await rider(browser);
  // B's window is closed while the vehicle is added, so it does not hear of it: what it kept still says there is none
  await b.page.close();
  await addThar(a.page);
  const again = await b.context.newPage();
  await again.goto("/");
  await expect(home(again, "Thar")).toBeVisible();
  // not even until the server had answered: on what the device kept, the steps wait for the server's word
  expect(await again.evaluate(() => window.__stepsShown)).toBeUndefined();
  expect(await a.stored(a.page)).toEqual([THAR]);
});

test("steps left open on a second device are let go when the vehicle is added on the first, whose own steps keep their last screen", async ({ browser }) => {
  const { a, b } = await rider(browser);
  // B is part way through, with an answer of its own
  await b.page.getByRole("button", { name: "Continue" }).click();
  await b.page.getByRole("button", { name: "Continue" }).click();
  await b.page.getByRole("textbox", { name: "Name", exact: true }).fill("Splendor");
  await addThar(a.page);
  // B hears of it: the account has its vehicle, and B shows it. Nothing is left there to press that would write over it.
  await expect(home(b.page, "Thar")).toBeVisible();
  await expect(b.page.getByRole("navigation", { name: "Steps" })).toHaveCount(0);
  // A saved it: its steps stay on their last screen, also now that the server's answer holds the vehicle, until the rider leaves it
  await expect(lastScreen(a.page)).toBeVisible();
  await a.page.getByRole("button", { name: "Not now" }).click();
  await expect(lastScreen(a.page)).toHaveCount(0);
  await expect(home(a.page, "Thar")).toBeVisible();
  expect(await a.stored(a.page)).toEqual([THAR]);
});

test("with the server out of reach a device opens on what it kept: its vehicle, or the steps where it kept none, and a vehicle added there is a second one", async ({ browser }) => {
  const { a, b } = await rider(browser);
  await b.page.close();
  await addThar(a.page);
  await a.page.getByRole("button", { name: "Not now" }).click();
  await expect(home(a.page, "Thar")).toBeVisible();

  // A kept its vehicle: reloaded with no line to the server, it opens on it
  a.cut();
  await a.page.reload();
  await expect(home(a.page, "Thar")).toBeVisible({ timeout: 20_000 });
  await expect(a.page.getByRole("status")).toContainText("Offline");

  // B kept "no vehicle" and cannot be told otherwise: it opens on the steps, and the rider adds a vehicle there
  b.cut();
  const again = await b.context.newPage();
  await again.goto("/");
  await expect(steps(again)).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 6; i++) await again.getByRole("button", { name: "Continue" }).click();
  await again.getByRole("button", { name: "Add vehicle" }).click();
  // it is kept on the device, and the steps stay on their last screen
  await expect(home(again, "My bike")).toBeVisible();
  await expect(lastScreen(again)).toBeVisible();

  // back in reach, it arrives as the account's second vehicle: the one set up on A is as A left it
  b.mend();
  // black is the colour a vehicle being added starts in
  await expect.poll(() => b.stored(again), { timeout: 60_000 }).toEqual([THAR, { name: "My bike", body: "commuter", color: "#16171a", fuelType: "petrol" }]);
});
