/**
 * Figures a rider can read in a currency whose unit is worth much, or is written as a word. In dinars Home's cost per km
 * was cut on every phone ("KWD 0.…"), an average was rounded to the whole dinar ("KWD 1" for 1.276 a month, "about
 * KWD 0 more"), and two of Stats' axes read "0 · 0 · 0 · 0 · 0" and "0.1 · 0.1 · 0.1". A dollar account had the same
 * sentence and the same axes. And a cost per km had one figure wherever a kilometre costs less than ten of the smallest
 * unit ("KWD 0.003/km" for 2.6 fils, "$0.03/km"), so its chart said "KWD 0.002/km" of a point it drew at 0.0024.
 * Each rider here is a browser set to a clock: that is where an account's currency comes from.
 * The checks are soft, so a run on screens that have a figure wrong lists every one of them.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { addTyped, signIn } from "./helpers";

/** The day the figures are read on: "Per month" on Home and the periods on Stats count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");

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

const figures = (page: Page) => page.getByRole("region", { name: "Your figures" });
/** The lines of Home's three figures that end in an ellipsis: a number or a note wider than its third of the screen. */
const cut = (page: Page) => figures(page).evaluate((section) => [...section.querySelectorAll(":scope > div > div")].filter((line) => line.scrollWidth > line.clientWidth).map((line) => line.textContent));
/** A chart's card on Stats, by its title. */
const chart = (page: Page, title: string) => page.getByRole("heading", { name: title, exact: true }).locator("xpath=ancestor::section[1]");
const axis = (page: Page, title: string) => chart(page, title).locator(".recharts-yAxis-tick-labels text");
/** A chart's title as its one line shows it, whether that line is cut at its edge, and how far under the card's top the chart starts. */
const head = (page: Page, title: string) => chart(page, title).evaluate((card) => {
  const h2 = card.querySelector("h2")!, box = h2.getBoundingClientRect();
  let reads = "", cut = false;
  const walker = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (!r.width || r.top >= box.bottom - 1) continue; // wrapped out of sight
    reads += node.textContent;
    cut ||= r.right > box.right + 0.5;
  }
  return { reads, cut, chartTop: Math.round(card.querySelector("[data-slot=chart]")!.getBoundingClientRect().top - card.getBoundingClientRect().top) };
});
/** The axis labels of a chart that begin left of the drawing they belong to: the axis has no room for them. */
const clipped = (page: Page, title: string) => chart(page, title).evaluate((card) => {
  const edge = card.querySelector("svg")!.getBoundingClientRect().left;
  return [...card.querySelectorAll(".recharts-yAxis-tick-labels text")].filter((label) => label.getBoundingClientRect().left < edge - 0.25).map((label) => label.textContent);
});

/**
 * Points at a chart's first point until its card says `text` of it, or ten tries are up: the chart answers a move a
 * frame later, and a busy machine can miss one. Where the card says it is the card's affair (beside the pointer, or in
 * its head), so the check that follows asks the card.
 */
async function pointAt(page: Page, title: string, text: RegExp) {
  const plot = (await chart(page, title).locator(".recharts-cartesian-grid").boundingBox())!;
  for (let tries = 0; tries < 10; tries++) {
    // 2 px inside the plot: its first point stands on its left edge
    await page.mouse.move(plot.x + 2, plot.y + plot.height / 2 + 3 + tries);
    await page.mouse.move(plot.x + 2, plot.y + plot.height / 2, { steps: 3 });
    if (await expect(chart(page, title)).toContainText(text, { timeout: 1000 }).then(() => true, () => false)) return;
  }
}

test("in dinars Home's figures are whole on a narrow phone, an average and a cost per km keep their fils, and the axes tell their gridlines apart", async ({ browser }) => {
  test.setTimeout(180_000); // room for every soft check to wait its ten seconds where the figures are wrong
  const page = await rider(browser, "Asia/Kuwait", "KWD · Kuwaiti Dinar");
  // a bike in Kuwait: 85 fils a litre, three times
  await addTyped(page, { date: "2026-10-05", amount: "1.050", fuel: "12.4", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "1.150", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "1.200", fuel: "14.1", odometer: "12410" });
  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("22.500");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  // a budget is a typed figure: to whole dinars it read "KWD 23"
  await expect.soft(page.getByText(/over your .* budget/)).toHaveText(/over your KWD\s22\.500 budget/);

  // Home: the code stands behind its number as a unit, so the number is whole whatever the width. It read "KWD 0.…" and "KWD 1"
  await page.goto("/");
  // a kilometre costs 2.6 fils: to the fils it read "0.003"
  await expect.soft(figures(page)).toContainText("0.0026 KWD/km");
  await expect.soft(figures(page)).toContainText("at 0.085 KWD/L");
  await expect.soft(figures(page)).toContainText("1.276 KWD");
  await expect.soft(figures(page)).toContainText("of 22.500 KWD");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
  }

  // Stats: the fils of an average. It read "KWD 1/month"
  await page.goto("/stats");
  await expect.soft(chart(page, "Fuel cost per month")).toContainText(/KWD\s1\.276\/month/);
  // one price, with the litres typed to one decimal: nothing says it changed. It read "1% dearer since 28 Oct: about KWD 0.006 more for your usual 13.33 L."
  await expect.soft(chart(page, "Price per L")).not.toContainText(/dearer|cheaper/);
  // a label is its gridline's value, on a round step. They read "0", five times
  await expect.soft(axis(page, "Cost per km")).toHaveText(["0.0022", "0.0024", "0.0026", "0.0028", "0.003"]);
  // over those gridlines the chart read "KWD 0.003/km", and said "KWD 0.002/km" of the point it draws at 0.0024
  await expect.soft(chart(page, "Cost per km")).toContainText(/KWD\s0\.0026\/km/);
  await pointAt(page, "Cost per km", /28 Oct\s*KWD\s0\.0024\/km/);
  await expect.soft(chart(page, "Cost per km")).toContainText(/28 Oct\s*KWD\s0\.0024\/km/);
  // the price did not move by a fils: its axis is in fils, around it. It read "0.1", five times
  await expect.soft(axis(page, "Price per L")).toHaveText(["0.083", "0.084", "0.085", "0.086", "0.087"]);
  for (const title of ["Mileage (km/l)", "Cost per km", "Price per L", "Fuel cost per month", "Distance per month"]) expect.soft(await clipped(page, title), title).toEqual([]);

  // A chart's head is one line high. Where the figure leaves the title no room, the title's tail gives way whole: at 320 px it read "Fuel cost per mo…"
  const month = chart(page, "Fuel cost per month");
  expect.soft(await head(page, "Fuel cost per month")).toMatchObject({ reads: "Fuel cost per month", cut: false });
  await page.setViewportSize({ width: 320, height: 800 });
  const rest = await head(page, "Fuel cost per month");
  expect.soft(rest).toMatchObject({ reads: "Fuel cost", cut: false });
  // while a bar is read the figure is longer still: the title is as it was, and the chart has not moved under the pointer
  await month.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(async () => { // again, if the chart was still being drawn at its new width when it was measured
    const plot = (await month.locator(".recharts-cartesian-grid").boundingBox())!;
    await page.mouse.move(plot.x + plot.width - 12, plot.y + plot.height / 2);
    await expect(month.locator("h2 + span > span").first()).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  expect.soft(await head(page, "Fuel cost per month")).toEqual(rest);

  // a litre that did get dearer, 105 fils where it was 85: the fils of what that adds to a fill-up. Whole dinars read "about KWD 0 more"
  await addTyped(page, { date: "2026-12-01", amount: "1.298", fuel: "12.36", odometer: "12790" });
  await page.goto("/stats");
  await expect.soft(chart(page, "Price per L")).toContainText(/23% dearer since 1 Dec: about KWD\s0\.261 more for your usual 13\.09 L\./);
});

test("in dollars a change under one dollar says its cents, a cost per km its tenth of a cent, and the axes tell their gridlines apart", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await rider(browser, "America/New_York", "USD · US Dollar");
  await addTyped(page, { date: "2026-10-05", amount: "10.50", fuel: "12.4", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "11.50", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "12.00", fuel: "14.1", odometer: "12410" });

  // a sign stays with its number, and an average of a dollar or more is whole, as it was
  // 2.6 cents a km read "$0.03/km". With its tenth of a cent the number is whole on every phone, as it was
  await expect.soft(figures(page)).toContainText("$0.026/km");
  await expect.soft(figures(page)).toContainText("$13");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
  }
  await page.goto("/stats");
  await expect.soft(chart(page, "Cost per km")).toContainText("$0.026/km");
  // it said "$0.02/km" of the point it draws at 0.024
  await pointAt(page, "Cost per km", /28 Oct\s*\$0\.024\/km/);
  await expect.soft(chart(page, "Cost per km")).toContainText(/28 Oct\s*\$0\.024\/km/);
  await expect.soft(chart(page, "Fuel cost per month")).toContainText("$13/month");
  // one price, with the litres typed to one decimal: nothing says it changed. It read "1% dearer since 28 Oct: about $0.06 more for your usual 13.33 L."
  await expect.soft(chart(page, "Price per L")).not.toContainText(/dearer|cheaper/);
  // they read "0 · 0 · 0 · 0 · 0" and "0.8 · 0.8 · 0.8 · 0.9 · 0.9"
  await expect.soft(axis(page, "Cost per km")).toHaveText(["0.022", "0.024", "0.026", "0.028", "0.03"]);
  await expect.soft(axis(page, "Price per L")).toHaveText(["0.83", "0.84", "0.85", "0.86", "0.87"]);

  // a litre that did get dearer, by four cents: what that adds to a fill-up is said in cents. Whole dollars read "about $0 more"
  await addTyped(page, { date: "2026-12-01", amount: "12.60", fuel: "14.12", odometer: "12820" });
  await page.goto("/stats");
  await expect.soft(chart(page, "Price per L")).toContainText("5% dearer since 1 Dec: about $0.56 more for your usual 13.53 L.");
});

test("tanks that cost alike are drawn on gridlines a tenth of a fils apart, and ones that went alike on gridlines that differ", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await rider(browser, "Asia/Kuwait", "KWD · Kuwaiti Dinar");
  // a car in Kuwait: 50 to 55 L a week at 85 fils, about 10 km to the litre every time
  await addTyped(page, { date: "2026-11-09", amount: "4.675", fuel: "55", odometer: "45210" });
  await addTyped(page, { date: "2026-11-16", amount: "4.250", fuel: "50", odometer: "45760" });
  await addTyped(page, { date: "2026-11-23", amount: "4.420", fuel: "52", odometer: "46270" });
  await addTyped(page, { date: "2026-11-30", amount: "4.590", fuel: "54", odometer: "46800" });
  // the code has no room behind a number of six characters, and is the part that goes: it read "KWD 19" beside "KWD 0.…"
  await expect.soft(figures(page)).toContainText("0.0084 KWD/km");
  await expect.soft(figures(page)).toContainText("19.206 KWD");
  expect.soft(await cut(page)).toEqual([]);

  await page.goto("/stats");
  // 8.3 to 8.5 fils a km: on round steps alone the labels were "0.0083 · 0.00835 · 0.0084 · 0.00845 · 0.0085", and before that "0", five times
  await expect.soft(axis(page, "Cost per km")).toHaveText(["0.0082", "0.0083", "0.0084", "0.0085", "0.0086"]);
  // pointed at, the first tank said "KWD 0.009/km", more than the chart's top gridline
  await pointAt(page, "Cost per km", /16 Nov\s*KWD\s0\.0085\/km/);
  await expect.soft(chart(page, "Cost per km")).toContainText(/16 Nov\s*KWD\s0\.0085\/km/);
  // it read "10 · 10.1 · 10.1 · 10.2 · 10.2"
  await expect.soft(axis(page, "Mileage (km/l)")).toHaveText(["10", "10.05", "10.1", "10.15", "10.2"]);
  // 85 fils each time, to the fils: a level line. It read "0.1", five times
  await expect.soft(axis(page, "Price per L")).toHaveText(["0.083", "0.084", "0.085", "0.086", "0.087"]);
  for (const title of ["Mileage (km/l)", "Cost per km", "Price per L", "Fuel cost per month", "Distance per month"]) expect.soft(await clipped(page, title), title).toEqual([]);
});

test("a currency of two decimals that is written as a word has the same tiles, and a price that did not move is not drawn to the paisa", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await rider(browser, "Asia/Karachi", "PKR · Pakistani Rupee");
  // 265 rupees a litre, three times
  await addTyped(page, { date: "2026-10-05", amount: "3286", fuel: "12.4", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "3578", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "3737", fuel: "14.1", odometer: "12410" });
  // the month read "PKR 3,…" at 390 px, and the note "at PKR 265.04…" at 320 and 360
  await expect.soft(figures(page)).toContainText("8.08 PKR/km");
  await expect.soft(figures(page)).toContainText("at 265.04 PKR/L");
  await expect.soft(figures(page)).toContainText("3,973 PKR");
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
  }
  await page.goto("/stats");
  // a step is no finer than the price's fourth figure. It read "265", five times
  await expect.soft(axis(page, "Price per L")).toHaveText(["264.9", "265", "265.1", "265.2", "265.3"]);
  await expect.soft(axis(page, "Cost per km")).toHaveText(["7", "7.5", "8", "8.5", "9"]);
});
