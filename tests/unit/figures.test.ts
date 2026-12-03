import { afterEach, expect, test, vi } from "vitest";
import { CURRENCIES } from "@convex/lib/currencies";
import { axisLabel, budgetMoney, figureParts, leadApart, lettersApart, money, moneyWhole, narrowSymbol, noteParts, numberAlone, perKm, pricePerUnit, wordBehind } from "@/lib/format";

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

test("a sign behind its number stays with it, the unit after it apart, and a sign's letters are set apart from its symbol", () => {
  // euros as a browser in German writes them: with "/km" they were one piece, and a phone's tile read "0,053 €…"
  browserIn("de-DE");
  const euros = figureParts(perKm({ ...road, costMinor: 4545 }, "EUR"), "EUR");
  expect(euros.map(spaced)).toEqual(["0,053 €", "/km"]);
  expect(lettersApart(euros[0], "EUR")).toBeNull();
  expect(figureParts(moneyWhole(2600, "EUR"), "EUR").map(spaced)).toEqual(["26 €"]);
  // a sign of a symbol and letters behind its number: dollars in French
  browserIn("fr-FR");
  const [dollars, unit] = figureParts(perKm({ ...road, costMinor: 2200 }, "USD"), "USD");
  expect([spaced(dollars), unit]).toEqual(["0,026 $US", "/km"]);
  expect(lettersApart(dollars, "USD")?.map(spaced)).toEqual(["", "0,026 $", "US"]);
  // and with a gap before them, in Canadian French: they are the sign's letters still, not a unit, in a cost per km and in a month
  browserIn("fr-CA");
  const canadian = figureParts(perKm({ ...road, costMinor: 2200 }, "USD"), "USD");
  expect(canadian.map(spaced)).toEqual(["0,026 $ US", "/km"]);
  expect(lettersApart(canadian[0], "USD")?.map(spaced)).toEqual(["", "0,026 $", " US"]);
  const [month] = figureParts(moneyWhole(1337, "USD"), "USD");
  expect([spaced(month), lettersApart(month, "USD")?.map(spaced)]).toEqual(["13 $ US", ["", "13 $", " US"]]);
  // and in front of it: dollars in English (UK), where "US$0.026" read "US$0.0…" on a phone, and in Portuguese, which puts a gap after the sign
  browserIn("en-GB");
  expect(lettersApart(figureParts(perKm({ ...road, costMinor: 2200 }, "USD"), "USD")[0], "USD")).toEqual(["US", "$0.026", ""]);
  expect(lettersApart(figureParts(moneyWhole(1337, "CAD"), "CAD")[0], "CAD")).toEqual(["CA", "$13", ""]);
  // one letter is a country too
  expect(lettersApart(figureParts(moneyWhole(1337, "AUD"), "AUD")[0], "AUD")).toEqual(["A", "$13", ""]);
  browserIn("pt-BR");
  expect(lettersApart(figureParts(perKm({ ...road, costMinor: 2200 }, "USD"), "USD")[0], "USD")?.map(spaced)).toEqual(["US", "$ 0,026", ""]);
  // nothing for a sign with no letters, a word (a unit already) or a figure that is not money
  for (const figure of ["$0.026", "₹2.59", "0.0026", "≈ 43.5", "2.3", "–"]) expect(lettersApart(figure, "USD"), figure).toBeNull();
});

test("a sign keeps the letters that are its own, and one that begins with letters behind its number is a unit whole", () => {
  // "R$" is the real's sign and "C$" the córdoba's, in every language: with the letter gone a month read "$ 1.277" in Brazil
  // and "$12,345" in Nicaragua, where a bare "$" is the US dollar
  browserIn("pt-BR");
  const real = figureParts(moneyWhole(127_740, "BRL"), "BRL")[0];
  expect([spaced(real), lettersApart(real, "BRL")]).toEqual(["R$ 1.277", null]);
  expect(lettersApart(figureParts(perKm(2.6, "BRL"), "BRL")[0], "BRL")).toBeNull();
  browserIn("es-NI");
  const cordoba = figureParts(moneyWhole(1_234_500, "NIO"), "NIO")[0];
  expect([cordoba, lettersApart(cordoba, "NIO")]).toEqual(["C$12,345", null]);
  browserIn("en-US");
  expect(lettersApart("R$0.026", "BRL")).toBeNull();
  // the same two characters are the Canadian dollar in Dutch, with its country in front: what tells them apart is the currency
  browserIn("nl-NL");
  const dutch = figureParts(moneyWhole(1337, "CAD"), "CAD")[0];
  expect(lettersApart(dutch, "CAD")?.map(spaced)).toEqual(["C", "$ 13", ""]);
  // a symbol straight behind its number stays with it, whatever the symbol: pounds in German
  browserIn("de-DE");
  expect(figureParts(perKm(2.6, "GBP"), "GBP").map(spaced)).toEqual(["0,026 £", "/km"]);
  // a sign that begins with letters there is a unit with the "/km", as a currency written as a word is, and the number stands bare
  expect(figureParts(perKm(2.6, "CAD"), "CAD").map(spaced)).toEqual(["0,026", " CA$/km"]);
  browserIn("es-ES");
  expect(figureParts(perKm(2.6, "USD"), "USD").map(spaced)).toEqual(["0,026", " US$/km"]);
});

test("the note under a figure gives way as the figure does: what follows its number, a sign's letters, and with neither its first word", () => {
  browserIn("en-US");
  // a car in Hong Kong: the note was one piece, and a phone 320 px wide read "at HK$23.00…"
  const price = noteParts(`at ${pricePerUnit(92_000, 40_000, "HKD")}`, "HKD")!;
  expect(price).toEqual(["at HK$23.00", "/L"]);
  // beside a sign's letters the word it begins with stays, and the letters are what gives way: "of $10,000"
  expect(leadApart(price[0])).toEqual(["at ", "HK$23.00"]);
  expect(lettersApart(leadApart(price[0])[1], "HKD")).toEqual(["HK", "$23.00", ""]);
  expect(noteParts(`of ${budgetMoney(1_000_000, "HKD")}`, "HKD")).toEqual(["of HK$10,000"]);
  expect(leadApart("of HK$10,000")).toEqual(["of ", "HK$10,000"]);
  // a sign with no letters, a budget with no unit: the word is all the note has to give, "₩300,000" where it read "of ₩300,00…"
  const won = noteParts(`of ${budgetMoney(300_000, "KRW")}`, "KRW")!;
  expect(won).toEqual(["of ₩300,000"]);
  expect(leadApart(won[0])).toEqual(["of ", "₩300,000"]);
  expect(lettersApart(leadApart(won[0])[1], "KRW")).toBeNull();
  // rupees, by the litre and by the kilo of CNG: the text they always had, with its unit set apart
  expect(noteParts(`at ${pricePerUnit(120_050, 14_100, "INR")}`, "INR")).toEqual(["at ₹85.14", "/L"]);
  expect(noteParts(`at ${pricePerUnit(7659, 1000, "INR", "cng")}`, "INR")).toEqual(["at ₹76.59", "/kg"]);
  expect(noteParts(`of ${budgetMoney(600_000, "INR")}`, "INR")).toEqual(["of ₹6,000"]);
  // a word in front of its number goes behind it, as it did
  expect(noteParts(`at ${pricePerUnit(1200, 14_100, "KWD")}`, "KWD")).toEqual(["at 0.085", " KWD", "/L"]);
  expect(noteParts(`of ${budgetMoney(22_500, "KWD")}`, "KWD")).toEqual(["of 22.500", " KWD"]);
  // an amount of seven characters or fewer has room beside its word on any phone: no word is set apart, and the note
  // is one piece of text, as it was. Eight may not have, with or without letters in the sign
  for (const whole of ["at ₹85.14", "of ₹6,000", "at 0.085", "of 22.500", "at $0.85", "at US$0.85", "of US$60", "of MOP$500", "at 990"]) expect(leadApart(whole), whole).toEqual(["", whole]);
  for (const [whole, amount] of [["of ₹1,00,000", "₹1,00,000"], ["at $ 4.180,00", "$ 4.180,00"], ["of 2,000,000", "2,000,000"], ["of MX$5,000", "MX$5,000"]]) expect(leadApart(whole), whole).toEqual([whole.slice(0, 3), amount]);

  // a word behind its number, as French writes francs and Hungarian forints: with "/L" it was one piece, "at 990 F CFA/…"
  browserIn("fr-SN");
  expect(noteParts(`at ${pricePerUnit(39_600, 40_000, "XOF")}`, "XOF")!.map(spaced)).toEqual(["at 990", " F CFA", "/L"]);
  expect(noteParts(`of ${budgetMoney(200_000, "XOF")}`, "XOF")!.map(spaced)).toEqual(["of 200 000", " F CFA"]);
  browserIn("hu-HU");
  expect(noteParts(`at ${pricePerUnit(2_396_000, 40_000, "HUF")}`, "HUF")!.map(spaced)).toEqual(["at 599,00", " Ft", "/L"]);
  // a sign behind its number stays with it, and its letters are found behind the word the note begins with
  browserIn("de-DE");
  expect(noteParts(`at ${pricePerUnit(2495, 14_100, "EUR")}`, "EUR")!.map(spaced)).toEqual(["at 1,77 €", "/L"]);
  browserIn("fr-FR");
  const french = noteParts(`at ${pricePerUnit(1200, 14_100, "USD")}`, "USD")!;
  expect(french.map(spaced)).toEqual(["at 0,85 $US", "/L"]);
  expect(leadApart(french[0]).map(spaced)).toEqual(["at ", "0,85 $US"]);
  expect(lettersApart(leadApart(french[0])[1], "USD")?.map(spaced)).toEqual(["", "0,85 $", "US"]);

  // a note in words is no amount, and is left as it is; a figure begins with no word
  browserIn("en-US");
  for (const words of ["since Nov", "since 2024", "past year", "next fill-up", "last 3 tanks"]) expect(noteParts(words, "HKD"), words).toBeNull();
  for (const figure of ["$13", "HK$1.85", "0.0026", "≈ 12.4", "–"]) expect(leadApart(figure), figure).toEqual(["", figure]);
});

test("a figure's number is told from its sign, wherever the sign stands, for a line that has no room for the sign", () => {
  // a car in Seoul: a month of six figures read "₩289,…" on a phone
  browserIn("ko-KR");
  expect(numberAlone(figureParts(moneyWhole(289_914, "KRW"), "KRW")[0], "KRW")).toBe("289,914");
  // the real's sign and the gap after it, in Portuguese: all of it goes, never the half that would be a dollar's
  browserIn("pt-BR");
  const real = figureParts(moneyWhole(121_480, "BRL"), "BRL")[0];
  expect([spaced(real), numberAlone(real, "BRL")]).toEqual(["R$ 1.215", "1.215"]);
  // a sign behind its number: dong in Vietnamese, and euros in German with a cost per km's decimals
  browserIn("vi-VN");
  const dong = figureParts(moneyWhole(321_113, "VND"), "VND")[0];
  expect([spaced(dong), numberAlone(dong, "VND")]).toEqual(["321.113 ₫", "321.113"]);
  browserIn("de-DE");
  expect(numberAlone(figureParts(perKm({ ...road, costMinor: 4545 }, "EUR"), "EUR")[0], "EUR")).toBe("0,053");
  // a sign with letters goes with them, in front or behind, with a gap or none
  browserIn("en-GB");
  expect(numberAlone(figureParts(moneyWhole(399_800, "HKD"), "HKD")[0], "HKD")).toBe("3,998");
  browserIn("fr-CA");
  expect(numberAlone(figureParts(moneyWhole(1337, "USD"), "USD")[0], "USD")).toBe("13");
  // French sets thousands apart with a gap: it is the number's
  browserIn("fr-FR");
  expect(spaced(numberAlone(figureParts(moneyWhole(108_000, "TTD"), "TTD")[0], "TTD")!)).toBe("1 080");
  // rupees
  browserIn("en-IN");
  expect(numberAlone(figureParts(moneyWhole(127_740, "INR"), "INR")[0], "INR")).toBe("1,277");
  expect(numberAlone(figureParts(perKm({ ...road, costMinor: 220_000 }, "INR"), "INR")[0], "INR")).toBe("2.59");
  // nothing where no sign stands at either end: a currency written as a word is a unit already, its figure a bare number
  browserIn("en-US");
  expect(figureParts(moneyWhole(1276, "KWD"), "KWD")[0]).toBe("1.276");
  expect(numberAlone("1.276", "KWD")).toBeNull();
  for (const figure of ["0.0026", "≈ 43.5", "2.3", "–", "$–"]) expect(numberAlone(figure, "USD"), figure).toBeNull();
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
  for (const language of ["en-US", "en-IN", "en-GB", "de-DE", "fr-FR", "fr-CA", "es-MX", "ja-JP", "ar-KW"]) {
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
      // the letters a sign has beside its symbol only to tell it from another currency's are set apart whole. What then has
      // to stay whole is the number and the sign the browser calls the currency's narrow one: no letter of a sign's own has
      // gone ("R$") and none of a country is left ("US$0.026", eight characters, was cut at 320, 360 and 390 px)
      const letters = lettersApart(cheap[0], code), stays = letters?.[1] ?? cheap[0], narrow = narrowSymbol(code);
      const which = `${code} in ${language}: ${cheap.map(spaced).join("|")}, ${letters?.map(spaced).join("|") ?? "no letters apart"}`;
      if (letters) expect([letters.join(""), /^\p{L}+$/u.test((letters[0] + letters[2]).trim()), stays.includes(narrow)], which).toEqual([cheap[0], true, true]);
      expect(spaced(stays.replace(narrow, "")).trim(), which).toMatch(/^[\d.,]+$/);
      // a symbol that stands next to the number, in front of it or straight behind it, is in what stays whole
      if (/\p{Sc}\s?\d|\d\s?\p{Sc}/u.test(perKm(2.6, code))) expect(stays, which).toMatch(/\p{Sc}/u);
      // with a narrow sign of one character that is seven characters at most: what a tile's line holds on every phone
      if ([...narrow].length === 1) expect([...stays].length, which).toBeLessThanOrEqual(7);
      // the note under a figure, "at …/L": nothing of it is lost, every digit is in the part that does not break, its
      // unit is the last part and so the first to go
      const note = noteParts(`at ${text}/L`, code) ?? [];
      const said = `${code} in ${language}: at ${spaced(text)}/L → ${note.map(spaced).join("|")}`;
      expect([...note.join("")].filter((c) => /\P{Z}/u.test(c)).sort().join(""), said).toBe([...`at ${text}/L`].filter((c) => /\P{Z}/u.test(c)).sort().join(""));
      expect(note.slice(1).join(""), said).not.toMatch(/\d/);
      expect(note[note.length - 1], said).toBe("/L");
      // the word is set apart from an amount of more than seven characters, and from no shorter one
      expect(leadApart(note[0]), said).toEqual([...note[0]].length > 10 ? ["at ", note[0].slice(3)] : ["", note[0]]);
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
