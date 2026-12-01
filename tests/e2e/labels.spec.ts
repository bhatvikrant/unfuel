import { expect, test } from "@playwright/test";
import { addTyped, keptCurrency, signIn, signUp } from "./helpers";

/** Runs in the page: each label under `root`, how far its first line runs past its box, how far under the box a second line starts, and the least room the box leaves over and under its line. */
const labels = (root: Element) => [...root.querySelectorAll("[data-slot=label]")].map((label) => {
  const range = document.createRange();
  range.selectNodeContents(label);
  const rects = [...range.getClientRects()].filter((r) => r.width > 0);
  const top = Math.min(...rects.map((r) => r.top)), box = label.getBoundingClientRect();
  const first = rects.filter((r) => r.top - top < 1), second = rects.filter((r) => r.top - top >= 1);
  return { text: label.textContent!.replace(/\u00A0/g, " "), over: Math.max(...first.map((r) => r.right)) - box.right, under: second.length ? Math.min(...second.map((r) => r.top)) - box.bottom : null, room: Math.min(top - box.top, box.bottom - Math.max(...first.map((r) => r.bottom))) };
});

test("on a small phone a label is never cut: a unit with no room beside the hint is left out, and is there where it fits", async ({ page }) => {
  await signUp(page);
  // a currency the browser writes with its code: "Cost (MOP)" does not fit beside "optional" in half a row at 320 px
  await page.goto("/more/preferences");
  await page.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "MOP · Macanese Pataca" }).click();
  await expect(page.getByRole("combobox", { name: "Currency" })).toContainText("MOP");
  await addTyped(page, { date: "2026-01-01", amount: "1000", fuel: "9.43" }); // so the price label has "last time MOP 106.04/L" beside it

  for (const width of [320, 414]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/upkeep");
    await page.getByRole("button", { name: "Add entry" }).first().click();
    const all = await page.getByRole("dialog").evaluate(labels);
    await page.goto("/add");
    await page.getByRole("button", { name: "Type it instead" }).click();
    all.push(...(await page.locator("form").evaluate(labels)));
    for (const l of all) {
      expect(l.over, `"${l.text}" is cut at ${width}px`).toBeLessThanOrEqual(0.05);
      // the unit on a second line starts under the label's box, so none of it shows
      if (l.under !== null) expect(l.under, `the second line of "${l.text}" at ${width}px`).toBeGreaterThanOrEqual(0);
      // the box holds its line's whole height: one no taller than the line cut the bottom off "﷼", p and g
      expect(l.room, `the box of "${l.text}" cuts into its line at ${width}px`).toBeGreaterThanOrEqual(0);
    }
    expect(all.filter((l) => l.under !== null && l.text.includes("(MOP)")).map((l) => l.text), `left out at ${width}px`).toEqual(width === 320 ? ["Cost (MOP)"] : []);
    expect(all.map((l) => l.text)).toEqual(expect.arrayContaining(["Cost (MOP)", "Amount (MOP)", "Price per L (MOP)"]));
  }
});

/**
 * Runs in the page, on a currency box or a row of its list that holds a withdrawn currency: how far the year's piece
 * ("(until 2025)") runs past its own box or the text's, how much of the name before it gave way to the ellipsis, and
 * how far the code, the name's first three letters, runs into the place that ellipsis takes.
 */
const withdrawn = (el: Element) => {
  const year = [...el.querySelectorAll("span")].find((s) => /^\s\(until \d{4}\)$/.test(s.textContent ?? ""))!;
  const name = year.previousElementSibling!, frame = year.parentElement!.parentElement!.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(year);
  const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
  const nameCut = name.scrollWidth - name.clientWidth, code = document.createRange();
  code.setStart(name.firstChild!, 0);
  code.setEnd(name.firstChild!, 3);
  const codeOver = code.getBoundingClientRect().right - (name.getBoundingClientRect().right - (nameCut > 0 ? parseFloat(getComputedStyle(name).fontSize) : 0));
  return { text: el.textContent, yearOver: Math.max(right - year.getBoundingClientRect().right, right - frame.right), nameCut, codeOver };
};

test("a withdrawn currency is last in the list and says until when: on a small phone its name gives way, its code and its year never do, and an amount in it prints", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await signIn(page);
  await expect(page.getByRole("heading", { name: "What do you want to track?" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Continue" }).click();
  const box = page.getByRole("combobox", { name: "Currency" });
  const rows = async () => Promise.all((await page.getByRole("option").all()).map((row) => row.evaluate(withdrawn)));
  const whole = async (where: string, found: { text: string | null; yearOver: number; nameCut: number; codeOver: number }[], cut: boolean) => {
    for (const f of found) {
      expect(f.yearOver, `the year of "${f.text}" is cut in ${where}`).toBeLessThanOrEqual(0.05);
      expect(f.codeOver, `the code of "${f.text}" is cut in ${where}`).toBeLessThanOrEqual(0.05);
      // the name is the part that gives way, so the check above is not passing on a box with room to spare
      if (cut) expect(f.nameCut, `the name of "${f.text}" has room in ${where}`).toBeGreaterThan(0);
    }
  };

  // the first vehicle's last step: the list ends with the three, in the order they went
  await box.click();
  expect((await page.getByRole("option").allTextContents()).slice(-4)).toEqual(["MRU · Mauritanian Ouguiya", "BGN · Bulgarian Lev (until 2026)", "ANG · Netherlands Antillean Guilder (until 2025)", "ZWL · Zimbabwean Dollar (until 2024)"]);
  await page.getByPlaceholder("Search…").fill("until");
  await expect(page.getByRole("option")).toHaveCount(3);
  await whole("the step's list", await rows(), false);
  await page.getByRole("option", { name: "ANG · Netherlands Antillean Guilder (until 2025)" }).click();
  await expect(box).toHaveText("ANG · Netherlands Antillean Guilder (until 2025)");
  await whole("the step's box", [await box.evaluate(withdrawn)], true);
  await page.getByRole("button", { name: "Add vehicle" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "My bike" })).toBeVisible();

  // More: the box is narrower there, beside its label
  await page.goto("/more/preferences");
  await expect(box).toHaveText("ANG · Netherlands Antillean Guilder (until 2025)");
  await whole("More's box", [await box.evaluate(withdrawn)], true);
  // its list is as wide as its rows need, whatever the box holds: under the shortest name there is, a withdrawn row
  // shows its code and its year, and the longest name in use is whole (the list was the width of its box: 144 px here)
  await box.click();
  await page.getByPlaceholder("Search…").fill("EUR");
  await page.getByRole("option", { name: "EUR · Euro", exact: true }).click();
  await expect(box).toHaveText("EUR · Euro");
  await box.click();
  await page.getByPlaceholder("Search…").fill("until");
  await expect(page.getByRole("option")).toHaveCount(3);
  await whole("More's list", await rows(), false);
  await page.getByPlaceholder("Search…").fill("Central African");
  expect(await page.getByRole("option", { name: "XAF · Central African CFA Franc" }).evaluate((row) => { const text = row.querySelector("span")!; return text.scrollWidth - text.clientWidth; }), "the longest name in use is cut in More's list").toBeLessThanOrEqual(0);
  await page.getByPlaceholder("Search…").fill("until");
  await page.getByRole("option", { name: "ZWL · Zimbabwean Dollar (until 2024)" }).click();
  await expect(box).toHaveText("ZWL · Zimbabwean Dollar (until 2024)");
  await expect.poll(() => keptCurrency(page)).toBe("ZWL");

  // an amount in a currency that has ended is typed, kept and printed like any other
  await addTyped(page, { date: "2024-03-01", amount: "1234.50", fuel: "9.43" });
  await page.goto("/history");
  await expect(page.getByText("ZWL 1,234.50").first()).toBeVisible();
});
