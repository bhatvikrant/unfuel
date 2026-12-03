/**
 * Figures a rider can read in a currency whose unit is worth much, or is written as a word. In dinars Home's cost per km
 * was cut on every phone ("KWD 0.…"), an average was rounded to the whole dinar ("KWD 1" for 1.276 a month, "about
 * KWD 0 more"), and two of Stats' axes read "0 · 0 · 0 · 0 · 0" and "0.1 · 0.1 · 0.1". A dollar account had the same
 * sentence and the same axes. And a cost per km had one figure wherever a kilometre costs less than ten of the smallest
 * unit ("KWD 0.003/km" for 2.6 fils, "$0.03/km"), so its chart said "KWD 0.002/km" of a point it drew at 0.0024.
 * With that tenth of the unit a sign that has letters ("US$0.026" in English, UK) was cut in its turn, "US$0.0…", and
 * where the sign stands behind the number the unit after it had no room ("0,053 €…" in German). The letters that give way
 * are the ones that tell a sign from another currency's: not a sign's own ("R$"), and none where the screen shows a second
 * currency, where "$" was said of both.
 * The note under a figure was one piece wherever the currency is not a word in front of its number, and was cut at
 * 320 px for a litre at 23 Hong Kong dollars ("at HK$23.00…", and a budget of "of HK$10,00…"), for francs in French
 * ("at 990 F CFA/…", and the budget "of 200 000 F C…" up to 393 px) and for a budget of six figures ("of ₩300,00…").
 * And a month of six figures was cut behind any sign ("₩289,…" in Seoul up to 430 px, "R$ 1.2…" in São Paulo with only
 * four), one of seven even bare ("2.172.…" in Jakarta): the sign gives way whole, and a number still too long stands
 * in smaller type.
 * Each rider here is a browser set to a clock: that is where an account's currency comes from.
 * The checks are soft, so a run on screens that have a figure wrong lists every one of them.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { addTyped, keepAmounts, keptCurrency, signIn } from "./helpers";

/** The day the figures are read on: "Per month" on Home and the periods on Stats count back from it. */
const TODAY = new Date("2026-12-01T12:00:00");

/** A new rider on a phone in English (US), or in `locale`, that says it is in `timezoneId`, taken through their first vehicle: the currency step reads `currency`. */
async function rider(browser: Browser, timezoneId: string, currency: string, locale = "en-US"): Promise<Page> {
  const page = await (await browser.newContext({ locale, timezoneId })).newPage();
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

/** The rider's currency, changed where a rider changes it (More, "Currency"), and what was typed in the one left behind kept in it. */
async function ridesIn(page: Page, code: string) {
  await page.goto("/more/preferences");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: new RegExp(`^${code} `) }).click();
  await keepAmounts(page, code);
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText(code);
  await expect.poll(() => keptCurrency(page)).toBe(code);
}

const figures = (page: Page) => page.getByRole("region", { name: "Your figures" });
/**
 * Home's three tiles as their lines show them: for each tile its label, its figure and the note under it, each with the
 * text the page holds for it (`all`), what stands on its one line (`reads`, a gap written as a space: what gave way has
 * wrapped out of sight under it), whether that ends past the box that clips it (`cut`) and the largest type it is in
 * (`type`, in px). Read off what is drawn, so a line that is one piece of text reads too. Past by any fraction of a pixel
 * a browser draws an ellipsis for: a box's scrollWidth is in whole pixels, and still equals its clientWidth for a figure
 * of 98.94 px in a line of 98.66 ("NZ$1,244" at 412 px, drawn "NZ$1,2…"). A shorter writing of a figure or a note is drawn by a
 * style and is no text of the page (Home.tsx, Longest): it is read off its box, which has no width where the style
 * draws nothing. A text stands on the line where its middle does, inside the line and inside every box between the
 * two that clips what it holds: a text's own box is higher than its line by what its font says, so the text of the
 * line under, and a writing hung over the top of the line, reach into the line with nothing of them drawn there.
 */
const lines = (page: Page) => figures(page).evaluate((section) => [...section.children].map((tile) => [...tile.children].map((line) => {
  const box = line.getBoundingClientRect();
  let reads = "", cut = false, type = 0;
  const piece = (node: Node, text: string, r: DOMRect) => {
    const middle = (r.top + r.bottom) / 2, holds = (b: DOMRect) => middle > b.top && middle < b.bottom;
    let seen = r.width > 0 && holds(box);
    for (let a = node.parentElement!; seen && a !== line; a = a.parentElement!) seen = getComputedStyle(a).overflowY === "visible" || holds(a.getBoundingClientRect());
    if (!seen) return;
    reads += text;
    // the nearest box that clips it: the line, or a box in it that cuts its own text
    let clip = node.parentElement!;
    while (clip !== line && getComputedStyle(clip).overflowX === "visible") clip = clip.parentElement!;
    // by a 64th of a pixel over, a browser still draws a text whole
    cut ||= r.right > clip.getBoundingClientRect().right + 0.02;
    type = Math.max(type, parseFloat(getComputedStyle(node instanceof Element ? node : node.parentElement!).fontSize));
  };
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) {
      const range = document.createRange();
      range.selectNodeContents(node);
      piece(node, node.data, range.getBoundingClientRect());
    } else if (node instanceof HTMLElement && node.dataset.text !== undefined) piece(node, node.dataset.text, node.getBoundingClientRect());
  }
  return { all: line.textContent!, reads: reads.replace(/\p{Z}/gu, " "), cut, type };
})));
/** The lines of Home's three figures that end in an ellipsis: a number or a note wider than its third of the screen. */
const cut = async (page: Page) => (await lines(page)).flat().filter((line) => line.cut).map((line) => line.all);
/** What the figure of the tile called `label` shows, or the note under it (`line` 2). */
const shown = async (page: Page, label: string, line = 1) => (await lines(page)).find(([name]) => name.all.startsWith(label))![line].reads;
/** The type the figure of the tile called `label` is in, in px. */
const type = async (page: Page, label: string) => (await lines(page)).find(([name]) => name.all.startsWith(label))![1].type;
/** What a copy of Home's three tiles holds: the text of all of them, selected. */
const copied = (page: Page) => figures(page).evaluate((section) => {
  getSelection()!.selectAllChildren(section);
  return getSelection()!.toString();
});
/** A month of four weekly fill-ups, a car's 39 to 41 L unless `litres` says other, each paid as given, and a monthly budget set on Stats. Ends on Home. */
async function month(page: Page, amounts: string[], budget: string, litres = ["40", "39", "41", "40"]) {
  const weeks = [["2026-11-09", "45210"], ["2026-11-16", "45700"], ["2026-11-23", "46190"], ["2026-11-30", "46700"]];
  for (const [i, [date, odometer]] of weeks.entries()) await addTyped(page, { date, amount: amounts[i], fuel: litres[i], odometer });
  await page.goto("/stats");
  await page.getByRole("button", { name: "Set a monthly budget" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill(budget);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/");
}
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

test("where a currency's sign has letters, or stands behind its number, Home's cost per km is whole on a phone", async ({ browser }) => {
  test.setTimeout(180_000);
  // dollars as a browser in English (UK) writes them, "US$". With its tenth of a cent the figure read "US$0.0…" at 320, 360 and 390 px
  const page = await rider(browser, "America/New_York", "USD · US Dollar", "en-GB");
  await addTyped(page, { date: "2026-10-05", amount: "10.50", fuel: "12.4", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "11.50", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "12.00", fuel: "14.1", odometer: "12410" });
  // the whole figure is on the page, for a screen reader; what a line has no room for has wrapped out of sight
  await expect.soft(figures(page)).toContainText("US$0.026/km");
  for (const [width, reads] of [[320, "$0.026"], [360, "$0.026"], [390, "$0.026"], [412, "US$0.026"], [1280, "US$0.026/km"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(page, "Cost per km"), `at ${width} px`).toBe(reads);
    // the letters stay wherever there is room for them
    expect.soft(await shown(page, "Per month"), `at ${width} px`).toBe("US$13");
  }

  // euros as a browser in German writes them, the sign behind the number: with "/km" it was one piece, and read "0,053 €…"
  const german = await rider(browser, "Europe/Berlin", "EUR · Euro", "de-DE");
  await addTyped(german, { date: "2026-10-05", amount: "21.70", fuel: "12.4", odometer: "11560" });
  await addTyped(german, { date: "2026-10-28", amount: "23.75", fuel: "13.5", odometer: "12000" });
  await addTyped(german, { date: "2026-11-30", amount: "24.95", fuel: "14.1", odometer: "12410" });
  for (const [width, reads] of [[320, "0,053 €"], [360, "0,053 €"], [390, "0,053 €"], [412, "0,053 €/km"], [1280, "0,053 €/km"]] as const) {
    await german.setViewportSize({ width, height: 800 });
    expect.soft(await cut(german), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(german, "Cost per km"), `at ${width} px`).toBe(reads);
  }

  // dollars as a browser in French writes them, the letters behind the symbol: they wrap downwards, and the line that shows is the number's
  const french = await rider(browser, "America/New_York", "USD · US Dollar", "fr-FR");
  await addTyped(french, { date: "2026-10-05", amount: "10.50", fuel: "12.4", odometer: "11560" });
  await addTyped(french, { date: "2026-10-28", amount: "11.50", fuel: "13.5", odometer: "12000" });
  await addTyped(french, { date: "2026-11-30", amount: "12.00", fuel: "14.1", odometer: "12410" });
  for (const [width, reads] of [[320, "0,026 $"], [360, "0,026 $"], [390, "0,026 $"], [430, "0,026 $US"], [1280, "0,026 $US/km"]] as const) {
    await french.setViewportSize({ width, height: 800 });
    expect.soft(await cut(french), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(french, "Cost per km"), `at ${width} px`).toBe(reads);
    expect.soft(await shown(french, "Per month"), `at ${width} px`).toBe("13 $US");
  }
});

test("a month's sign gives up its letters as a cost per km's does, and a number too long by itself stands in smaller type", async ({ browser }) => {
  test.setTimeout(120_000);
  // a lorry, in dollars as a browser in English (UK) writes them: a month of four figures read "US$3,9…" on a phone
  const page = await rider(browser, "America/New_York", "USD · US Dollar", "en-GB");
  await addTyped(page, { date: "2026-10-05", amount: "3500.00", fuel: "412", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "3600.00", fuel: "424", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "3750.00", fuel: "441", odometer: "12410" });
  for (const [width, reads] of [[320, "$3,992"], [360, "$3,992"], [390, "$3,992"], [430, "US$3,992"], [1280, "US$3,992"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(page, "Per month"), `at ${width} px`).toBe(reads);
  }
  // one bill of two million takes the month to seven figures: more than a third of a phone holds in its own type with no
  // sign at all. It ended in an ellipsis, "$1,071,…". The number stands alone, in type small enough for it to be whole
  await addTyped(page, { date: "2026-12-01", amount: "2000000.00", fuel: "440", odometer: "12820" });
  await expect.soft(figures(page)).toContainText("US$1,071,174");
  for (const [width, own] of [[320, 18], [390, 22]] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(page, "Per month"), `at ${width} px`).toBe("1,071,174");
    const small = await type(page, "Per month");
    expect.soft(small, `type at ${width} px`).toBeLessThan(own);
    expect.soft(small, `type at ${width} px`).toBeGreaterThanOrEqual(12);
    // the figures beside it are in the type they were in
    expect.soft(await type(page, "Mileage"), `at ${width} px`).toBe(own);
    expect.soft(await type(page, "Cost per km"), `at ${width} px`).toBe(own);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  expect.soft(await cut(page)).toEqual([]);
  expect.soft(await shown(page, "Per month")).toBe("US$1,071,174");
});

test("a sign keeps the letters that are its own, and every letter where the screen shows a second currency", async ({ browser }) => {
  test.setTimeout(180_000);
  // reais as a browser in Portuguese (Brazil) writes them. "R$" is the real's sign: with its letter given way a month read "$ 1.244"
  const real = await rider(browser, "America/Sao_Paulo", "BRL · Brazilian Real", "pt-BR");
  await addTyped(real, { date: "2026-10-05", amount: "1000.00", fuel: "170", odometer: "11560" });
  await addTyped(real, { date: "2026-10-28", amount: "1100.00", fuel: "187", odometer: "14000" });
  await addTyped(real, { date: "2026-11-30", amount: "1190.00", fuel: "202", odometer: "16600" });
  for (const [width, month] of [[320, "1.244"], [360, "1.244"], [375, "1.244"], [390, "R$ 1.244"]] as const) {
    await real.setViewportSize({ width, height: 800 });
    // whole or, where a line has no room for it, not there at all (it read "R$ 1.2…" at 320, 360 and 375 px): never another sign
    expect.soft(await cut(real), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(real, "Per month"), `at ${width} px`).toBe(month);
    expect.soft(await shown(real, "Cost per km"), `at ${width} px`).toBe("R$ 0,42");
  }

  // Canadian dollars as a browser in English (US) writes them, "CA$". Alone on the screen the sign gives up its letters
  const page = await rider(browser, "America/Toronto", "CAD · Canadian Dollar");
  await addTyped(page, { date: "2026-10-05", amount: "10.50", fuel: "12.4", odometer: "11560" });
  await addTyped(page, { date: "2026-10-28", amount: "11.50", fuel: "13.5", odometer: "12000" });
  await addTyped(page, { date: "2026-11-30", amount: "12.00", fuel: "14.1", odometer: "12410" });
  await page.setViewportSize({ width: 375, height: 800 });
  expect.soft(await shown(page, "Cost per km")).toBe("$0.026");
  // then a tank filled across the border, paid in US dollars, which that browser writes "$". The tile read "$0.027" over
  // "at $0.89/L" and "1 fill-up in $ is not in the cost figures.": one sign for two currencies. Now the sign is whole, and
  // on a line with no room for it the figure stands in smaller type, where it ended in an ellipsis ("CA$0.0…")
  await ridesIn(page, "USD");
  await addTyped(page, { date: "2026-12-01", amount: "12.60", fuel: "14.12", odometer: "12820" });
  await ridesIn(page, "CAD");
  await page.goto("/");
  await expect(page.getByText("1 fill-up in $ is not in the cost figures.")).toBeVisible();
  await expect.soft(figures(page)).toContainText("at $0.89/L");
  for (const [width, reads] of [[320, "CA$0.027"], [375, "CA$0.027"], [390, "CA$0.027"], [1280, "CA$0.027/km"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(page, "Cost per km"), `at ${width} px`).toBe(reads);
    expect.soft(await shown(page, "Per month"), `at ${width} px`).toBe("CA$13");
  }
});

test("the note under a figure gives way where a phone has no room for it: what follows its number, a sign's letters, and with neither its first word", async ({ browser }) => {
  test.setTimeout(240_000);
  // a van in Hong Kong, in English (US): a litre at 23 dollars, 80 L a week, a budget of ten thousand. The notes were one piece each, and read "at HK$23.00…" and "of HK$10,00…" at 320 px
  const page = await rider(browser, "Asia/Hong_Kong", "HKD · Hong Kong Dollar");
  await month(page, ["1840.00", "1794.00", "1886.00", "1840.00"], "10000", ["80", "78", "82", "80"]);
  // the whole note is on the page, for a screen reader; what a line has no room for has wrapped out of sight
  await expect.soft(figures(page)).toContainText("at HK$23.00/L");
  await expect.soft(figures(page)).toContainText("of HK$10,000");
  // the unit goes first, as under the figure over it ("HK$3.76"); a budget has none, and its sign's letters go, as its figure's have ("$7,995")
  for (const [width, price, budget] of [[320, "at HK$23.00", "of $10,000"], [344, "at HK$23.00/L", "of HK$10,000"], [360, "at HK$23.00/L", "of HK$10,000"], [390, "at HK$23.00/L", "of HK$10,000"], [1280, "at HK$23.00/L", "of HK$10,000"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    expect.soft(await cut(page), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(page, "Cost per km", 2), `at ${width} px`).toBe(price);
    expect.soft(await shown(page, "Per month", 2), `at ${width} px`).toBe(budget);
  }
  // what a line shows is drawn: the page's text is the whole note, once and in one piece, so a copy of the tiles has it
  // on one line and a screen reader says it once. As a row of parts it was copied as "at", "HK", "$23.00" and "/L", on four
  await page.setViewportSize({ width: 320, height: 800 });
  expect.soft((await copied(page)).split("\n")).toEqual(expect.arrayContaining(["at HK$23.00/L", "of HK$10,000"]));
  const read = await figures(page).ariaSnapshot();
  expect.soft(read).toContain("at HK$23.00/L");
  expect.soft(read.match(/10,000/g)).toHaveLength(1);
  // and what is under a line stays there. A line that hides it can be scrolled to it: in Safari's engine a search of the
  // page did, for a number the tile shows, and left the line reading the text under it, cut ("of HK$10,00…"). A script's
  // scroll to each text of the page stands in for that search: in Chrome's engine, which runs this, a search scrolled no line
  const before = await lines(page);
  // (each of a tile's three lines has a text under it here to be scrolled to: the label's bracket, a unit, a note's own end)
  for (const line of [0, 1, 2]) expect.soft(before.some((tile) => tile[line] && tile[line].all.replace(/\p{Z}/gu, " ") !== tile[line].reads), `a text under line ${line + 1} of a tile`).toBe(true);
  await figures(page).evaluate((section) => { for (let texts = document.createTreeWalker(section, NodeFilter.SHOW_TEXT), text = texts.nextNode(); text; text = texts.nextNode()) text.parentElement!.scrollIntoView({ block: "nearest" }); });
  expect.soft(await lines(page), "after a scroll to every text of the tiles").toEqual(before);
  // a browser may set small type larger than these lines were made for (a minimum font size): the writing a line shows
  // still stands where a note that is whole does. Hung from a box as high as the line's own, it stood a third of a line lower
  await page.addStyleTag({ content: '[aria-label="Your figures"] .text-xs { font-size: 16px !important }' });
  const [whole, shorter] = await figures(page).evaluate((section) => {
    const words = document.createRange();
    words.selectNodeContents(section.children[0].children[2]);
    // no number where no writing is drawn: the check fails, and the test goes on
    return [words.getBoundingClientRect().top, section.children[2].children[2].querySelector("[data-text]")?.getBoundingClientRect().top ?? NaN];
  });
  expect.soft(Math.abs(shorter - whole)).toBeLessThan(0.5);
  // and one too long for the line even so ends in an ellipsis: it is as wide as its line, no wider
  expect.soft(await cut(page)).toContain("of HK$10,000");
  // Safari 16.4 to 16.6 draw no ellipsis on a line that clips, and no engine here is one of them. What they do not know is
  // the property the lines' class asks about: with that rule taken out of the page's styles every line hides, as it does there
  expect.soft(await figures(page).evaluate((section) => {
    const drop = (rules: CSSRuleList, from: CSSStyleSheet | CSSGroupingRule) => {
      for (let i = rules.length - 1; i >= 0; i--) {
        const rule = rules[i];
        if (rule instanceof CSSSupportsRule && /^\(contain-intrinsic-size:\s*1px\)$/.test(rule.conditionText)) from.deleteRule(i);
        else if ("cssRules" in rule) drop((rule as CSSGroupingRule).cssRules, rule as CSSGroupingRule);
      }
    };
    for (const sheet of document.styleSheets) drop(sheet.cssRules, sheet);
    return [...new Set([...section.querySelectorAll(":scope > div > div")].map((line) => getComputedStyle(line).overflowY))];
  }), "the lines' overflow with the rule taken out").toEqual(["hidden"]);

  // a car in Dakar, in French, which writes the franc behind its number: "at 990 F CFA/…" at 320 px, and the budget "of 200 000 F C…" up to 393 px
  const french = await rider(browser, "Africa/Dakar", "XOF · West African CFA Franc", "fr-SN");
  await month(french, ["39600", "38610", "40590", "39600"], "200000");
  await expect.soft(figures(french)).toContainText(/at 990\sF\sCFA\/L/);
  await expect.soft(figures(french)).toContainText(/of 200\s000\sF\sCFA/);
  // a currency's word behind its number is a unit, as one in front is: it goes after "/L", and the number stays
  for (const [width, price, budget] of [[320, "at 990 F CFA", "of 200 000"], [360, "at 990 F CFA/L", "of 200 000"], [390, "at 990 F CFA/L", "of 200 000"], [412, "at 990 F CFA/L", "of 200 000 F CFA"], [1280, "at 990 F CFA/L", "of 200 000 F CFA"]] as const) {
    await french.setViewportSize({ width, height: 800 });
    expect.soft(await cut(french), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(french, "Cost per km", 2), `at ${width} px`).toBe(price);
    expect.soft(await shown(french, "Per month", 2), `at ${width} px`).toBe(budget);
  }

  // a car in Seoul, in Korean: the won's sign has no letters and a budget has no unit, so its first word is all it has to give. It read "of ₩300,00…" at 320 px
  const korean = await rider(browser, "Asia/Seoul", "KRW · South Korean Won", "ko-KR");
  await month(korean, ["66720", "65052", "68388", "66720"], "300000");
  await expect.soft(figures(korean)).toContainText("of ₩300,000");
  for (const [width, budget] of [[320, "₩300,000"], [344, "of ₩300,000"], [390, "of ₩300,000"], [1280, "of ₩300,000"]] as const) {
    await korean.setViewportSize({ width, height: 800 });
    expect.soft(await cut(korean), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(korean, "Cost per km", 2), `at ${width} px`).toBe("at ₩1,668/L");
    expect.soft(await shown(korean, "Per month", 2), `at ${width} px`).toBe(budget);
  }
  // one text as well where its first word is what gives way: a copy had "of" on a line of its own
  await korean.setViewportSize({ width: 320, height: 800 });
  expect.soft((await copied(korean)).split("\n")).toContain("of ₩300,000");
});

test("a month too long for its third of a phone gives up its sign, then stands in smaller type, and the page still holds it whole", async ({ browser }) => {
  test.setTimeout(240_000);
  // a car in Seoul, in Korean: a month of six figures read "₩289,…" at 320, 360 and 390 px. The sign goes, whole
  const korean = await rider(browser, "Asia/Seoul", "KRW · South Korean Won", "ko-KR");
  await month(korean, ["66720", "65052", "68388", "66720"], "300000");
  for (const [width, reads, own] of [[320, "289,914", 18], [360, "289,914", 20], [390, "289,914", 22], [1280, "₩289,914", 28]] as const) {
    await korean.setViewportSize({ width, height: 800 });
    expect.soft(await cut(korean), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(korean, "Per month"), `at ${width} px`).toBe(reads);
    // in the type it was in: the sign made room
    expect.soft(await type(korean, "Per month"), `at ${width} px`).toBe(own);
    // a figure with room for its sign keeps it, and so does the note under the month
    expect.soft(await shown(korean, "Cost per km"), `at ${width} px`).toMatch(/^₩\d+/);
    expect.soft(await shown(korean, "Per month", 2), `at ${width} px`).toContain("₩300,000");
  }
  // what the line shows is drawn; the page's text is the whole figure, once: a screen reader says the sign, and a copy
  // of the tiles has it
  await korean.setViewportSize({ width: 320, height: 800 });
  await expect.soft(figures(korean)).toContainText("Per month₩289,914of ₩300,000");
  const read = await figures(korean).ariaSnapshot();
  expect.soft(read).toContain("₩289,914");
  expect.soft(read.match(/289,914/g)).toHaveLength(1);
  const copy = await copied(korean);
  expect.soft(copy).toContain("₩289,914");
  expect.soft(copy.match(/289,914/g)).toHaveLength(1);

  // a car in Jakarta, in Indonesian, which writes the rupiah as a word: a unit already, so the figure is a bare number
  // of seven figures, and read "2.172.…" at 320, 360 and 390 px. It has nothing to give, and stands in smaller type
  const jakarta = await rider(browser, "Asia/Jakarta", "IDR · Indonesian Rupiah", "id-ID");
  await month(jakarta, ["500000", "487500", "512500", "500000"], "2500000");
  for (const [width, reads, own] of [[320, "2.172.619", 18], [360, "2.172.619", 20], [390, "2.172.619", 22], [1280, "2.172.619 Rp", 28]] as const) {
    await jakarta.setViewportSize({ width, height: 800 });
    expect.soft(await cut(jakarta), `cut at ${width} px`).toEqual([]);
    expect.soft(await shown(jakarta, "Per month"), `at ${width} px`).toBe(reads);
    const small = await type(jakarta, "Per month");
    if (width < 1280) expect.soft(small, `type at ${width} px`).toBeLessThan(own);
    else expect.soft(small, `type at ${width} px`).toBe(own);
    // never under the smallest type a rider reads, and the figures beside it keep their own
    expect.soft(small, `type at ${width} px`).toBeGreaterThanOrEqual(12);
    expect.soft(await type(jakarta, "Mileage"), `at ${width} px`).toBe(own);
  }
  // a phone turned on its side has the room again: the type is the line's own once more
  await jakarta.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => type(jakarta, "Per month")).toBe(28);

  // one bill at the most a fill-up may be takes Seoul's month to ten figures: too long for a 320 px phone in the
  // smallest type. There, and only there, a number still ends in an ellipsis
  await addTyped(korean, { date: "2026-12-01", amount: "1000000000", fuel: "40", odometer: "47200" });
  await korean.setViewportSize({ width: 320, height: 800 });
  const most = (await lines(korean))[2][1];
  expect.soft(most.all).toMatch(/^₩\d,\d{3},\d{3},\d{3}$/);
  expect.soft(most).toMatchObject({ reads: most.all.slice(1), cut: true, type: 12 });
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
