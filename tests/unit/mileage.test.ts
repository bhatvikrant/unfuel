import { expect, test } from "vitest";
import { brandFigures, costPerKm, dip, facts, headline, kmPerUnit, lowTank, milestone, months, nextFill, priceChange, reaches, reserve, running, stationFigures, stretchDays, stretches, total, years, type Fill } from "@convex/lib/mileage";
import { stationBrand } from "@convex/lib/stations";

let n = 0;
/** A fill-up: km on the clock, litres, rupees. */
const fill = (date: string, km: number | undefined, litres: number, rupees: number, more: Partial<Fill> = {}): Fill => ({
  id: `f${++n}`, date, odometerM: km === undefined ? undefined : km * 1000, quantityMilli: Math.round(litres * 1000), amountMinor: rupees * 100,
  fullTank: false, missedBefore: false, ...more,
});
const full = { fullTank: true };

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
  const fills = [fill("2026-01-01", 1000, 5, 500), fill("2026-02-01", 1200, 5, 500), fill("2026-03-01", 1400, 5, 535), fill("2026-04-01", 1600, 5, 535.5)];
  expect(priceChange(fills)).toMatchObject({ since: "2026-03-01", move: expect.closeTo(0.071, 6), perUnitMinor: expect.closeTo(710, 6) });
  expect(priceChange(fills.slice(0, 2))).toBeNull();
});

test("facts: totals, best and worst tank, averages, price change", () => {
  const fills = [fill("2026-01-01", 1000, 5, 500), fill("2026-01-11", 1300, 5, 525), fill("2026-01-21", 1500, 5, 550)];
  const s = stretches(fills);
  const f = facts(fills, s);
  expect(f).toMatchObject({ spendMinor: 157_500, fuelMilli: 15_000, distanceM: 500_000, fills: 3, avgDays: 10, avgDistanceM: 250_000 });
  expect(f.best!.distanceM).toBe(300_000);
  expect(f.worst!.distanceM).toBe(200_000);
  expect(f.price).toBeCloseTo(11_000, 6);
  expect(f.prevPrice).toBeCloseTo(10_500, 6);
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
