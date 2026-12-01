import { expect, test } from "vitest";
import { latinDigits, normalizeDecimal, parseMoney } from "@convex/lib/money";
import { blankForm, num, withSum } from "@/components/fill/form";

/** Where each script's zero is: its other nine digits follow it. */
const ARABIC = 0x660, PERSIAN = 0x6f0, DEVANAGARI = 0x966, BANGLA = 0x9e6, FULL_WIDTH = 0xff10;
/** The decimal mark and the thousands mark Arabic and Persian keyboards type. */
const DECIMAL = String.fromCodePoint(0x66b), THOUSANDS = String.fromCodePoint(0x66c);
/** A number as a keyboard of that script types it: the same text, each Latin digit swapped for the script's. */
const typed = (zero: number, text: string) => text.replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d)));

test("a digit typed in another script is the digit it is, the Arabic decimal mark is a point, and the Arabic thousands mark is dropped", () => {
  expect(latinDigits(typed(ARABIC, "0123456789"))).toBe("0123456789");
  expect(latinDigits(typed(PERSIAN, "0123456789"))).toBe("0123456789");
  expect(latinDigits(typed(DEVANAGARI, "0123456789"))).toBe("0123456789");
  expect(latinDigits(typed(BANGLA, "0123456789"))).toBe("0123456789");
  // full-width digits, as a Japanese keyboard types them
  expect(latinDigits(typed(FULL_WIDTH, "2400"))).toBe("2400");
  expect(latinDigits(`${typed(ARABIC, "1")}${THOUSANDS}${typed(ARABIC, "234")}${DECIMAL}${typed(ARABIC, "500")}`)).toBe("1234.500");
  // Latin digits, and everything that is not a digit, are left as typed
  expect(latinDigits("₹1,250.5 km -3")).toBe("₹1,250.5 km -3");
  expect(latinDigits("")).toBe("");
});

test("every script's digits are read: Unicode keeps each ten in a row, zero first, which is what the reading goes by", () => {
  const digit = /\p{Nd}/u;
  let runs = 0;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (!digit.test(String.fromCodePoint(cp))) continue;
    let end = cp;
    while (digit.test(String.fromCodePoint(end + 1))) end++;
    const run = Array.from({ length: end - cp + 1 }, (_, i) => String.fromCodePoint(cp + i)).join("");
    // one script's ten, or several tens of one kind side by side (the five sets of mathematical digits)
    expect((end - cp + 1) % 10, `the digits from U+${cp.toString(16)}`).toBe(0);
    expect(latinDigits(run), `the digits from U+${cp.toString(16)}`).toBe("0123456789".repeat((end - cp + 1) / 10));
    runs++;
    cp = end;
  }
  expect(runs).toBeGreaterThan(50);
});

test("the boxes read a number typed in another script's digits as the number it is", () => {
  // 1.200 dinars, as an Arabic keyboard types it, and with a point
  expect(parseMoney(`${typed(ARABIC, "1")}${DECIMAL}${typed(ARABIC, "200")}`, "KWD")).toBe(1200);
  expect(parseMoney(typed(ARABIC, "1.200"), "KWD")).toBe(1200);
  expect(parseMoney(`${typed(PERSIAN, "1")}${THOUSANDS}${typed(PERSIAN, "234")}${DECIMAL}${typed(PERSIAN, "50")}`, "INR")).toBe(123_450);
  expect(parseMoney(typed(BANGLA, "1200.50"), "INR")).toBe(120_050);
  expect(parseMoney(typed(DEVANAGARI, "6000"), "INR")).toBe(600_000);
  // the Arabic thousands mark sets off thousands and is never a decimal mark, as a comma in its place can be:
  // 1,250 dinars is 1250 dinars (#54 reads a lone comma under dinars as the decimal mark), and "12" "50" is 1250, not 12.50
  expect(parseMoney(`${typed(ARABIC, "1")}${THOUSANDS}${typed(ARABIC, "250")}`, "KWD")).toBe(1_250_000);
  expect(parseMoney(`${typed(ARABIC, "12")}${THOUSANDS}${typed(ARABIC, "50")}`, "INR")).toBe(125_000);
  // fuel and the odometer
  expect(num(`${typed(ARABIC, "14")}${DECIMAL}${typed(ARABIC, "1")}`)).toBe(14.1);
  expect(num(typed(DEVANAGARI, "12410"))).toBe(12_410);
  // the rules for a comma are the ones Latin digits have
  expect(normalizeDecimal(typed(ARABIC, "12,5"))).toBe("12.5");
  expect(normalizeDecimal(typed(ARABIC, "1,250"))).toBe("1,250");
  // and what was refused is refused still
  expect(parseMoney(typed(ARABIC, "1.2345"), "KWD")).toBeNull();
  expect(parseMoney(typed(ARABIC, "12") + "x", "INR")).toBeNull();
});

test("the form works out the price from an amount and a quantity typed in another script's digits", () => {
  const blank = blankForm("v1", "2026-11-30", "", false);
  const amount = `${typed(ARABIC, "1")}${DECIMAL}${typed(ARABIC, "200")}`, fuel = `${typed(ARABIC, "14")}${DECIMAL}${typed(ARABIC, "1")}`;
  const form = withSum(withSum(blank, "amount", amount, "KWD"), "quantity", fuel, "KWD");
  // the boxes keep what was typed; what the form works out is in Latin digits
  expect(form).toMatchObject({ amount, quantity: fuel, price: "0.085", derived: "price" });
});
