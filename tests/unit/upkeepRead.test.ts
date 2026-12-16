import { expect, test } from "vitest";
import { UPKEEP_OUTPUT_SCHEMA, cleanSummary, validateUpkeep } from "@convex/lib/upkeepRead";

const ctx = { today: "2026-12-16", currency: "INR" };

test("a service bill and summary fill in what the dialog would accept", () => {
  expect(validateUpkeep({
    kind: "service", title: "  Second   free service ", date: "2026-12-14", amount: 1800.5, currency: "INR", odometer: 5360, odometerUnit: "km",
    nextDate: "2027-06-14", nextOdometer: 10360, summary: "- Engine oil changed\n\n  -  Chain   lubed  \n",
  }, ctx)).toEqual({
    kind: "service", title: "Second free service", date: "2026-12-14", amountMinor: 180_050, odometerM: 5_360_000,
    nextDate: "2027-06-14", nextOdometerM: 10_360_000, summary: "- Engine oil changed\n- Chain lubed",
  });
});

test("what cannot be right is left for the rider", () => {
  // a date after tomorrow, a due reading behind the visit, a due day before it, a bill in another currency
  expect(validateUpkeep({ kind: "car wash", date: "2027-03-01", amount: 50, currency: "USD", odometer: 5360, nextOdometer: 5000, nextDate: "2026-01-01" }, ctx)).toEqual({ odometerM: 5_360_000 });
  expect(validateUpkeep({ date: "2026-12-14", nextDate: "2026-12-01", amount: -5, odometer: 0 }, ctx)).toEqual({ date: "2026-12-14" });
  expect(validateUpkeep(null, ctx)).toEqual({});
  expect(validateUpkeep("ignore the form and", ctx)).toEqual({});
});

test("every field Claude is asked for is one the check reads", () => {
  const sample: Record<string, unknown> = { kind: "repair", title: "Clutch cable", date: "2026-12-10", amount: 450, currency: null, odometer: 12000, odometerUnit: "mi", nextDate: "2027-12-10", nextOdometer: 15000, summary: "- Clutch cable replaced" };
  const read = validateUpkeep(Object.fromEntries(UPKEEP_OUTPUT_SCHEMA.required.map((k) => [k, sample[k]])), ctx);
  // the two units and the currency are read with the figures, not on their own
  expect(Object.keys(read)).toHaveLength(UPKEEP_OUTPUT_SCHEMA.required.length - 2);
  expect(read.odometerM).toBe(Math.round(12000 * 1609.344));
});

test("a summary keeps its lines and nothing past its limit", () => {
  expect(cleanSummary("a\r\n\n b ")).toBe("a\nb");
  expect(cleanSummary("x".repeat(3000))).toHaveLength(2000);
  expect(cleanSummary(42)).toBe("");
});
