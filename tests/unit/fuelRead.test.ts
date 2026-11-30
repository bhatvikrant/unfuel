import { expect, test } from "vitest";
import { OUTPUT_SCHEMA, isRealDate, odometerFits, parseAnswer, readHints, reconcile, sameBill, validateRead, type ReadContext } from "@convex/lib/fuelRead";

const ctx: ReadContext = { today: "2026-11-27", captureDate: "2026-11-27", captureTime: "18:10", currency: "INR", fuelType: "petrol", prevOdometerM: 12_000_000 };
const answer = (over: Record<string, unknown> = {}) => ({
  photos: ["bill", "odometer"], amount: 1000, quantity: 9.72, quantityUnit: "l", unitPrice: 102.86, currency: "INR", date: "2026-11-27", time: "18:04",
  product: "PETROL", fuel: "petrol", stationName: "Sri Sai Fuel Station", stationBrand: "Indian Oil", stationAddress: "Outer Ring Road", vehicleNumber: null, odometer: 12410, odometerUnit: "km", ...over,
});
/** What Claude should answer for the HP bill of tests/unit/fuelText.test.ts and a Royal Enfield cluster showing ODO 3804.4 km. */
const HP = {
  photos: ["bill", "odometer"], amount: 880.39, quantity: 9.28, quantityUnit: "l", unitPrice: 94.87, currency: null, date: "2025-05-18", time: "12:42",
  product: "PETROL", fuel: "petrol", stationName: "LT.VIJYANT MOTORS", stationBrand: "Hindustan Petroleum", stationAddress: "SEC.41 NOIDA", vehicleNumber: null, odometer: 3804.4, odometerUnit: "km",
};
const added: ReadContext = { today: "2026-11-29", captureDate: "2026-11-29", captureTime: "02:00", currency: "INR", fuelType: "petrol" };

test("the answer's shape names every field it asks for", () => {
  expect([...OUTPUT_SCHEMA.required].sort()).toEqual(Object.keys(OUTPUT_SCHEMA.properties).sort());
  expect(Object.keys(answer()).sort()).toEqual(Object.keys(OUTPUT_SCHEMA.properties).sort());
});

test("an old bill and its odometer: everything from the photos, nothing from when they were added", () => {
  // the photo carries its own date, as one picked from the gallery does
  const r = validateRead(HP, { ...added, captureDate: "2025-05-18", captureTime: "12:44" });
  expect(r.issues).toEqual([]);
  expect(r.fields).toEqual({
    amountMinor: 88_039, quantityMilli: 9280, date: "2025-05-18", time: "12:42", odometerM: 3_804_400,
    stationName: "LT. VIJYANT MOTORS", stationBrand: "HP", stationAddress: "SEC. 41 NOIDA",
  });
});

test("a bill over a year older than its photo keeps its date and asks for a look: the year may be a misread", () => {
  const r = validateRead(HP, added);
  expect(r.fields).toMatchObject({ date: "2025-05-18", time: "12:42" });
  expect(r.issues).toEqual(["date"]);
});

test("a bill with a date and no time takes the photo's time only when the photo is of that day", () => {
  expect(validateRead(answer({ time: null }), ctx).fields.time).toBe("18:10");
  expect(validateRead(answer({ time: null, date: "2026-11-20" }), ctx).fields.time).toBeUndefined();
});

test("a bill for another fuel than the vehicle's needs a look", () => {
  expect(validateRead(answer({ fuel: "diesel" }), ctx).issues).toEqual(["fuel"]);
  for (const fuel of [null, "kerosene", "petrol"]) expect(validateRead(answer({ fuel }), ctx).issues).toEqual([]);
});

test("the vehicle number and the date an answer is checked by; a number plate is compared, letters and digits only", () => {
  expect(readHints(answer({ vehicleNumber: "mh 12-ab 1234" }), "2026-11-27")).toEqual({ date: "2026-11-27", plate: "MH12AB1234" });
  expect(readHints(answer({ vehicleNumber: null, date: "18/05/2025" }), "2026-11-27")).toEqual({ date: undefined, plate: undefined });
  expect(readHints(parseAnswer("{ cut off"), "2026-11-27")).toEqual({ date: undefined, plate: undefined });
});

test("the same bill twice is the same day, amount and quantity", () => {
  const bill = { date: "2025-05-18", amountMinor: 88_039, quantityMilli: 9280 };
  expect(sameBill(bill, { ...bill })).toBe(true);
  expect(sameBill(bill, { ...bill, date: "2025-05-19" })).toBe(false);
  expect(sameBill(bill, { ...bill, amountMinor: 88_000 })).toBe(false);
  expect(sameBill({ date: "2025-05-18" }, { date: "2025-05-18" })).toBe(false);
});

test("a date must be real, whatever the model sends", () => {
  expect(isRealDate("2026-11-27")).toBe(true);
  for (const d of ["2026-02-31", "2026-27-11", "27/11/2026", "", "2026-1-1"]) expect(isRealDate(d)).toBe(false);
});

test("any two of amount, quantity and rate give the third", () => {
  expect(reconcile({ amountMinor: 100_000, unitPriceMinor: 10_000 }, "INR")).toEqual({ amountMinor: 100_000, quantityMilli: 10_000 });
  expect(reconcile({ quantityMilli: 9720, unitPriceMinor: 10_286 }, "INR")).toEqual({ amountMinor: 99_980, quantityMilli: 9720 });
  expect(reconcile({ amountMinor: 100_000, quantityMilli: 9720 }, "INR")).toEqual({ amountMinor: 100_000, quantityMilli: 9720 });
});

test("three that agree within rounding pass; three that do not are a misread", () => {
  expect(reconcile({ amountMinor: 100_000, quantityMilli: 9720, unitPriceMinor: 10_286 }, "INR").issue).toBeUndefined();
  expect(reconcile({ amountMinor: 100_000, quantityMilli: 8720, unitPriceMinor: 10_286 }, "INR")).toEqual({ issue: "mismatch" });
});

test("one number alone says what is missing", () => {
  expect(reconcile({ amountMinor: 100_000 }, "INR")).toEqual({ amountMinor: 100_000, issue: "quantity" });
  expect(reconcile({ quantityMilli: 9720 }, "INR")).toEqual({ quantityMilli: 9720, issue: "amount" });
  expect(reconcile({}, "INR")).toEqual({ issue: "amount" });
});

test("an odometer must move forward, not too far, and stay under the next reading", () => {
  expect(odometerFits(12_410_000, { prevOdometerM: 12_000_000 })).toBe(true);
  expect(odometerFits(12_000_000, { prevOdometerM: 12_000_000 })).toBe(false);
  expect(odometerFits(16_000_000, { prevOdometerM: 12_000_000 })).toBe(false);
  expect(odometerFits(12_410_000, { prevOdometerM: 12_000_000, nextOdometerM: 12_300_000 })).toBe(false);
  expect(odometerFits(500_000, {})).toBe(true);
});

test("a clean read has every field and nothing to look at", () => {
  const r = validateRead(answer(), ctx);
  expect(r.issues).toEqual([]);
  expect(r.fields).toEqual({ amountMinor: 100_000, quantityMilli: 9720, date: "2026-11-27", time: "18:04", odometerM: 12_410_000, stationName: "Sri Sai Fuel Station", stationBrand: "Indian Oil", stationAddress: "Outer Ring Road" });
  expect(r.kinds).toEqual({ bill: 1, odometer: 1 });
});

test("a bill alone is enough: no odometer photo is not an issue", () => {
  const r = validateRead(answer({ photos: ["bill"], odometer: null, odometerUnit: null }), ctx);
  expect(r.issues).toEqual([]);
  expect(r.fields.odometerM).toBeUndefined();
});

test("an odometer photo that could not be read, or reads backwards, needs a look", () => {
  expect(validateRead(answer({ odometer: null }), ctx).issues).toEqual(["odometer"]);
  const back = validateRead(answer({ odometer: 11900 }), ctx);
  expect(back.issues).toEqual(["odometer"]);
  expect(back.fields.odometerM).toBeUndefined();
});

test("numbers that disagree are not saved", () => {
  const r = validateRead(answer({ quantity: 8.72 }), ctx);
  expect(r.issues).toContain("mismatch");
  expect(r.fields.amountMinor).toBeUndefined();
});

test("no readable date falls back to when the photo was taken", () => {
  for (const date of [null, "2026-27-11", "2027-01-01", "2014-01-01"]) {
    expect(validateRead(answer({ date }), ctx).fields).toMatchObject({ date: "2026-11-27", time: "18:10" });
  }
});

test("more fuel than the tank holds needs a look", () => {
  expect(validateRead(answer({ unitPrice: null, quantity: 20 }), { ...ctx, tankMilli: 12_000 }).issues).toEqual(["tank"]);
});

test("miles are turned into metres; another currency on the bill is reported", () => {
  const r = validateRead(answer({ odometer: 7700, odometerUnit: "mi", currency: "usd" }), ctx);
  expect(r.fields.odometerM).toBe(Math.round(7700 * 1609.344));
  expect(r.fields.currency).toBe("USD");
});

test("the amount is in the bill's currency when the bill names one the app knows, and in the rider's otherwise", () => {
  // yen have no decimals: 1500 is 1500, not 150000
  const yen = validateRead(answer({ amount: 1500, quantity: 9.43, unitPrice: 159.07, currency: "JPY" }), ctx);
  expect(yen.fields).toMatchObject({ amountMinor: 1500, quantityMilli: 9430, currency: "JPY" });
  expect(yen.issues).toEqual([]);
  // the rider's own currency on the bill is not another currency
  expect(validateRead(answer({ currency: "inr" }), ctx).fields.currency).toBeUndefined();
  // three letters that are no currency the app has, or anything that is not a code, are no currency at all
  for (const currency of ["XYZ", "Rs.", "₹", 356, null]) {
    const r = validateRead(answer({ currency }), ctx);
    expect(r.fields.currency).toBeUndefined();
    expect(r.fields.amountMinor).toBe(100_000);
  }
});

test("photos of nothing useful, or an answer that is not one, are unreadable", () => {
  expect(validateRead(answer({ photos: ["other"] }), ctx).issues).toEqual(["unreadable"]);
  for (const raw of [null, "nope", {}, { photos: "bill" }]) expect(validateRead(raw, ctx).issues).toEqual(["unreadable"]);
});

test("text is cut to length and never trusted to be a string", () => {
  const r = validateRead(answer({ stationName: "x".repeat(300), stationBrand: 42 }), ctx);
  expect(r.fields.stationName).toHaveLength(80);
  expect(r.fields.stationBrand).toBeUndefined();
});
