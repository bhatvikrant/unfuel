import { expect, test } from "vitest";
import { CURRENCY_CODES } from "@convex/lib/currencies";
import { currencyOpen, guessCurrency } from "@/lib/firstCurrency";

test("the guess goes by the time zone's country, whatever language the device is in", () => {
  expect(guessCurrency("Asia/Tokyo", ["ja-JP"])).toBe("JPY");
  expect(guessCurrency("Asia/Kuwait", ["ar-KW"])).toBe("KWD");
  expect(guessCurrency("America/New_York", ["en-US"])).toBe("USD");
  // English (US) and English (UK) are on phones everywhere: the language is not where the rider pays
  expect(guessCurrency("Asia/Kuwait", ["en-US"])).toBe("KWD");
  expect(guessCurrency("Asia/Tokyo", ["en-US", "ja"])).toBe("JPY");
  expect(guessCurrency("Europe/Zurich", ["en-US"])).toBe("CHF");
  expect(guessCurrency("America/Toronto", ["en-US"])).toBe("CAD");
  expect(guessCurrency("Asia/Kolkata", ["en-GB", "en-IN"])).toBe("INR");
  // countries that share a currency, and one that changed (Bulgaria took the euro in 2026)
  expect(guessCurrency("Europe/Berlin", ["de-DE"])).toBe("EUR");
  expect(guessCurrency("Europe/Sofia", ["bg-BG"])).toBe("EUR");
  expect(guessCurrency("Africa/Dakar", ["fr-SN"])).toBe("XOF");
  // Lesotho has two: CLDR names the rand first, so that is the guess, and the loti (LSL) is the rider's to pick
  expect(guessCurrency("Africa/Maseru", ["en-LS"])).toBe("ZAR");
});

test("a zone is known by both of its spellings: Chrome gives the older one, Safari the tz database's", () => {
  for (const [older, newer, currency] of [["Asia/Calcutta", "Asia/Kolkata", "INR"], ["Europe/Kiev", "Europe/Kyiv", "UAH"], ["Asia/Saigon", "Asia/Ho_Chi_Minh", "VND"], ["Asia/Katmandu", "Asia/Kathmandu", "NPR"], ["America/Buenos_Aires", "America/Argentina/Buenos_Aires", "ARS"]]) {
    expect(guessCurrency(older), older).toBe(currency);
    expect(guessCurrency(newer), newer).toBe(currency);
  }
});

test("a clock that names no country leaves it to the first language that names one", () => {
  expect(guessCurrency("UTC", ["en-US"])).toBe("USD");
  expect(guessCurrency("Etc/GMT+5", ["zh-Hant-TW"])).toBe("TWD");
  expect(guessCurrency(undefined, ["en", "de-CH", "en-US"])).toBe("CHF");
  // "es-419" is Latin America as a whole: no country, so the next one counts
  expect(guessCurrency("UTC", ["es-419", "fr-CA"])).toBe("CAD");
  expect(guessCurrency("UTC", ["not a tag", "en-AU"])).toBe("AUD");
});

test("there is no guess when nothing names a country, or the country pays in a currency the app does not offer", () => {
  expect(guessCurrency("UTC", ["en", "ar", "ja"])).toBeNull();
  expect(guessCurrency(undefined, [])).toBeNull();
  expect(guessCurrency("Not/AZone")).toBeNull();
  // the device says where it is, and the app has no such currency: the language is not asked instead
  for (const zone of ["America/Caracas", "Africa/Harare", "Africa/Juba", "Asia/Pyongyang", "America/Curacao", "America/Lower_Princes"]) expect(guessCurrency(zone, ["en-US"]), zone).toBeNull();
  expect(guessCurrency("Antarctica/Troll", ["nb-NO"])).toBeNull();
});

test("every guess is a currency the app offers, and agrees with the engine's own list of each country's zones", () => {
  const zones = Intl.supportedValuesOf("timeZone");
  expect(zones.length).toBeGreaterThan(300);
  const guessed = zones.map((zone) => guessCurrency(zone)).filter((c) => c !== null);
  // a zone the tables do not know would give nothing: nearly all of them are known
  expect(guessed.length).toBeGreaterThan(zones.length * 0.9);
  for (const currency of guessed) expect(CURRENCY_CODES.has(currency), currency).toBe(true);
  // a second source for zone → country: every zone the engine lists under a country gives what that country's language tag gives
  for (const country of ["IN", "JP", "KW", "US", "GB", "DE", "FR", "BR", "AU", "CA", "MX", "ID", "ZA", "NG", "AE", "SA", "CH", "RU", "CN", "AR"]) {
    const locale = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };
    const own = locale.getTimeZones?.() ?? locale.timeZones ?? [];
    expect(own.length, country).toBeGreaterThan(0);
    for (const zone of own) expect(guessCurrency(zone), zone).toBe(guessCurrency(undefined, [`en-${country}`]));
  }
});

test("an account is asked its currency only while nobody has said and it holds no amount", () => {
  const unasked = { currencyChosen: false };
  expect(currencyOpen(unasked, [], [], [])).toBe(true);
  // rows with no amount yet are not amounts: a fill-up waiting to be read, an upkeep entry with no cost, a vehicle with no budget
  expect(currencyOpen(unasked, [{}], [{}], [{}])).toBe(true);
  // the rider has answered, at the step or under More
  expect(currencyOpen({ currencyChosen: true }, [], [], [])).toBe(false);
  // any amount, on any vehicle, would be left behind in the old currency
  expect(currencyOpen(unasked, [{ amountMinor: 100_000 }], [], [])).toBe(false);
  expect(currencyOpen(unasked, [], [{ amountMinor: 180_000 }], [])).toBe(false);
  expect(currencyOpen(unasked, [], [], [{ budgetMinor: 300_000 }])).toBe(false);
  // not known until the settings are in, and then only once the upkeep log is: the app waits instead of asking over a screen in use
  expect(currencyOpen(undefined, [], undefined, [])).toBe(false);
  expect(currencyOpen(unasked, [], undefined, [])).toBeUndefined();
  expect(currencyOpen(unasked, [{ amountMinor: 100_000 }], undefined, [])).toBe(false);
});
