import { afterEach, expect, test, vi } from "vitest";
import { CURRENCIES } from "@convex/lib/currencies";
import { currencySymbol, money } from "@/lib/format";

/** Amounts are written in the browser's language, which the app reads off `navigator`. */
const browserIn = (language: string) => vi.stubGlobal("navigator", { language });
const bare = (text: string) => text.replace(/\p{Bidi_Control}/gu, "");
afterEach(() => vi.unstubAllGlobals());

test("a label's symbol is the one its amounts are written with: every currency the app offers, in eleven languages", () => {
  for (const language of ["en-US", "en-IN", "en-GB", "en-CA", "de-DE", "es-MX", "pt-BR", "ja-JP", "hi-IN", "ar-SA", "fa-IR"]) {
    browserIn(language);
    for (const { code } of CURRENCIES) expect(bare(money(123456, code)), `${code} in ${language}`).toContain(bare(currencySymbol(code)));
  }
});

test("a rider reads the browser's symbol where it has one, and the code where it has none", () => {
  browserIn("en-US");
  // the last three were "MOP$", "kr" and a riyal sign in the list of symbols the app once kept
  expect(["INR", "USD", "CAD", "MOP", "SEK", "SAR"].map(currencySymbol)).toEqual(["₹", "$", "CA$", "MOP", "SEK", "SAR"]);
  browserIn("en-CA");
  expect(["CAD", "USD"].map(currencySymbol)).toEqual(["$", "US$"]);
  // rupees are written the Indian way whatever the browser's language, so their symbol is too
  browserIn("es-MX");
  expect(["INR", "MXN", "USD"].map(currencySymbol)).toEqual(["₹", "$", "USD"]);
});

test("a label never holds a symbol in a right-to-left script: a language that writes one reads its amounts in English, and the label with them", () => {
  // the riyal's own sign under Arabic is three Arabic letters, which once had to be handed out as a right-to-left isolate
  for (const language of ["ar-SA", "fa-IR", "he-IL"]) {
    browserIn(language);
    expect(currencySymbol("SAR"), language).toBe("SAR");
    for (const { code } of CURRENCIES) expect(currencySymbol(code), `${code} in ${language}`).not.toMatch(/\p{Script=Arabic}|\p{Script=Hebrew}|\p{Script=Thaana}|\p{Bidi_Control}/u);
  }
});

test("the code stands in where the browser's symbol cannot be seen, and for a currency it does not know", () => {
  // Cape Verde writes escudos "1 234$50": the "$" is the decimal mark, and the symbol is a zero-width space
  browserIn("pt-CV");
  expect(currencySymbol("CVE")).toBe("CVE");
  browserIn("en-US");
  expect(currencySymbol("not a code")).toBe("not a code");
  expect(money(1250, "not a code")).toBe("not a code 12.50");
});
