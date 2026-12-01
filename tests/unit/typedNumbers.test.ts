import { expect, test } from "vitest";
import { decimalsError, normalizeDecimal, parseMoney } from "@convex/lib/money";
// the form's pure half: FillForm.tsx itself draws the form, and its station picker needs a page to load
import { blankForm, num, withSum } from "@/components/fill/form";

/**
 * What a typed comma means. A phone whose decimal key is a comma types "12,50" for 12.50, and one or two digits after a
 * lone comma were always read so. With three after it the comma was a thousands separator in every currency, so an amount
 * in dinars, which is written with three decimals, was saved a thousand times too large.
 */

const blank = blankForm("v1", "2026-11-01", "", false);
/** The form after a rider has typed these boxes, in this order. */
const typed = (currency: string, boxes: ["amount" | "quantity" | "price", string][]) => boxes.reduce((s, [box, text]) => withSum(s, box, text, currency), blank);

test("in a currency with three decimals a lone comma is the decimal mark, however many digits follow it", () => {
  // Tunisia writes 101 dinars "101,000": it was saved as 101,000 dinars
  expect(parseMoney("101,000", "TND")).toBe(101_000);
  expect(parseMoney("101,000", "TND")).toBe(parseMoney("101.000", "TND"));
  expect(parseMoney("3,696", "KWD")).toBe(3_696);
  expect(parseMoney("0,105", "BHD")).toBe(105);
  expect(parseMoney("12,5", "OMR")).toBe(12_500);
  expect(parseMoney("45,50", "JOD")).toBe(45_500);
  expect(parseMoney("7,", "LYD")).toBe(7_000);
  // so a thousands comma typed the English way is one too: "1,250" is 1.250 dinars, not 1,250. Nothing tells it from
  // "101,000", and the owner chose this reading over the phone's own number format (1 Dec 2026)
  expect(parseMoney("1,250", "KWD")).toBe(1_250);
  // thousands set off by a space, as the app itself writes them on a phone in French: a plain one, and the narrow one it prints
  expect(parseMoney("1 250,500", "TND")).toBe(1_250_500);
  expect(parseMoney(`1${String.fromCharCode(0x202f)}250,500`, "TND")).toBe(1_250_500);
  // beside a point, or when there are two of them, a comma is still a thousands separator
  expect(parseMoney("1,250.500", "TND")).toBe(1_250_500);
  expect(parseMoney("1,250,000", "TND")).toBe(1_250_000_000);
});

test("the Iraqi dinar's comma stays a thousands separator: its bills are in thousands, and its three decimals are not in use", () => {
  expect(parseMoney("25,000", "IQD")).toBe(25_000_000);
  // one or two digits after it are decimals, as in every currency
  expect(parseMoney("25,50", "IQD")).toBe(25_500);
});

test("in the other currencies a comma before three digits is a thousands separator, as it was", () => {
  expect(parseMoney("1,250", "INR")).toBe(125_000);
  expect(parseMoney("1,01,000", "INR")).toBe(10_100_000);
  expect(parseMoney("12,50", "INR")).toBe(1_250);
  expect(parseMoney("1,250", "EUR")).toBe(125_000);
  expect(parseMoney("1,500", "JPY")).toBe(1_500);
});

test("a comma with nothing but a zero before it sets off no thousands: it is the decimal mark in every currency", () => {
  // a price under one euro, as a pump shows it: it was taken for 859
  expect(num("0,859")).toBe(0.859);
  expect(typed("EUR", [["quantity", "40"], ["price", "0,859"]]).amount).toBe("34.36");
  expect(normalizeDecimal(",5")).toBe(".5");
  // as an amount it has a decimal more than a euro: refused, where it was saved as 859 euros
  expect(parseMoney("0,859", "EUR")).toBeNull();
  expect(decimalsError("0,859", "EUR")).toBe("An amount in EUR has two decimals at most");
});

test("a comma after thousands set off by points is the decimal mark, in every currency", () => {
  expect(parseMoney("1.250,50", "EUR")).toBe(125_050);
  expect(parseMoney("1.250,500", "TND")).toBe(1_250_500);
  expect(parseMoney("1.250.000,5", "TND")).toBe(1_250_000_500);
  expect(normalizeDecimal("12.410,5")).toBe("12410.5");
  // points that set off no thousands: left as typed, and refused
  expect(parseMoney("1.5,000", "TND")).toBeNull();
});

test("an amount with more decimals than its currency has is refused, and there is a sentence that says so", () => {
  expect(parseMoney("1500.5", "JPY")).toBeNull();
  expect(decimalsError("1500.5", "JPY")).toBe("An amount in JPY has no decimals");
  expect(decimalsError("1500,5", "JPY")).toBe("An amount in JPY has no decimals");
  expect(parseMoney("1.200", "INR")).toBeNull();
  expect(decimalsError("1.200", "INR")).toBe("An amount in INR has two decimals at most");
  expect(parseMoney("1,2345", "KWD")).toBeNull();
  expect(decimalsError("1,2345", "KWD")).toBe("An amount in KWD has three decimals at most");
  // nothing to say about an amount that can be read, or about one that is not a number
  for (const [text, currency] of [["1500", "JPY"], ["1500.", "JPY"], ["12.50", "INR"], ["101,000", "TND"], ["", "INR"], ["abc", "INR"], ["1.2.3", "INR"]]) {
    expect(decimalsError(text, currency), `"${text}" in ${currency}`).toBeNull();
  }
});

test("the fill form reads a comma as the saved amount will be read: an amount or a price by its currency, fuel as a decimal mark always", () => {
  // 40 L at 2,525 dinars is 101 dinars: the price was taken for 2525 and the amount worked out as 101000
  expect(typed("TND", [["quantity", "40"], ["price", "2,525"]])).toMatchObject({ amount: "101", derived: "amount" });
  // and a price worked out from "101,000" read 2525
  expect(typed("TND", [["amount", "101,000"], ["quantity", "40"]])).toMatchObject({ price: "2.525", derived: "price" });
  expect(typed("KWD", [["amount", "3,696"], ["quantity", "35,2"]]).price).toBe("0.105");
  // no fill-up is a thousand litres: 39,604 L was taken for 39604, the price read "0.003" and Save answered "That fuel quantity does not look right"
  expect(typed("TND", [["amount", "100"], ["quantity", "39,604"]]).price).toBe("2.525");
  expect(typed("INR", [["amount", "1000"], ["quantity", "9,434"]]).price).toBe("106");
  expect(num("39,604", true)).toBe(39.604);
  // rupees and Iraqi dinars: the comma of an amount or a price is a thousands separator before three digits
  expect(typed("INR", [["amount", "1,250"], ["quantity", "11.8"]]).price).toBe("105.93");
  expect(typed("IQD", [["quantity", "40"], ["price", "1,250"]]).amount).toBe("50000");
  // an odometer reading is in thousands in every currency
  expect(num("12,410")).toBe(12410);
});
