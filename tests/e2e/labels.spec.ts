import { expect, test } from "@playwright/test";
import { addTyped, signUp } from "./helpers";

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
  // a currency written with four letters: "Cost (MOP$)" does not fit beside "optional" in half a row at 320 px
  await page.goto("/more");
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
    expect(all.filter((l) => l.under !== null && l.text.includes("MOP$")).map((l) => l.text), `left out at ${width}px`).toEqual(width === 320 ? ["Cost (MOP$)", "Price per L (MOP$)"] : []);
    expect(all.map((l) => l.text)).toEqual(expect.arrayContaining(["Cost (MOP$)", "Amount (MOP$)", "Price per L (MOP$)"]));
  }
});
