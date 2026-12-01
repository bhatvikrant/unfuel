import { expect, test, vi } from "vitest";
import { MOST, restated, restatePlan } from "@convex/lib/restate";
import { restateAsk } from "@/lib/format";

test("the same figure in another currency is the same number of units, not of minor units; null when the currency cannot hold it", () => {
  // rupees and dollars have two decimals, yen none, dinars three
  expect(restated(150_000, "INR", "USD", MOST.fill)).toBe(150_000);
  expect(restated(150_050, "INR", "USD", MOST.fill)).toBe(150_050);
  expect(restated(150_000, "INR", "JPY", MOST.fill)).toBe(1500);
  expect(restated(150_000, "INR", "KWD", MOST.fill)).toBe(1_500_000);
  expect(restated(150_050, "INR", "KWD", MOST.fill)).toBe(1_500_500);
  expect(restated(1500, "JPY", "INR", MOST.fill)).toBe(150_000);
  expect(restated(1500, "JPY", "KWD", MOST.fill)).toBe(1_500_000);
  expect(restated(12_500, "KWD", "USD", MOST.fill)).toBe(1250);
  expect(restated(12_000, "KWD", "JPY", MOST.fill)).toBe(12);
  // yen has no ¥1,500.50, dollars no $12.505, yen no ¥12.5
  expect(restated(150_050, "INR", "JPY", MOST.fill)).toBeNull();
  expect(restated(1, "INR", "JPY", MOST.fill)).toBeNull();
  expect(restated(12_505, "KWD", "USD", MOST.fill)).toBeNull();
  expect(restated(12_500, "KWD", "JPY", MOST.fill)).toBeNull();
  // there and back is the figure it was
  expect(restated(restated(150_050, "INR", "KWD", MOST.fill)!, "KWD", "INR", MOST.fill)).toBe(150_050);
  // the most a fill-up may be is still the most: ₹2,000,000.00 would be 2,000,000,000 fils
  expect(restated(MOST.fill, "INR", "USD", MOST.fill)).toBe(MOST.fill);
  expect(restated(200_000_000, "INR", "KWD", MOST.fill)).toBeNull();
  expect(restated(200_000_000, "INR", "KWD", MOST.upkeep)).toBe(2_000_000_000);
});

test("a plan takes the rows in the old currency: each with its new figure, those the new currency cannot hold apart, a bill's own currency left out", () => {
  const fills = [
    { id: "typed", amountMinor: 100_000, currency: "INR" },
    { id: "paise", amountMinor: 150_050, currency: "INR" },
    // waiting for its figures: only its currency is the account's
    { id: "waiting", currency: "INR" },
    // read by AI from a bill that names no currency: the account's, like one typed
    { id: "read", amountMinor: 90_000, currency: "INR", read: { issues: ["quantity"] } },
    // held in the currency its bill names, and still the bill's once saved
    { id: "bill", amountMinor: 70_000, currency: "INR", read: { issues: ["currency"] } },
    { id: "yen", amountMinor: 2400, currency: "JPY" },
    { id: "dollars", amountMinor: 4000, currency: "USD", read: { issues: ["currency"] } },
  ];
  const upkeep = [{ id: "service", amountMinor: 180_000, currency: "INR" }, { id: "reminder", currency: "INR" }, { id: "tyre", amountMinor: 5000, currency: "JPY" }];
  const budgets = [{ id: "bike", amountMinor: 300_000, currency: "INR" }, { id: "car", amountMinor: 250_075, currency: "INR" }, { id: "van", amountMinor: 30_000, currency: "JPY" }];
  const ids = (p: { change: { row: { id: string }; minor?: number }[]; stay: { id: string }[] }) => ({ change: p.change.map((c) => [c.row.id, c.minor]), stay: p.stay.map((r) => r.id) });

  const yen = restatePlan("INR", "JPY", fills, upkeep, budgets);
  expect(ids(yen.fills)).toEqual({ change: [["typed", 1000], ["waiting", undefined], ["read", 900]], stay: ["paise"] });
  expect(ids(yen.upkeep)).toEqual({ change: [["service", 1800], ["reminder", undefined]], stay: [] });
  expect(ids(yen.budgets)).toEqual({ change: [["bike", 3000]], stay: ["car"] });

  // dinars hold every rupee figure
  const dinars = restatePlan("INR", "KWD", fills, upkeep, budgets);
  expect(ids(dinars.fills)).toEqual({ change: [["typed", 1_000_000], ["paise", 1_500_500], ["waiting", undefined], ["read", 900_000]], stay: [] });
  expect(ids(dinars.budgets)).toEqual({ change: [["bike", 3_000_000], ["car", 2_500_750]], stay: [] });

  // from yen: only what is in yen
  const back = restatePlan("JPY", "INR", fills, upkeep, budgets);
  expect(ids(back.fills)).toEqual({ change: [["yen", 240_000]], stay: [] });
  expect(ids(back.upkeep)).toEqual({ change: [["tyre", 500_000]], stay: [] });
  expect(ids(back.budgets)).toEqual({ change: [["van", 3_000_000]], stay: [] });
  // nothing is in dollars but the bill's own
  expect(restatePlan("USD", "INR", fills, upkeep, budgets)).toEqual({ fills: { change: [], stay: [] }, upkeep: { change: [], stay: [] }, budgets: { change: [], stay: [] } });
});

test("the question says what is in the old currency, what one of them becomes, what stays and what UnMoney keeps; nothing is asked when no amount is in it", () => {
  // currencies other than the rupee are written the browser's way
  vi.stubGlobal("navigator", { language: "en-US" });
  const inr = (amountMinor?: number, more: { unMoneySentAt?: number } = {}) => ({ amountMinor, currency: "INR", ...more });
  const ask = (to: string, fills: ReturnType<typeof inr>[], upkeep: ReturnType<typeof inr>[] = [], budgets: ReturnType<typeof inr>[] = []) => restateAsk("INR", to, restatePlan("INR", to, fills, upkeep, budgets));

  // no amount in rupees: a row waiting for its figures is not asked about
  expect(ask("JPY", [])).toBeNull();
  expect(ask("JPY", [inr()], [inr()])).toBeNull();
  expect(restateAsk("INR", "JPY", restatePlan("INR", "JPY", [{ amountMinor: 2400, currency: "JPY" }], [], []))).toBeNull();

  expect(ask("USD", [inr(100_000), inr(150_050)], [inr(180_000)], [inr(300_000)])).toEqual({
    title: "Change earlier amounts to $ too?",
    lines: ["2 fill-ups, 1 upkeep entry and your budget are in ₹.", "Were they $ all along? Then change them, and ₹1,000 becomes $1,000. If they really are ₹, keep them."],
    action: "Change them to $", alternative: "Keep them in ₹",
  });
  // yen cannot hold ₹1,500.50: it is named, before the rider answers
  expect(ask("JPY", [inr(100_000), inr(150_050)], [inr(180_000)], [inr(300_000)])?.lines).toEqual([
    "2 fill-ups, 1 upkeep entry and your budget are in ₹.",
    "Were they ¥ all along? Then change them, and ₹1,000 becomes ¥1,000. If they really are ₹, keep them.",
    "₹1,500.50 cannot be written in ¥, so it stays in ₹.",
  ]);
  expect(ask("JPY", [inr(100_000), inr(150_050), inr(99_999)], [inr(180_025)])?.lines[2]).toBe("3 of them cannot be written in ¥, so they stay in ₹. ₹1,500.50 is one.");
  // one amount: "it", and the words on the buttons follow. A dinar amount has a no-break space after its code: read here as a plain one
  const dinars = ask("KWD", [inr(150_050)])!;
  expect({ ...dinars, lines: dinars.lines.map((line) => line.replace(/\s/g, " ")) }).toEqual({
    title: "Change earlier amounts to KWD too?",
    lines: ["1 fill-up is in ₹.", "Was it KWD all along? Then change it, and ₹1,500.50 becomes KWD 1,500.500. If it really is ₹, keep it."],
    action: "Change it to KWD", alternative: "Keep it in ₹",
  });
  expect(ask("JPY", [], [], [inr(300_000)])?.lines[0]).toBe("Your budget is in ₹.");
  expect(ask("JPY", [], [inr(180_000), inr(90_000)], [inr(300_000), inr(200_000)])?.lines[0]).toBe("2 upkeep entries and 2 budgets are in ₹.");
  // a fill-up waiting for its figures changes with the rest, and is not counted: it shows no amount
  expect(ask("JPY", [inr(100_000), inr()])?.lines[0]).toBe("1 fill-up is in ₹.");

  // already in UnMoney: said only of those that change here
  const sent = { unMoneySentAt: 1 };
  expect(ask("JPY", [inr(100_000, sent), inr(120_000, sent), inr(110_000), inr(150_050, sent)])?.lines[3]).toBe("2 are already in UnMoney, and stay in ₹ there.");
  expect(ask("JPY", [inr(100_000, sent), inr(110_000)])?.lines[2]).toBe("1 is already in UnMoney, and stays in ₹ there.");
  expect(ask("JPY", [inr(100_000, sent)])?.lines[2]).toBe("It is already in UnMoney, and stays in ₹ there.");

  // nothing the new currency can hold: there is no changing to offer, only that they stay
  expect(ask("JPY", [inr(150_050)])).toEqual({ title: "Earlier amounts stay in ₹", lines: ["1 fill-up is in ₹.", "₹1,500.50 cannot be written in ¥, so it stays in ₹."], action: "Change currency" });
  expect(ask("JPY", [inr(150_050, sent), inr(99_999)], [inr(180_025)])).toEqual({ title: "Earlier amounts stay in ₹", lines: ["2 fill-ups and 1 upkeep entry are in ₹.", "None of them can be written in ¥, so they stay in ₹."], action: "Change currency" });
  vi.unstubAllGlobals();
});
