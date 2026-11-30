import { expect, test, vi } from "vitest";
import { moneyTotals } from "@/lib/format";

test("a total is one figure per currency, in the order the currencies first appear; a row with no amount counts for nothing", () => {
  // currencies other than the rupee are written the browser's way
  vi.stubGlobal("navigator", { language: "en-US" });
  const rows = [{ amountMinor: 180_000, currency: "INR" }, { amountMinor: 5000, currency: "JPY" }, { amountMinor: 20_050, currency: "INR" }, { currency: "KWD" }];
  expect(moneyTotals(rows)).toBe("₹2,000.50 · ¥5,000");
  expect(moneyTotals([{ currency: "INR" }])).toBe("");
  vi.unstubAllGlobals();
});
