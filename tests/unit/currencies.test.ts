import { expect, test } from "vitest";
import { CURRENCIES } from "@convex/lib/currencies";
import { currencyDecimals, formatMoney } from "@convex/lib/money";
import { guessCurrency } from "@/lib/firstCurrency";

/**
 * ISO 4217's own word, so the app's list is held to a second source. Every code of its list one that is money
 * (not a fund, a metal or a testing code), by the decimals ISO gives it, as SIX published the list on 2026-09-17.
 * When ISO changes: put its new list here (six-group.com, "ISO 4217"), and the tests below say what the app's list owes.
 */
const ISO: Record<number, string> = {
  0: "BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF",
  2: "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD UYU UZS VED VES WST XCD XCG YER ZAR ZMW ZWG",
  3: "BHD IQD JOD KWD LYD OMR TND",
};
const inUse = new Map(Object.entries(ISO).flatMap(([decimals, codes]) => codes.split(" ").map((code) => [code, Number(decimals)] as const)));
/** What ISO has moved to its list three and the app still offers: the year it went (amendments 180, 176, 177). Each had two decimals. */
const WITHDRAWN: Record<string, number> = { BGN: 2026, ANG: 2025, ZWL: 2024 };

test("every currency the app offers has the decimals ISO gives it, and an amount in it prints with them", () => {
  expect(new Set(CURRENCIES.map((c) => c.code)).size).toBe(CURRENCIES.length);
  for (const { code } of CURRENCIES) {
    const decimals = inUse.get(code) ?? (code in WITHDRAWN ? 2 : undefined);
    expect(decimals, `${code} is in neither of ISO's lists`).toBeDefined();
    expect(currencyDecimals(code), code).toBe(decimals);
    // Intl takes any three letters, so this only holds that the code is well formed: a browser that does not know one prints the code
    expect(() => new Intl.NumberFormat("en-US", { style: "currency", currency: code }), code).not.toThrow();
    // with ISO's decimals whatever the engine's own are: CLDR gives the Iraqi dinar none where ISO gives three
    expect(formatMoney(123456, code), code).toContain((123456 / 10 ** decimals!).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  }
});

test("a currency ISO has withdrawn stays, last in the list and marked with its year, and is nobody's first guess", () => {
  const gone = CURRENCIES.filter((c) => !inUse.has(c.code));
  expect(Object.fromEntries(gone.map((c) => [c.code, c.until]))).toEqual(WITHDRAWN);
  expect(CURRENCIES.slice(-gone.length)).toEqual(gone);
  // and nothing in use is marked as ended
  expect(CURRENCIES.filter((c) => c.until !== undefined)).toEqual(gone);
  // an amount stored in one keeps printing
  expect(formatMoney(123450, "BGN")).toMatch(/^BGN\s1,234\.50$/);
  // its country pays in another now, so no device is started on it
  const guesses = new Set(Intl.supportedValuesOf("timeZone").map((zone) => guessCurrency(zone)));
  for (const { code } of gone) expect(guesses.has(code), code).toBe(false);
});

test("the list leaves out six currencies ISO has in use, and no other", () => {
  // The owner's choice of 1 December 2026, with the table in that pull request: none of these is added. Their countries'
  // devices get no first guess (firstCurrency.test.ts), El Salvador's aside, which pays in US dollars. VED is Venezuela's
  // second code: ISO's amendment 170 says VES, which the app offers, "remains the valid code".
  const offered = new Set(CURRENCIES.map((c) => c.code));
  expect([...inUse.keys()].filter((code) => !offered.has(code)).sort()).toEqual(["KPW", "SSP", "SVC", "VED", "XCG", "ZWG"]);
});
