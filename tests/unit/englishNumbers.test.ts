import { afterEach, expect, test, vi } from "vitest";
import { CURRENCIES } from "@convex/lib/currencies";
import { formatMoney } from "@convex/lib/money";
import { currencySymbol, leftOutText, money, moneyShort, moneyTotals, perKm, pricePerUnit } from "@/lib/format";

/** Amounts are written in the browser's language, which the app reads off `navigator`. */
const browserIn = (language: string) => vi.stubGlobal("navigator", { language });
/** A gap is a gap: English puts a no-break space after a code. */
const spaced = (text: string) => text.replace(/\p{Z}/gu, " ");
/** What an English screen should not hold: a digit of another script, a letter written right to left, a direction mark. */
const NOT_ENGLISH = /[^\P{Nd}0-9]|\p{Script=Arabic}|\p{Script=Hebrew}|\p{Script=Thaana}|\p{Bidi_Control}/u;
afterEach(() => vi.unstubAllGlobals());

/** Languages whose numbers are in digits of their own: Arabic in Kuwait, Egypt and Saudi Arabia, Persian, Bangla, Marathi, Urdu in India. */
const OWN_DIGITS = ["ar-KW", "ar-EG", "ar-SA", "fa-IR", "bn-BD", "mr-IN", "ur-IN"];
/** Languages written right to left in Latin digits: Arabic in the Emirates and in Morocco, Hebrew, Urdu in Pakistan. */
const RIGHT_TO_LEFT = ["ar-AE", "ar-MA", "he-IL", "ur-PK"];

test("a rider whose language has digits of its own, or is written right to left, reads amounts as English writes them", () => {
  for (const language of [...OWN_DIGITS, ...RIGHT_TO_LEFT]) {
    browserIn(language);
    // 1.200 dinars for 14.1 L: the bill of a rider in Kuwait
    expect(spaced(money(1200, "KWD")), language).toBe("KWD 1.200");
    expect(spaced(moneyShort(20_000, "KWD")), language).toBe("KWD 20");
    expect(spaced(pricePerUnit(1200, 14_100, "KWD")), language).toBe("KWD 0.085/L");
    expect(spaced(perKm({ distanceM: 410_000, fuelMilli: 14_100, costMinor: 1200, exact: true }, "KWD")), language).toBe("KWD 0.0029/km");
    // the label over the box, and the sentence that names a currency
    expect(currencySymbol("KWD"), language).toBe("KWD");
    expect(leftOutText("INR", [{ currency: "KWD" }]), language).toBe("1 fill-up in KWD is not in the cost figures.");
    // rupees were English already
    expect(money(120_050, "INR"), language).toBe("₹1,200.50");
    // amount, then distance: with a sign written right to left the two changed places on the screen
    expect(spaced(`${moneyTotals([{ amountMinor: 1200, currency: "KWD" }])} · 360 km`), language).toBe("KWD 1.200 · 360 km");
  }
});

test("for those riders no amount, in any currency the app offers, holds another script's digit, a right-to-left letter or a direction mark", () => {
  for (const language of [...OWN_DIGITS, ...RIGHT_TO_LEFT]) {
    browserIn(language);
    for (const { code } of CURRENCIES) {
      for (const text of [money(123_456, code), moneyShort(1_200_000, code), currencySymbol(code), leftOutText("INR", [{ currency: code }])]) expect(text, `${code} in ${language}`).not.toMatch(NOT_ENGLISH);
    }
  }
});

test("their own currency is written as English writes it", () => {
  const own: [string, string, string][] = [["ar-EG", "EGP", "EGP 1,234.50"], ["ar-SA", "SAR", "SAR 1,234.50"], ["ar-AE", "AED", "AED 1,234.50"], ["fa-IR", "IRR", "IRR 1,234.50"], ["he-IL", "ILS", "₪1,234.50"]];
  for (const [language, code, text] of own) {
    browserIn(language);
    expect(spaced(money(123_450, code)), language).toBe(text);
  }
});

test("every other rider's amounts are as their language writes them", () => {
  // Latin digits, written left to right: English, and languages that are neither. Hindi and Thai have digits of their own that their numbers do not use.
  for (const language of ["en-US", "en-IN", "en-GB", "en-CA", "en-AU", "de-DE", "fr-FR", "es-MX", "pt-BR", "ja-JP", "zh-CN", "ko-KR", "ru-RU", "el-GR", "hi-IN", "th-TH"]) {
    browserIn(language);
    for (const { code } of CURRENCIES) expect(money(123_456, code), `${code} in ${language}`).toBe(formatMoney(123_456, code, { locale: code === "INR" ? "en-IN" : language }));
  }
  browserIn("de-DE");
  expect(spaced(money(123_450, "EUR"))).toBe("1.234,50 €");
  browserIn("ja-JP");
  expect(money(2400, "JPY")).toBe("￥2,400");
});
