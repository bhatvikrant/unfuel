import { expect, test } from "vitest";
import { bestStation, brandFigures, costPerKm, dip, facts, headline, kmPerUnit, litresPrinted, lowTank, milestone, months, nextFill, priceChange, reaches, reserve, running, stationFigures, stretchDays, stretches, total, years, type Fill } from "@convex/lib/mileage";
import { stationBrand } from "@convex/lib/stations";

let n = 0;
/** A fill-up: km on the clock, litres, rupees. */
const fill = (date: string, km: number | undefined, litres: number, rupees: number, more: Partial<Fill> = {}): Fill => ({
  id: `f${++n}`, date, odometerM: km === undefined ? undefined : km * 1000, quantityMilli: Math.round(litres * 1000), amountMinor: rupees * 100, currency: "INR",
  fullTank: false, missedBefore: false, ...more,
});
const full = { fullTank: true };
/** A fill-up paid in yen, which has no decimals: 1500 is ¥1,500. */
const yen = (date: string, km: number | undefined, litres: number, amount: number, more: Partial<Fill> = {}): Fill => ({ ...fill(date, km, litres, 0, more), amountMinor: amount, currency: "JPY" });

test("one fill-up has no mileage yet", () => {
  expect(stretches([fill("2026-01-01", 12000, 9.43, 1000)])).toEqual([]);
  expect(headline([])).toBeNull();
});

test("fills by amount: distance since the last fill over the fuel added at that fill", () => {
  const s = stretches([fill("2026-01-01", 12000, 9.43, 1000), fill("2026-01-10", 12410, 9.5, 1000)]);
  expect(s).toHaveLength(1);
  expect(s[0].exact).toBe(false);
  expect(kmPerUnit(s[0])).toBeCloseTo(43.48, 2);
  // ₹1000 over 410 km, in paise per km
  expect(costPerKm(s[0])).toBeCloseTo(243.9, 1);
});

test("full tank to full tank is exact and uses the fuel of the second fill", () => {
  const s = stretches([fill("2026-01-01", 1000, 10, 1000, full), fill("2026-01-10", 1400, 8, 800, full)]);
  expect(s).toEqual([expect.objectContaining({ exact: true, distanceM: 400_000, fuelMilli: 8000, costMinor: 80_000 })]);
});

test("partial fills between two full tanks are summed into one exact stretch", () => {
  const s = stretches([
    fill("2026-01-01", 1000, 10, 1000, full),
    fill("2026-01-05", 1200, 3, 300),
    fill("2026-01-09", 1350, 2, 200),
    fill("2026-01-12", 1500, 5, 500, full),
  ]);
  expect(s).toHaveLength(1);
  expect(s[0]).toMatchObject({ exact: true, distanceM: 500_000, fuelMilli: 10_000, costMinor: 100_000 });
});

test("partials after a full tank are estimates until the next full tank", () => {
  const s = stretches([fill("2026-01-01", 1000, 10, 1000, full), fill("2026-01-05", 1400, 3, 300), fill("2026-01-09", 1520, 3, 300)]);
  expect(s.map((x) => x.exact)).toEqual([false, false]);
  expect(s[1]).toMatchObject({ distanceM: 120_000, fuelMilli: 3000 });
});

test("a fill-up with no odometer adds its fuel to the stretch it falls in", () => {
  const s = stretches([fill("2026-01-01", 1000, 5, 500), fill("2026-01-04", undefined, 5, 500), fill("2026-01-08", 1400, 5, 500)]);
  expect(s).toEqual([expect.objectContaining({ distanceM: 400_000, fuelMilli: 10_000, costMinor: 100_000 })]);
});

test("a missed fill-up breaks the chain: no stretch crosses it", () => {
  const s = stretches([
    fill("2026-01-01", 1000, 5, 500),
    fill("2026-01-05", 1200, 5, 500),
    fill("2026-01-20", 1900, 5, 500, { missedBefore: true }),
    fill("2026-01-25", 2100, 5, 500),
  ]);
  expect(s.map((x) => x.distanceM)).toEqual([200_000, 200_000]);
});

test("an odometer that went backwards is ignored, not turned into a negative stretch", () => {
  const s = stretches([fill("2026-01-01", 1000, 5, 500), fill("2026-01-05", 900, 5, 500), fill("2026-01-09", 1400, 5, 500)]);
  expect(s).toEqual([expect.objectContaining({ distanceM: 400_000, fuelMilli: 10_000 })]);
});

test("fill-ups are ordered by date whatever order they arrive in", () => {
  const a = fill("2026-01-10", 12410, 9.5, 1000), b = fill("2026-01-01", 12000, 9.43, 1000);
  expect(stretches([a, b])[0]).toMatchObject({ id: a.id, fromId: b.id });
});

test("the headline averages the last five stretches by distance over fuel, not the mean of their rates", () => {
  const fills = [fill("2026-01-01", 0, 10, 1000)];
  for (let i = 1; i <= 7; i++) fills.push(fill(`2026-01-${String(1 + i * 3).padStart(2, "0")}`, i * 400, i === 7 ? 20 : 10, 1000));
  const s = stretches(fills);
  expect(s).toHaveLength(7);
  expect(kmPerUnit(headline(s)!)).toBeCloseTo((5 * 400) / 50, 6);
  expect(headline(s)!.exact).toBe(false);
  expect(kmPerUnit(total(s)!)).toBeCloseTo(40, 6);
});

function steady(count: number, kmPerFill: (i: number) => number): Fill[] {
  const fills = [fill("2026-01-01", 0, 10, 1000)];
  let km = 0;
  for (let i = 1; i <= count; i++) { km += kmPerFill(i); fills.push(fill(`2026-${String(1 + Math.floor(i / 9)).padStart(2, "0")}-${String(1 + (i % 9) * 3).padStart(2, "0")}`, km, 10, 1000)); }
  return fills;
}

test("a dip is flagged when the last three stretches are 10% below the ones before", () => {
  expect(dip(stretches(steady(10, () => 400)))).toBeNull();
  const d = dip(stretches(steady(10, (i) => (i > 7 ? 340 : 400))));
  expect(d).toMatchObject({ state: "dip" });
  expect(d!.drop).toBeCloseTo(0.15, 6);
});

test("too little history says nothing", () => {
  expect(dip(stretches(steady(6, (i) => (i > 3 ? 200 : 400))))).toBeNull();
});

test("mileage back within 5% after a dip is reported as recovered", () => {
  // stretches 6-8 are low: a dip at 8 and 9, back to normal at 10 (said once), nothing to say at 11
  const s = stretches(steady(11, (i) => (i >= 6 && i <= 8 ? 300 : 400)));
  expect(dip(s.slice(0, 8))).toMatchObject({ state: "dip" });
  expect(dip(s.slice(0, 9))).toMatchObject({ state: "dip" });
  expect(dip(s.slice(0, 10))).toMatchObject({ state: "recovered" });
  expect(dip(s)).toBeNull();
});

test("months: spend by fill date; distance and cost spread over the days they cover, no month missing", () => {
  // 4 days across January and February, then 60 days into April with no fill-up in March
  const fills = [fill("2026-01-30", 1000, 5, 500), fill("2026-02-03", 1200, 5, 520), fill("2026-04-04", 1500, 5, 600)];
  expect(months(fills, stretches(fills))).toEqual([
    { month: "2026-01", spendMinor: 50_000, fuelMilli: 5000, distanceM: 100_000, costMinor: 26_000, fills: 1 },
    { month: "2026-02", spendMinor: 52_000, fuelMilli: 5000, distanceM: 230_000, costMinor: 52_000, fills: 1 },
    { month: "2026-03", spendMinor: 0, fuelMilli: 0, distanceM: 155_000, costMinor: 31_000, fills: 0 },
    { month: "2026-04", spendMinor: 60_000, fuelMilli: 5000, distanceM: 15_000, costMinor: 3000, fills: 1 },
  ]);
});

test("running cost: what was paid after the first fill-up, per day since it", () => {
  const fills = [fill("2026-01-01", 1000, 5, 500), fill("2026-01-11", 1300, 5, 525), fill("2026-01-21", 1500, 5, 550)];
  expect(running(fills)).toEqual({ perDayMinor: 5375, since: "2026-01-01" });
  expect(running(fills.slice(0, 1))).toBeNull();
});

test("the next fill-up is forecast from the last three gaps, from the third fill-up on", () => {
  const dates = ["2026-01-01", "2026-03-01", "2026-03-11", "2026-03-21", "2026-03-31"];
  expect(nextFill(dates.map((d) => fill(d, undefined, 5, 500)))).toBe("2026-04-10");
  expect(nextFill(dates.slice(0, 2).map((d) => fill(d, undefined, 5, 500)))).toBeNull();
});

test("one exact tank 10% below the tanks before it is flagged; an estimate or too little history is not", () => {
  const tanks = (kms: number[], more: Partial<Fill> = full) => {
    let odo = 1000;
    return stretches([fill("2026-01-01", odo, 10, 1000, more), ...kms.map((k, i) => fill(`2026-02-${String(i + 1).padStart(2, "0")}`, (odo += k), 10, 1000, more))]);
  };
  expect(lowTank(tanks([400, 400, 400, 340]))).toMatchObject({ drop: expect.closeTo(0.15, 6) });
  expect(lowTank(tanks([400, 400, 400, 380]))).toBeNull();
  expect(lowTank(tanks([400, 400, 340]))).toBeNull();
  expect(lowTank(tanks([400, 400, 400, 340], {}))).toBeNull();
});

test("the latest price change: since the first fill-up at the new price", () => {
  const fills = [fill("2026-01-01", 1000, 2.5, 250), fill("2026-02-01", 1200, 2.5, 250), fill("2026-03-01", 1400, 2.5, 267.5), fill("2026-04-01", 1600, 2.5, 267.75)];
  expect(priceChange(fills)).toMatchObject({ since: "2026-03-01", move: expect.closeTo(0.071, 6), perUnitMinor: expect.closeTo(710, 6) });
  expect(priceChange(fills.slice(0, 2))).toBeNull();
});

/** A bill and nothing else: the amount in the currency's smallest unit, the litres as they were written. */
const bill = (date: string, amountMinor: number, litres: number, currency = "INR"): Fill => ({ ...fill(date, undefined, litres, 0), amountMinor, currency });
/** What Home is told of the newest two. */
const homeMove = (fills: Fill[]) => facts(fills, []).priceMove;

test("bills printed at one price are no change of price, however far apart their rounding puts them", () => {
  // ₹103.50 a litre every time. A pump prints ₹200 as 1.93 L and ₹100 as 0.97 L: ₹103.63 and ₹103.09 a litre, 0.52% apart
  const fills = [bill("2026-11-15", 20000, 1.93), bill("2026-11-27", 10000, 0.97), bill("2026-11-30", 20000, 1.93)];
  expect(priceChange(fills)).toBeNull();
  expect(homeMove(fills)).toBe(0);
  expect(priceChange(fills.slice(0, 2))).toBeNull();
  expect(homeMove(fills.slice(0, 2))).toBe(0);
});

test("a change is told when half a percent of it is left after what the figures of both bills allow, dearer or cheaper", () => {
  // ₹500 at ₹103.50 is 4.83 L, at ₹105.50 it is 4.74 L: 1.9% dearer, and 1.6% of it is left after what the two figures allow
  const rise = [bill("2026-11-14", 50000, 4.83), bill("2026-11-29", 50000, 4.74)];
  expect(priceChange(rise)).toMatchObject({ since: "2026-11-29", move: expect.closeTo(0.019, 3), perUnitMinor: expect.closeTo(196.5, 0) });
  expect(homeMove(rise)).toBeCloseTo(0.019, 3);
  const fall = [bill("2026-11-14", 50000, 4.74), bill("2026-11-29", 50000, 4.83)];
  expect(priceChange(fall)).toMatchObject({ since: "2026-11-29", move: expect.closeTo(-0.0186, 3) });
  expect(homeMove(fall)).toBeCloseTo(-0.0186, 3);
  // ₹2,000 for 19.33 L, then for less. One pump reading apart: 19.21 L leaves 0.55% after what the figures allow, 19.22 L leaves 0.49%
  expect(homeMove([bill("2026-11-14", 200000, 19.33), bill("2026-11-29", 200000, 19.21)])).toBeCloseTo(0.00625, 5);
  expect(homeMove([bill("2026-11-14", 200000, 19.33), bill("2026-11-29", 200000, 19.22)])).toBe(0);
});

test("a small bill cannot show a small change", () => {
  // ₹100 at ₹103.50 is 0.97 L, at ₹104.50 (1% dearer) it is 0.96 L: the two bills allow anything from one price to a rise of 2.6%
  expect(homeMove([bill("2026-11-20", 10000, 0.97), bill("2026-11-29", 10000, 0.96)])).toBe(0);
  // the same 1% on ₹2,000: 19.32 L, then 19.14 L
  expect(homeMove([bill("2026-11-20", 200000, 19.32), bill("2026-11-29", 200000, 19.14)])).toBeCloseTo(0.0094, 4);
  // and a rise the small bills do show: to ₹107.50, where ₹100 is 0.93 L
  expect(homeMove([bill("2026-11-20", 10000, 0.97), bill("2026-11-29", 10000, 0.93)])).toBeCloseTo(0.043, 3);
});

test("the litres count to the decimal they show: a figure typed short allows more prices and proves less", () => {
  // Kuwait, 85 fils a litre every time. The pump printed 12.35, 13.53 and 14.12 L; typed to one decimal the bills are 84.7, 85.2 and 85.1 fils a litre
  const short = [bill("2026-10-05", 1050, 12.4, "KWD"), bill("2026-10-28", 1150, 13.5, "KWD"), bill("2026-11-30", 1200, 14.1, "KWD")];
  expect(priceChange(short)).toBeNull();
  expect(homeMove(short.slice(0, 2))).toBe(0);
  expect(priceChange([bill("2026-10-05", 1050, 12.35, "KWD"), bill("2026-10-28", 1150, 13.53, "KWD"), bill("2026-11-30", 1200, 14.12, "KWD")])).toBeNull();
  // a change that one decimal does show: 105 fils a litre, where 1.300 dinars is 12.4 L
  expect(homeMove([short[2], bill("2026-12-01", 1300, 12.4, "KWD")])).toBeCloseTo(0.232, 3);

  // 1.9 is what is kept of a pump's "1.90" and of a rider's "1.9" alike, so it is read as 1.85 to 2: after ₹200 for 1.93 L it proves nothing
  expect(homeMove([bill("2026-11-18", 20000, 1.93), bill("2026-11-29", 20000, 1.9)])).toBe(0);
  // a second decimal does: 1.89 L is 2.1% dearer, and 1.3% of it is left after what the figures allow
  expect(homeMove([bill("2026-11-18", 20000, 1.93), bill("2026-11-29", 20000, 1.89)])).toBeCloseTo(0.021, 3);
  // and a whole number is 1.5 to 3: 2 L for ₹207, then for ₹211, is no change that can be told, nor for ₹350. Two bills
  // of 2 L prove a change when the amount more than doubles
  expect(homeMove([bill("2026-11-18", 20700, 2), bill("2026-11-29", 21100, 2)])).toBe(0);
  expect(homeMove([bill("2026-11-18", 20700, 2), bill("2026-11-29", 35000, 2)])).toBe(0);
  expect(homeMove([bill("2026-11-18", 20700, 2), bill("2026-11-29", 42000, 2)])).toBeCloseTo(1.029, 3);
});

test("a figure that was cut off, not rounded, is no change of price: the litres may be a whole last decimal over it", () => {
  // ₹102.06 a litre at a pump that cuts the litres off: ₹500 is 4.899 L, shown as 4.89, and ₹50 is 0.4899 L, shown as 0.48.
  // Taken as rounded, 0.48 was 0.485 L at the most, ₹103.08 a litre at the least, and the two read "Fuel is 2% dearer"
  const cut = [bill("2026-11-19", 50000, 4.89), bill("2026-11-24", 5000, 0.48)];
  expect(homeMove(cut)).toBe(0);
  expect(priceChange(cut)).toBeNull();
  // the small bill first, it read "2% cheaper"
  expect(homeMove([bill("2026-11-19", 5000, 0.48), bill("2026-11-24", 50000, 4.89)])).toBe(0);
  // a rider who types the pump's 3.18 L as 3.1, at ₹103.50: ₹329.13 for "3.1 L" after ₹500 for 4.83 L read "3% dearer"
  const dropped = [bill("2026-11-17", 50000, 4.83), bill("2026-11-29", 32913, 3.1)];
  expect(homeMove(dropped)).toBe(0);
  expect(priceChange(dropped)).toBeNull();
  // what it gives up: 1% on ₹200 bills, 1.93 L then 1.91 L, was told and is not proved now, for a cut 1.91 may be 1.92
  expect(homeMove([bill("2026-11-17", 20000, 1.93), bill("2026-11-29", 20000, 1.91)])).toBe(0);
});

test("litres a read saw printed count to the pump's two decimals, where the same number typed counts to the decimals it shows", () => {
  /** A bill whose litres are the ones a read of its photo saw (`litresPrinted`). */
  const read = (date: string, amountMinor: number, litres: number, currency = "INR"): Fill => ({ ...bill(date, amountMinor, litres, currency), printed: true });
  // ₹103.00 a litre, where ₹300 is 2.91 L; then ₹105.06, 2% dearer, where ₹200 is 1.90 L. Typed, 1.9 is 1.85 to 2 and proves nothing
  const typed = [bill("2026-11-18", 30000, 2.91), bill("2026-11-29", 20000, 1.9)];
  expect(homeMove(typed)).toBe(0);
  expect(priceChange(typed)).toBeNull();
  // read off the bill it is the pump's 1.90, 1.895 to 1.91: 1.4% is left after what the figures of both allow
  const seen = [typed[0], read("2026-11-29", 20000, 1.9)];
  expect(homeMove(seen)).toBeCloseTo(0.021, 3);
  expect(priceChange(seen)).toMatchObject({ since: "2026-11-29", move: expect.closeTo(0.021, 3) });
  // the fall, the read bill being the earlier one
  expect(homeMove([read("2026-11-18", 20000, 1.9), bill("2026-11-29", 30000, 2.91)])).toBeCloseTo(-0.0206, 3);

  // a whole number of litres: 2 L was ₹206 and is ₹210.12. Read, both are 2.00, 1.995 to 2.01; typed, or one of them typed, 2 is 1.5 to 3
  expect(homeMove([read("2026-11-18", 20600, 2), read("2026-11-29", 21012, 2)])).toBeCloseTo(0.02, 3);
  expect(homeMove([read("2026-11-18", 20600, 2), bill("2026-11-29", 21012, 2)])).toBe(0);
  expect(homeMove([bill("2026-11-18", 20600, 2), read("2026-11-29", 21012, 2)])).toBe(0);

  // one price, ₹103.50, is still no change: ₹300 is printed 2.90 L and ₹200 1.93 L; in Kuwait at 85 fils, 1.020 dinars is 12.00 L and 1.150 is 13.53 L
  expect(homeMove([read("2026-11-18", 30000, 2.9), read("2026-11-29", 20000, 1.93)])).toBe(0);
  expect(priceChange([read("2026-10-05", 1020, 12, "KWD"), read("2026-10-28", 1150, 13.53, "KWD"), read("2026-11-30", 1020, 12, "KWD")])).toBeNull();
  // two decimals at least: a third one a read saw counts as it does typed. ₹1,000 for 9.432 L, then for 9.382 L, is 0.53% dearer with 0.52% left
  expect(homeMove([read("2026-11-18", 100000, 9.432), read("2026-11-29", 100000, 9.382)])).toBeCloseTo(0.0053, 4);
  expect(homeMove([bill("2026-11-18", 100000, 9.432), bill("2026-11-29", 100000, 9.382)])).toBeCloseTo(0.0053, 4);
  // to two decimals the same pair proves nothing: 9.43 L, then 9.38 L
  expect(homeMove([read("2026-11-18", 100000, 9.43), read("2026-11-29", 100000, 9.38)])).toBe(0);
  // a figure a read saw may be a cut one too, and one that ends in a zero is still the pump's two decimals. ₹98.10 a litre
  // at a pump that cuts: ₹50 is 0.5096 L, shown as 0.50, and ₹2,000 is 20.387 L, shown as 20.38. Read as rounded only,
  // 0.50 was 0.505 L at the most and the two read "Fuel is 2% cheaper"; now it is 0.495 to 0.51
  expect(homeMove([read("2026-11-18", 5000, 0.5), read("2026-11-29", 200000, 20.38)])).toBe(0);
  expect(homeMove([read("2026-11-18", 200000, 20.38), read("2026-11-29", 5000, 0.5)])).toBe(0);
});

test("a fill-up's litres are printed ones when its read saw them and the rider has typed no other figure over it", () => {
  // read on the device (src/pages/Add.tsx keeps the read's thousandths as text) and by AI (lib/fuelRead.ts keeps the litres)
  expect(litresPrinted({ quantityMilli: 1900, read: { printed: { amountMinor: "20000", quantityMilli: "1900", date: "2026-11-29" } } })).toBe(true);
  expect(litresPrinted({ quantityMilli: 1900, read: { printed: { amount: "200", quantity: "1.9", quantityUnit: "l", unitPrice: "105.06" } } })).toBe(true);
  expect(litresPrinted({ quantityMilli: 9432, read: { printed: { quantity: "9.432" } } })).toBe(true);
  // the read saw 1.94 L and the rider typed 1.9 over it, before saving or after: a rider's rounding again
  expect(litresPrinted({ quantityMilli: 1900, read: { printed: { quantityMilli: "1940" } } })).toBe(false);
  expect(litresPrinted({ quantityMilli: 1900, read: { printed: { quantity: "1.94" } } })).toBe(false);
  // a read that saw no litres: AI worked them out from the amount and the price, or read nothing at all (AI off)
  expect(litresPrinted({ quantityMilli: 1932, read: { printed: { amount: "200", unitPrice: "103.5" } } })).toBe(false);
  expect(litresPrinted({ quantityMilli: 1900, read: { printed: {} } })).toBe(false);
  // typed, and one still waiting for its figures
  expect(litresPrinted({ quantityMilli: 1900 })).toBe(false);
  expect(litresPrinted({ read: { printed: { quantity: "1.9" } } })).toBe(false);
});

test("since: a bill that cannot be told from today's price is taken to be at it", () => {
  // the price rose from ₹103.50 to ₹105.50 before the ₹100 of the 20th (0.95 L), which is too small to say so; the ₹500 of the 29th (4.74 L) does
  const fills = [bill("2026-11-01", 50000, 4.83), bill("2026-11-20", 10000, 0.95), bill("2026-11-29", 50000, 4.74)];
  expect(homeMove(fills)).toBe(0);
  expect(priceChange(fills)).toMatchObject({ since: "2026-11-20", move: expect.closeTo(0.019, 3) });
});

test("a fill-up with no amount or no quantity has no price to compare", () => {
  expect(homeMove([bill("2026-11-14", 50000, 4.83), bill("2026-11-29", 0, 4.74)])).toBe(0);
  expect(homeMove([bill("2026-11-14", 50000, 0), bill("2026-11-29", 50000, 4.74)])).toBe(0);
  expect(homeMove([bill("2026-11-29", 50000, 4.74)])).toBe(0);
  expect(priceChange([bill("2026-11-14", 50000, 0), bill("2026-11-29", 50000, 4.74)])).toBeNull();
  expect(priceChange([])).toBeNull();
});

test("facts: totals, best and worst tank, averages, price change", () => {
  const fills = [fill("2026-01-01", 1000, 5.01, 500), fill("2026-01-11", 1300, 5.02, 525), fill("2026-01-21", 1500, 4.97, 550)];
  const s = stretches(fills);
  const f = facts(fills, s);
  expect(f).toMatchObject({ spendMinor: 157_500, fuelMilli: 15_000, distanceM: 500_000, fills: 3, avgDays: 10, avgDistanceM: 250_000 });
  expect(f.best!.distanceM).toBe(300_000);
  expect(f.worst!.distanceM).toBe(200_000);
  // ₹525 for 5.02 L, then ₹550 for 4.97 L
  expect(f.priceMove).toBeCloseTo(0.058, 3);
});

test("a station is compared only from three fill-ups, by the stretches that began there", () => {
  const A = { stationId: "A" }, B = { stationId: "B" };
  const fills = [
    fill("2026-01-01", 0, 10, 1000, A), fill("2026-01-05", 440, 10, 1000, B), fill("2026-01-09", 800, 10, 1000, A),
    fill("2026-01-13", 1240, 10, 1100, B), fill("2026-01-17", 1600, 10, 1000, A), fill("2026-01-21", 2040, 10, 1000, B),
  ];
  const figs = stationFigures(fills, stretches(fills));
  const a = figs.find((x) => x.stationId === "A")!, b = figs.find((x) => x.stationId === "B")!;
  expect(a.visits).toBe(3);
  // A's three tanks ran 440 km each; B's two ran 360: overall 2040 km on 50 L
  expect(kmPerUnit(a.rate!)).toBeCloseTo(44, 6);
  expect(a.versus).toBeCloseTo(44 / 40.8 - 1, 6);
  expect(b.pricePerUnit).toBeCloseTo(10_333.33, 1);
  expect(kmPerUnit(b.rate!)).toBeCloseTo(36, 6);
  // B began two stretches but was filled at three times, so both are compared: A ran further
  expect(bestStation(figs)!.stationId).toBe("A");
  // one station is the best of nothing, and neither is one that is no better than the average
  expect(bestStation([a])).toBeNull();
  expect(bestStation([b, { ...a, versus: 0 }])).toBeNull();
});

test("by oil company: stations of one company gather into one figure, a station with none known is left out", () => {
  const stations: Record<string, Parameters<typeof stationBrand>[0]> = {
    A: { billBrand: "IOCL", billName: "Rajiv Fill and Drive" }, B: { googleName: "IndianOil" }, C: { billName: "Bishamber Sahai and Sons" },
  };
  const at = (id: string) => ({ stationId: id, ...full });
  const fills = [fill("2026-01-01", 0, 10, 1000, at("A")), fill("2026-01-05", 400, 10, 1000, at("B")), fill("2026-01-09", 800, 10, 1000, at("A")), fill("2026-01-13", 1100, 10, 1000, at("C")), fill("2026-01-17", 1500, 10, 1000)];
  const figs = brandFigures(fills, stretches(fills), (id) => stationBrand(stations[id]));
  // the stretches that began at A, B and A ran 400, 400 and 300 km; overall 1500 km on 40 L
  expect(figs).toEqual([expect.objectContaining({ brand: "Indian Oil", visits: 3 })]);
  expect(kmPerUnit(figs[0].rate!)).toBeCloseTo(1100 / 30, 6);
  expect(figs[0].versus).toBeCloseTo(1100 / 30 / 37.5 - 1, 6);
});

test("years: distance and cost as ridden, mileage of the tanks finished that year", () => {
  // the first tank ran 22 to 31 December and was finished on 1 January
  const fills = [fill("2025-12-22", 1000, 10, 1000, full), fill("2026-01-01", 1400, 10, 1000, full), fill("2026-01-11", 1800, 10, 1100, full)];
  const s = stretches(fills);
  expect(s.map(stretchDays)).toEqual([10, 10]);
  expect(years(fills, s)).toEqual([
    { year: "2025", distanceM: 400_000, costMinor: 100_000, rate: null },
    { year: "2026", distanceM: 400_000, costMinor: 110_000, rate: expect.objectContaining({ distanceM: 800_000, fuelMilli: 20_000 }) },
  ]);
});

test("the next 5,000 km on the odometer, at the pace of the recent stretches", () => {
  const fills = [fill("2026-01-01", 4000, 10, 1000, full), fill("2026-01-11", 4400, 10, 1000, full), fill("2026-01-21", 4800, 10, 1000, full)];
  // 40 km a day, 200 km to go
  expect(milestone(fills, stretches(fills))).toEqual({ odometerM: 5_000_000, date: "2026-01-26" });
  // any reading: 80 km more is two days on; one already passed is the day of the last fill-up
  expect(reaches(fills, stretches(fills), 4_880_000)).toBe("2026-01-23");
  expect(reaches(fills, stretches(fills), 4_500_000)).toBe("2026-01-21");
  expect(milestone(fills.slice(0, 1), [])).toBeNull();
});

test("what is left in the tank at a refuel: its size less the usual full fill-up, from three of them", () => {
  const fills = [fill("2026-01-01", 1000, 9, 900, full), fill("2026-01-11", 1400, 10, 1000, full), fill("2026-01-16", 1500, 3, 300), fill("2026-01-21", 1800, 11, 1100, full)];
  expect(reserve(fills, 15_000)).toBe(5000);
  expect(reserve(fills, 8000)).toBeNull();
  expect(reserve(fills.slice(0, 3), 15_000)).toBeNull();
});

test("a stretch's cost is in the currency its fuel was paid in; fuel paid for in two currencies has no cost to give", () => {
  // estimates: the fuel burnt on a stretch is what was added at the fill-up it began at
  const s = stretches([yen("2026-10-01", 12000, 9.43, 1500), fill("2026-11-10", 12410, 9.5, 1000), fill("2026-11-24", 12830, 9.9, 1050)]);
  expect(s.map((x) => [x.currency, x.costMinor])).toEqual([["JPY", 1500], ["INR", 100_000]]);
  // one tank, full to full, topped up abroad on the way
  const mixed = stretches([fill("2026-01-01", 1000, 10, 1000, full), yen("2026-01-05", 1200, 3, 480), fill("2026-01-12", 1500, 7, 700, full)]);
  expect(mixed).toHaveLength(1);
  expect(mixed[0]).toMatchObject({ exact: true, fuelMilli: 10_000, distanceM: 500_000 });
  expect(mixed[0].currency).toBeUndefined();
});

test("money is counted in one currency: the months, the years, the usual fill-up and a station's price leave out what was paid in another", () => {
  const A = { stationId: "A" };
  const fills = [yen("2026-10-01", 12000, 9.43, 1500, A), fill("2026-11-10", 12410, 9.5, 1000, A), fill("2026-11-24", 12830, 9.9, 1050, A)];
  const s = stretches(fills);
  // in rupees October has no spend, and its share of the fill-up of 10 November: 31 of the 40 days since the one before
  expect(months(fills, s, "INR").map((m) => [m.month, m.spendMinor, m.costMinor, m.fills])).toEqual([["2026-10", 0, 77_500, 1], ["2026-11", 205_000, 127_500, 2]]);
  expect(months(fills, s, "JPY").map((m) => [m.month, m.spendMinor, m.costMinor])).toEqual([["2026-10", 1500, 0], ["2026-11", 0, 0]]);
  expect(years(fills, s, "INR")).toEqual([expect.objectContaining({ year: "2026", distanceM: 830_000, costMinor: 205_000 })]);
  // the fuel, the count and the days between fill-ups are not money: they count all three
  expect(facts(fills, s, "INR")).toMatchObject({ spendMinor: 205_000, avgFillMinor: 102_500, fills: 3, fuelMilli: 28_830, avgDays: 27 });
  expect(facts(fills, s, "JPY")).toMatchObject({ spendMinor: 1500, avgFillMinor: 1500, fills: 3 });
  expect(facts(fills, s, "USD").avgFillMinor).toBeNull();
  // a station's price is of the fill-ups paid in the currency; its visits count them all
  expect(stationFigures(fills, s, "INR")[0]).toMatchObject({ visits: 3, pricePerUnit: expect.closeTo(205_000 / 19.4, 6) });
  expect(stationFigures(fills, s, "JPY")[0].pricePerUnit).toBeCloseTo(1500 / 9.43, 6);
  expect(stationFigures(fills, s, "USD")[0]).toMatchObject({ visits: 3, pricePerUnit: null });
  // with no currency named every amount counts: an account that has only ever had one
  expect(facts(fills, s).spendMinor).toBe(206_500);
});

test("a fill-up paid in another currency still marks the days the next one covers", () => {
  // the rupee fill-up of 9 February pays for the ten days since the yen one, not for the twenty since the last rupee one
  const fills = [fill("2026-01-20", 1000, 5, 500), yen("2026-01-30", 1200, 5, 900), fill("2026-02-09", 1400, 5, 600)];
  expect(months(fills, stretches(fills), "INR").map((m) => [m.month, m.costMinor])).toEqual([["2026-01", 12_000], ["2026-02", 48_000]]);
});

test("the price before is one to compare with only when it was paid in the same currency", () => {
  const fills = [yen("2026-10-01", 12000, 9.43, 1500), fill("2026-11-10", 12410, 9.51, 1000), fill("2026-11-24", 12830, 9.91, 1050)];
  // the newest two are both in rupees: ₹105.15 a litre, then ₹105.95
  expect(facts(fills, stretches(fills)).priceMove).toBeCloseTo(0.0076, 4);
  // yen a litre against rupees a litre is no price change
  const two = fills.slice(0, 2);
  expect(facts(two, stretches(two)).priceMove).toBe(0);
});
