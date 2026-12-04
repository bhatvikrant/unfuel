/**
 * What the 3D models cost a rider (src/components/vehicle): the engine and a model's file are fetched
 * only by a screen that shows a model, only the one shape's file (and, at the steps' choice of shape, those
 * it offers), once, and without holding the screen up.
 */
import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers";

/** What the page asks for from here on, in order: "engine" for the 3D engine, a model's file by its address. */
function watch(page: Page) {
  const asked: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith("/models/")) asked.push(pathname);
    // stage.ts as the dev server serves it, or the chunk a build names after it
    else if (/\/stage[.-][^/]*$/.test(pathname)) asked.push("engine");
  });
  return asked;
}

/** The stage, once the shape it was asked for is on it. */
async function shown(page: Page) {
  const stage = page.getByRole("img", { name: /in 3D/ });
  await expect(stage).toHaveAttribute("aria-busy", "false");
  return stage;
}

test("a screen with no vehicle on it fetches no model and no 3D engine", async ({ page }) => {
  await signUp(page);
  const asked = watch(page);
  for (const [path, heading] of [["/", "My bike"], ["/history", "History"], ["/stats", "Stats"], ["/add", "Add fill-up"], ["/upkeep", "Upkeep"], ["/stations", "Stations"], ["/more", "More"]]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(asked).toEqual([]);
});

test("the Vehicles page fetches its vehicle's model, no other shape's, and asks for it before the engine has come", async ({ page }) => {
  await signUp(page);
  const asked = watch(page);
  await page.goto("/vehicles");
  await shown(page);
  // the model first: it is on its way while the engine is, not after it
  expect(asked).toEqual(["/models/commuter.glb", "engine"]);
});

test("the steps fetch the shapes they offer before one is picked, each once, and none with the other number of wheels", async ({ page }) => {
  await signUp(page);
  const asked = watch(page);
  await page.goto("/vehicles/new");
  await shown(page);
  // not before the shapes are offered
  expect(asked.filter((a) => a !== "engine")).toEqual(["/models/commuter.glb"]);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Cruiser", exact: true }).click();
  await shown(page);
  await page.getByRole("button", { name: "Commuter", exact: true }).click();
  await shown(page);
  await page.getByRole("button", { name: "Cruiser", exact: true }).click();
  await shown(page);
  await page.waitForLoadState("networkidle");
  expect(asked.filter((a) => a !== "engine").sort()).toEqual(["adventure", "commuter", "cruiser", "scooter", "sport"].map((b) => `/models/${b}.glb`));
});

test("a model that is slow to arrive holds nothing up: the screen is whole and answers before it is there", async ({ page }) => {
  await signUp(page);
  let arrive!: () => void;
  const held = new Promise<void>((r) => { arrive = r; });
  await page.route("**/models/*.glb", async (route) => { await held; await route.continue(); });
  await page.goto("/vehicles");
  const stage = page.getByRole("img", { name: /in 3D/ });
  await expect(stage).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("button", { name: "My bike" }).first()).toBeVisible();
  // and the rider can go on without it
  await page.getByRole("link", { name: "Add vehicle" }).click();
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Which shape is closest?" })).toBeVisible();
  // the pressed shape says its picture is still on its way, and stops saying so once it is there
  const picked = page.getByRole("button", { name: "Commuter", exact: true });
  // (not asked of the built app: its service worker fetches the model itself, where the hold above does not reach)
  if (!process.env.E2E_SW) await expect(picked).toHaveAttribute("aria-busy", "true");
  arrive();
  await shown(page);
  await expect(picked).not.toHaveAttribute("aria-busy");
});

/**
 * A phone's processor is some four times slower than the machine these run on, so the browser's is
 * slowed by that much. The drawing is done by this machine's graphics chip (playwright.config.ts), not a phone's: this is a
 * guard against a model's arrival freezing the screen (reading its file on the page, say, or making
 * its shaders in the frame that draws it), not a measure of a phone.
 */
test("a model's arrival does not freeze the screen, on a processor four times slower", async ({ page }) => {
  await signUp(page);
  await page.goto("/more");
  await expect(page.getByRole("heading", { name: "More", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const chip = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2")!;
    return String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")!.UNMASKED_RENDERER_WEBGL));
  });
  // drawn in software, a frame takes long enough to count as a freeze whatever the app does
  test.skip(/SwiftShader|llvmpipe/i.test(chip), `no graphics chip to draw on (${chip})`);
  const slow = await page.context().newCDPSession(page);
  await slow.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => {
    const w = window as unknown as { long: number[]; from: number };
    w.long = [];
    w.from = performance.now();
    new PerformanceObserver((list) => { for (const e of list.getEntries()) w.long.push(e.duration); }).observe({ type: "longtask" });
  });
  await page.getByRole("link", { name: "Vehicles" }).click();
  await shown(page);
  const took = await page.evaluate(() => performance.now() - (window as unknown as { from: number }).from);
  // the frames that first draw it are counted too
  await page.waitForTimeout(1000);
  const long = await page.evaluate(() => (window as unknown as { long: number[] }).long);
  console.log(`model shown after ${Math.round(took)} ms; long tasks: ${long.map(Math.round).join(", ") || "none"}`);
  // measured on an M4 Pro: shown within a second, the longest task some 75 ms (the engine starting up)
  expect(took).toBeLessThan(2000);
  expect(Math.max(0, ...long)).toBeLessThan(200);
});

test("the site's security policy refuses nothing a model needs: no part is left without its picture", async ({ page }) => {
  test.skip(!process.env.E2E_SW, "needs the built app, which is served under the site's policy: bun run test:e2e:offline");
  // a model's pictures are packed in its file and read from blob: addresses; refused, its tyres, seats and lamps are drawn white
  await page.addInitScript(() => {
    const w = window as unknown as { refused: string[] };
    w.refused = [];
    document.addEventListener("securitypolicyviolation", (e) => w.refused.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await signUp(page);
  await page.goto("/vehicles");
  await shown(page);
  expect(await page.evaluate(() => (window as unknown as { refused: string[] }).refused)).toEqual([]);
});

test("a model that has been shown opens with no connection", async ({ page, context }) => {
  test.skip(!process.env.E2E_SW, "needs the built app and its service worker: bun run test:e2e:offline");
  await signUp(page);
  await page.goto("/vehicles");
  await shown(page);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("models")).keys()).map((r) => new URL(r.url).pathname))).toContain("/models/commuter.glb");
  await context.setOffline(true);
  await page.reload();
  await shown(page);
});
