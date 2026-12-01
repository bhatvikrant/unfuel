import { expect, test } from "vitest";
import { parseMoney } from "@convex/lib/money";
// the form's pure half: FillForm.tsx itself draws the form, and its station picker needs a page to load
import { blankForm, formOf, withSum } from "@/components/fill/form";
import type { Fill } from "@/lib/fuel";

const blank = blankForm("v1", "2026-11-01", "", false);
/** The form after a rider has typed these boxes, in this order. */
const typed = (currency: string, boxes: ["amount" | "quantity" | "price", string][]) => boxes.reduce((s, [box, text]) => withSum(s, box, text, currency), blank);

test("an amount worked out from fuel and price is rounded to the nearest unit its currency has", () => {
  // yen has no decimals: 9.43 L at ¥159 is 1499.37, which the box showed and Save refused
  expect(typed("JPY", [["quantity", "9.43"], ["price", "159"]])).toMatchObject({ amount: "1499", derived: "amount" });
  // to the nearest yen, not cut: 9.43 × 160 is 1508.8
  expect(typed("JPY", [["quantity", "9.43"], ["price", "160"]]).amount).toBe("1509");
  // dinars have three: 35.2 L at 0.105 is 3.696, which read "3.7" and was saved 4 fils over
  expect(typed("KWD", [["quantity", "35.2"], ["price", "0.105"]]).amount).toBe("3.696");
  // 35.2 × 0.0855 is 3.0096
  expect(typed("KWD", [["quantity", "35.2"], ["price", "0.0855"]]).amount).toBe("3.01");
  // rupees and dollars have two, as before: 9.43 × 106.05 is 1000.0515
  expect(typed("INR", [["quantity", "9.43"], ["price", "106.05"]]).amount).toBe("1000.05");
  expect(typed("USD", [["quantity", "9.43"], ["price", "106.05"]]).amount).toBe("1000.05");
  // the amount follows whichever of the two is typed next
  expect(typed("JPY", [["quantity", "9.43"], ["price", "159"], ["quantity", "10"]]).amount).toBe("1590");
});

// `readForm` reads the Amount box with parseMoney in the form's currency, and answers "Type the amount paid" when that gives nothing
test("every amount the form works out can be read in its currency, as the number the box shows", () => {
  const sums: [string, string, string, number][] = [
    ["JPY", "9.43", "159", 1499], ["JPY", "9.434", "158.9", 1499], ["KRW", "31.07", "1689", 52477],
    ["KWD", "35.2", "0.105", 3696], ["BHD", "40", "0.2355", 9420],
    ["INR", "9.43", "106.05", 100005], ["EUR", "41.3", "1.859", 7678],
  ];
  for (const [currency, fuel, price, minor] of sums) {
    const form = typed(currency, [["quantity", fuel], ["price", price]]);
    expect(parseMoney(form.amount, currency), `${fuel} × ${price} in ${currency} read "${form.amount}"`).toBe(minor);
  }
});

test("a worked-out price keeps two decimals, and three in a currency that has three", () => {
  expect(typed("JPY", [["amount", "1500"], ["quantity", "9.43"]])).toMatchObject({ price: "159.07", derived: "price" });
  expect(typed("INR", [["amount", "1000"], ["quantity", "9.43"]]).price).toBe("106.04");
  // 3.696 / 35.2 is 0.105, the pump's price: with two decimals the box read "0.1"
  expect(typed("KWD", [["amount", "3.696"], ["quantity", "35.2"]]).price).toBe("0.105");
  // the same on a saved fill-up's own form
  const fill = { vehicleId: "v1", date: "2026-11-02", amountMinor: 3696, quantityMilli: 35200, currency: "KWD", fullTank: false, missedBefore: false } as Fill;
  expect(formOf(fill)).toMatchObject({ amount: "3.696", quantity: "35.2", price: "0.105" });
  expect(formOf({ ...fill, amountMinor: 1500, quantityMilli: 9430, currency: "JPY" })).toMatchObject({ amount: "1500", price: "159.07" });
});

test("fuel worked out from amount and price keeps three decimals in every currency", () => {
  expect(typed("JPY", [["amount", "1500"], ["price", "159"]])).toMatchObject({ quantity: "9.434", derived: "quantity" });
  expect(typed("KWD", [["amount", "3.696"], ["price", "0.105"]]).quantity).toBe("35.2");
  expect(typed("INR", [["amount", "1000"], ["price", "106.05"]]).quantity).toBe("9.43");
});
