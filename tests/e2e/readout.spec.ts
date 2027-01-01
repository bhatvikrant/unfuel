import { expect, test } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

/** A day `n` days ago, as the date box takes it. */
const ago = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

test("a Stats chart's figure follows the bar under the pointer or the arrow keys, and goes back when the pointer leaves; Sounds can be turned off", async ({ page }) => {
  await signUp(page);
  await addTyped(page, { date: ago(100), amount: "1000", fuel: "9.4", odometer: "12000" });
  await addTyped(page, { date: ago(55), amount: "1020", fuel: "9.6", odometer: "12400" });
  await addTyped(page, { date: ago(10), amount: "990", fuel: "9.2", odometer: "12810" });

  await page.goto("/stats");
  const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Fuel cost per month" }) });
  // the figure as a screen reader gets it: the digits on show are columns of 0 to 9
  const figure = card.locator("h2 + span .sr-only");
  const month = card.locator("h2 + span > span").first();
  const bars = card.locator(".recharts-bar-rectangle path");
  await expect(figure).toHaveText(/^₹[\d,]+\/month$/);
  await expect(bars.first()).toBeVisible();
  const lit = () => bars.evaluateAll((list) => list.map((b) => b.getAttribute("fill-opacity")).join(" "));

  // on a bar: its month and its own amount, and the other bars step back
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const plot = (await card.locator(".recharts-cartesian-grid").boundingBox())!;
  await page.mouse.move(plot.x + plot.width - 12, plot.y + plot.height / 2);
  await expect(figure).toHaveText(/^₹[\d,]+$/);
  await expect(month).toHaveText(/^[A-Z][a-z]+ \d{4}$/);
  const last = await month.textContent();
  expect((await lit()).split(" ").filter((o) => o === "1")).toHaveLength(1);
  expect(await lit()).toMatch(/0\.4 1$/);
  // across to the first bar: another month
  await page.mouse.move(plot.x + 12, plot.y + plot.height / 2, { steps: 8 });
  await expect(month).not.toHaveText(last!);
  expect(await lit()).toMatch(/^1 0\.4/);

  // off the chart: the period's own figure again, every bar whole
  await page.mouse.move(plot.x + plot.width / 2, plot.y - 150);
  await expect(figure).toHaveText(/^₹[\d,]+\/month$/);
  expect(await lit()).not.toContain("0.4");

  // the arrow keys read the chart the same way
  await card.getByRole("application").focus();
  await page.keyboard.press("ArrowRight");
  await expect(figure).toHaveText(/^₹[\d,]+$/);
  await expect(month).toHaveText(/^[A-Z][a-z]+ \d{4}$/);

  // Sounds: on until turned off, and the choice stays with the device
  await page.goto("/more/preferences");
  const sounds = page.getByRole("switch", { name: "Sounds" });
  await expect(sounds).toBeChecked();
  await sounds.click();
  await expect(sounds).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Sounds" })).not.toBeChecked();
});

test("a finger that slides across a Stats chart is followed below the axis and past its ends", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  await signUp(page);
  await addTyped(page, { date: ago(100), amount: "1000", fuel: "9.4", odometer: "12000" });
  await addTyped(page, { date: ago(55), amount: "1020", fuel: "9.6", odometer: "12400" });
  await addTyped(page, { date: ago(10), amount: "990", fuel: "9.2", odometer: "12810" });

  await page.goto("/stats");
  const finger = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => finger.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  // a bar chart and a line chart: both read the finger the same way
  for (const title of ["Fuel cost per month", "Cost per km"]) {
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: title }) });
    const point = card.locator("h2 + span > span").first();
    await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const plot = (await card.locator(".recharts-cartesian-grid").boundingBox())!;
    const middle = plot.y + plot.height / 2, below = plot.y + plot.height + 60, right = plot.x + plot.width;
    // where the line or the lane is, as a share of the plot's width
    const mark = async () => { const b = (await card.locator(".recharts-tooltip-cursor").boundingBox())!; return (b.x + b.width / 2 - plot.x) / plot.width; };

    await touch("touchStart", plot.x + 8, middle);
    await touch("touchMove", plot.x + 30, middle);
    await expect.poll(mark).toBeLessThan(0.3);
    const first = await point.textContent();
    // along to the far end, drifting under the axis on the way, and on past it
    for (let i = 1; i <= 10; i++) await touch("touchMove", plot.x + 30 + ((right + 10 - plot.x - 30) * i) / 10, middle + ((below - middle) * i) / 10);
    await expect.poll(mark).toBeGreaterThan(0.7);
    await expect(point).not.toHaveText(first!);
    if (title === "Fuel cost per month") await expect(card.locator(".recharts-bar-rectangle path").last()).toHaveAttribute("fill-opacity", "1");
    // and back past the start, still below
    for (let i = 1; i <= 10; i++) await touch("touchMove", right - ((right - plot.x + 10) * i) / 10, below);
    await expect.poll(mark).toBeLessThan(0.3);
    await expect(point).toHaveText(first!);
    await touch("touchEnd");
  }
});
