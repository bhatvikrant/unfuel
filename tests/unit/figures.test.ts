import { afterEach, expect, test, vi } from "vitest";
import { CURRENCIES } from "@convex/lib/currencies";
import { axisLabel, budgetMoney, figureParts, money, moneyWhole, perKm, pricePerUnit, wordBehind } from "@/lib/format";

/** Amounts are written in the browser's language, which the app reads off `navigator`. */
const browserIn = (language: string) => vi.stubGlobal("navigator", { language });
/** A gap is a gap: English puts a no-break space after a code. */
const spaced = (text: string) => text.replace(/\p{Z}/gu, " ");
afterEach(() => vi.unstubAllGlobals());

/** A bike's two stretches: 850 km on what cost 2,200 of the smallest unit. */
const road = { distanceM: 850_000, fuelMilli: 25_900, exact: false };

test("an average in a currency of three decimals keeps its fils under a hundred, and is whole from there", () => {
  browserIn("en-US");
  // a bike in Kuwait: 1.276 dinars a month read "KWD 1", and 6 fils more on a fill-up read "about KWD 0 more"
  expect(spaced(moneyWhole(1276.2, "KWD"))).toBe("KWD 1.276");
  expect(spaced(moneyWhole(5.67, "KWD"))).toBe("KWD 0.006");
  expect(spaced(moneyWhole(19_206.4, "KWD"))).toBe("KWD 19.206");
  expect(spaced(moneyWhole(2098.6, "BHD"))).toBe("BHD 2.099");
  expect(spaced(moneyWhole(262.3, "JOD"))).toBe("JOD 0.262");
  // no decimals where they are all zero, as anywhere
  expect(spaced(moneyWhole(20_000, "KWD"))).toBe("KWD 20");
  // from a hundred the fils are noise, as paise are: a Jordanian car's month, an Iraqi bike's
  expect(spaced(moneyWhole(99_999.4, "JOD"))).toBe("JOD 99.999");
  expect(spaced(moneyWhole(99_999.6, "JOD"))).toBe("JOD 100");
  expect(spaced(moneyWhole(187_250, "JOD"))).toBe("JOD 187");
  expect(spaced(moneyWhole(10_127_121, "IQD"))).toBe("IQD 10,127");
});

test("an average under one unit says its cents, and one from a unit up is whole, as every average was", () => {
  browserIn("en-US");
  // 6 cents more on a usual fill-up read "about $0 more"
  expect(moneyWhole(5.67, "USD")).toBe("$0.06");
  expect(moneyWhole(14.2, "EUR")).toBe("€0.14");
  expect(moneyWhole(99.4, "USD")).toBe("$0.99");
  expect(moneyWhole(99.6, "USD")).toBe("$1");
  expect(moneyWhole(149, "USD")).toBe("$1");
  expect(moneyWhole(1337, "USD")).toBe("$13");
  expect(moneyWhole(0, "USD")).toBe("$0");
  // rupees and yen read as they did
  expect(moneyWhole(567, "INR")).toBe("₹6");
  expect(moneyWhole(57_449, "INR")).toBe("₹574");
  expect(moneyWhole(127_740, "INR")).toBe("₹1,277");
  expect(moneyWhole(12_345_678, "INR")).toBe("₹1,23,457");
  expect(moneyWhole(1133.4, "JPY")).toBe("¥1,133");
  expect(moneyWhole(0.4, "JPY")).toBe("¥0");
});

test("a budget in a currency of three decimals reads as it was typed; elsewhere it is written as the average beside it", () => {
  browserIn("en-US");
  expect(spaced(budgetMoney(22_500, "KWD"))).toBe("KWD 22.500"); // to whole dinars it read "KWD 23"
  expect(spaced(budgetMoney(20_000, "KWD"))).toBe("KWD 20");
  expect(spaced(budgetMoney(122_500, "JOD"))).toBe("JOD 122.500"); // an average of that size is whole, a typed figure is not
  expect(budgetMoney(600_000, "INR")).toBe("₹6,000");
  expect(budgetMoney(600_050, "INR")).toBe("₹6,001");
  expect(budgetMoney(12_000, "JPY")).toBe("¥12,000");
  expect(budgetMoney(6000, "USD")).toBe("$60");
});

test("a tile's figure is what stays whole and then its units; a currency written as a word goes behind its number, as the first of them", () => {
  browserIn("en-US");
  expect(figureParts(perKm({ ...road, costMinor: 2200 }, "KWD"), "KWD")).toEqual(["0.0026", " KWD", "/km"]);
  expect(figureParts(moneyWhole(1276, "KWD"), "KWD")).toEqual(["1.276", " KWD"]);
  expect(figureParts(moneyWhole(10_127_121, "IQD"), "IQD")).toEqual(["10,127", " IQD"]);
  expect(figureParts(moneyWhole(397_300, "PKR"), "PKR")).toEqual(["3,973", " PKR"]);
  // the note under a figure: the price the cost per km is at, the budget a month is of
  expect(wordBehind(`at ${pricePerUnit(1200, 14_100, "KWD")}`, "KWD")).toEqual(["at 0.085", " KWD", "/L"]);
  expect(wordBehind(`of ${budgetMoney(22_500, "KWD")}`, "KWD")).toEqual(["of 22.500", " KWD"]);

  // a sign stays with its number: a tile in rupees, yen or dollars is what it was
  expect(figureParts(perKm({ ...road, costMinor: 220_000 }, "INR"), "INR")).toEqual(["₹2.59", "/km"]);
  expect(figureParts(perKm({ ...road, costMinor: 4400 }, "JPY"), "JPY")).toEqual(["¥5.2", "/km"]);
  expect(figureParts(moneyWhole(127_740, "INR"), "INR")).toEqual(["₹1,277"]);
  expect(figureParts(moneyWhole(1337, "USD"), "USD")).toEqual(["$13"]);
  expect(figureParts(moneyWhole(1337, "CAD"), "CAD")).toEqual(["CA$13"]);
  expect(wordBehind(`at ${pricePerUnit(120_050, 14_100, "INR")}`, "INR")).toBeNull();

  // not money: a mileage, a dash, a note in words
  expect(figureParts("≈ 43.5 km/l")).toEqual(["≈ 43.5", " km/l"]);
  expect(figureParts("2.3 L/100 km")).toEqual(["2.3", " L/100 km"]);
  expect(figureParts("–", "KWD")).toEqual(["–"]);
  expect(wordBehind("last 2 tanks", "KWD")).toBeNull();
  expect(wordBehind("since Oct", "KWD")).toBeNull();
  // a bill in another currency than the note is asked about
  expect(wordBehind(`at ${pricePerUnit(1975, 14_100, "BHD")}`, "KWD")).toBeNull();
});

test("a rider whose language gets its numbers in English has the same parts: Arabic in Kuwait", () => {
  browserIn("ar-KW");
  expect(figureParts(perKm({ ...road, costMinor: 2200 }, "KWD"), "KWD")).toEqual(["0.0026", " KWD", "/km"]);
  expect(wordBehind(`at ${pricePerUnit(1200, 14_100, "KWD")}`, "KWD")).toEqual(["at 0.085", " KWD", "/L"]);
});

test("a browser that writes the code behind the number already has it as a unit too", () => {
  for (const [language, figure, month] of [["de-DE", "0,0026", "1,276"], ["fr-FR", "0,0026", "1,276"], ["en-GB", "0.0026", "1.276"]]) {
    browserIn(language);
    const cost = figureParts(perKm({ ...road, costMinor: 2200 }, "KWD"), "KWD").map(spaced);
    expect(cost[0], language).toBe(figure);
    expect(cost.slice(1).join(""), language).toBe(" KWD/km");
    expect(figureParts(moneyWhole(1276, "KWD"), "KWD").map(spaced), language).toEqual([month, " KWD"]);
  }
});

test("a cost per km under ten of the currency's smallest unit is written to a tenth of it, and from ten on to the unit", () => {
  browserIn("en-US");
  // a bike in Kuwait, in the United States, in Japan and in Germany: 2.59 fils, 2.59 cents, 5.18 yen and 5.35 cents a km.
  // To the fils, the cent and the yen they read "KWD 0.003/km", "$0.03/km", "¥5/km" and "€0.05/km"
  expect(spaced(perKm({ ...road, costMinor: 2200 }, "KWD"))).toBe("KWD 0.0026/km");
  expect(perKm({ ...road, costMinor: 2200 }, "USD")).toBe("$0.026/km");
  expect(perKm({ ...road, costMinor: 4400 }, "JPY")).toBe("¥5.2/km");
  expect(perKm({ ...road, costMinor: 4545 }, "EUR")).toBe("€0.053/km");
  // the two points of that bike's chart, which the axis draws at 0.0024 and 0.0028: they said "KWD 0.002/km" and "KWD 0.003/km"
  expect(spaced(perKm({ distanceM: 440_000, fuelMilli: 12_400, costMinor: 1050, exact: false }, "KWD"))).toBe("KWD 0.0024/km");
  expect(spaced(perKm({ distanceM: 410_000, fuelMilli: 13_500, costMinor: 1150, exact: false }, "KWD"))).toBe("KWD 0.0028/km");
  // a cost already worked out, in the smallest unit: Stats' "All in, per km"
  expect(spaced(perKm(8.39, "KWD"))).toBe("KWD 0.0084/km");
  expect(perKm(7.41, "USD")).toBe("$0.074/km");
  expect(spaced(perKm(6.25, "MYR"))).toBe("MYR 0.063/km");

  // from ten of the unit on it is written as money is: rupees are what they were, and so is a dinar's 31 fils
  expect(perKm({ ...road, costMinor: 220_000 }, "INR")).toBe("₹2.59/km");
  expect(perKm(243.9, "INR")).toBe("₹2.44/km");
  expect(perKm(2264.7, "INR")).toBe("₹22.65/km");
  expect(spaced(perKm(30.6, "JOD"))).toBe("JOD 0.031/km");
  expect(spaced(perKm(203.2, "KWD"))).toBe("KWD 0.203/km");
  expect(perKm(12.5, "USD")).toBe("$0.13/km");
  expect(perKm(12.4, "JPY")).toBe("¥12/km");
  // which side of ten a cost is on is asked of the rounded figure: 9.94 fils is 9.9, and 9.96 is ten
  expect(spaced(perKm(9.94, "KWD"))).toBe("KWD 0.0099/km");
  expect(spaced(perKm(9.96, "KWD"))).toBe("KWD 0.010/km");
  expect(perKm(9.94, "JPY")).toBe("¥9.9/km");
  expect(perKm(9.96, "JPY")).toBe("¥10/km");
  // nothing spent, or no road to spend it on, is written as the currency writes nothing
  expect(perKm({ ...road, costMinor: 0 }, "USD")).toBe("$0.00/km");
  expect(perKm({ distanceM: 0, fuelMilli: 0, costMinor: 500, exact: false }, "JPY")).toBe("¥0/km");
});

test("in every currency the app offers the number stays whole and nothing of the amount is lost", () => {
  const signs = new Set<string>(), words = new Set<string>();
  for (const language of ["en-US", "en-IN", "en-GB", "de-DE", "fr-FR", "es-MX", "ja-JP", "ar-KW"]) {
    browserIn(language);
    for (const { code } of CURRENCIES) {
      const text = money(123_456, code), parts = figureParts(`${text}/km`, code);
      const where = `${code} in ${language}: ${spaced(text)} → ${parts.map(spaced).join("|")}`;
      // the same characters, moved at most: the word from in front of the number to behind it
      expect([...parts.join("")].filter((c) => /\P{Z}/u.test(c)).sort().join(""), where).toBe([...`${text}/km`].filter((c) => /\P{Z}/u.test(c)).sort().join(""));
      // every digit is in the part that does not break
      expect(parts.slice(1).join(""), where).not.toMatch(/\d/);
      expect(parts[parts.length - 1], where).toMatch(/\/km$/);
      // a cost per km with its tenth of the smallest unit: the digits stay together too, the 6 last
      const cheap = figureParts(perKm(2.6, code), code);
      expect(cheap[0].replace(/\D/g, ""), `${code} in ${language}: ${cheap.map(spaced).join("|")}`).toMatch(/^0*26$/);
      expect(cheap.join(""), `${code} in ${language}`).toMatch(/\/km$/);
      if (language === "en-US") (parts.length === 3 ? words : signs).add(code);
    }
  }
  // in English most currencies are written by their code, and those are the tiles that were cut
  expect(words.size + signs.size).toBe(CURRENCIES.length);
  expect([...words]).toEqual(expect.arrayContaining(["KWD", "BHD", "OMR", "JOD", "TND", "IQD", "PKR", "IDR", "AED", "CHF"]));
  expect([...signs]).toEqual(expect.arrayContaining(["INR", "JPY", "USD", "EUR", "GBP", "CAD"]));
});

test("an axis label is the value its gridline stands at", () => {
  // a cost per km in dinars: rounded to one decimal these five read "0"
  expect([0.0022, 0.0024, 0.0026, 0.0028, 0.003].map(axisLabel)).toEqual(["0.0022", "0.0024", "0.0026", "0.0028", "0.003"]);
  // a rupee's: "2.3", "2.4", "2.6", "2.7", "2.9" stood on these gridlines
  expect([2.25, 2.4, 2.55, 2.7, 2.85].map(axisLabel)).toEqual(["2.25", "2.4", "2.55", "2.7", "2.85"]);
  expect([0, 30, 84.75, 169.5, 999].map(axisLabel)).toEqual(["0", "30", "84.75", "169.5", "999"]);
  expect([1000, 1250, 1500, 12_000, 100_000].map(axisLabel)).toEqual(["1k", "1.25k", "1.5k", "12k", "100k"]);
  // what binary arithmetic leaves behind is no part of the value
  expect(axisLabel(0.1 + 0.2)).toBe("0.3");
  expect(axisLabel(83 / 1000 + 1 / 1000)).toBe("0.084");
  expect(axisLabel(-0.001)).toBe("-0.001");
});
