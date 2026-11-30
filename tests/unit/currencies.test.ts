import { expect, test } from "vitest";
import { CURRENCIES, currencySymbol } from "@convex/lib/currencies";

test("a symbol in Arabic script is handed out as a right-to-left isolate, every other symbol as it is", () => {
  for (const c of CURRENCIES) expect(currencySymbol(c.code), c.code).toBe(/\p{Script=Arabic}/u.test(c.symbol) ? `\u2067${c.symbol}\u2069` : c.symbol);
  // the three whose dot stood at the wrong end of a label: a dot first for the Bahraini dinar, last for the other two
  expect(currencySymbol("BHD")).toMatch(/^\u2067\..+\u2069$/);
  for (const code of ["MAD", "SDG"]) expect(currencySymbol(code), code).toMatch(/^\u2067.+\.\u2069$/);
  expect(currencySymbol("INR")).toBe("₹");
  expect(currencySymbol("CHF")).toBe("CHF");
});

test("no symbol in the list carries a direction mark of its own, and an unknown code stands for itself", () => {
  // a mark in the list would be doubled by currencySymbol, or would turn a symbol that is fine
  for (const c of CURRENCIES) expect(c.symbol, c.code).not.toMatch(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/);
  expect(currencySymbol("XXX")).toBe("XXX");
});
