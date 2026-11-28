import { describe, expect, test } from "vitest";
import { findDate, findFuel, findVehicleNo, parseDecimal, pickOdometer, readBill, stationFromHeader } from "@/lib/fuelText";
import type { OcrLine } from "@/lib/receiptAmount";

/** A line from text: words split on spaces, all confident unless a word ends with "?" (unsure) or "??" (unread). */
const line = (text: string, height = 20): OcrLine => ({
  height,
  words: text.split(" ").map((t) => (t.endsWith("??") ? { text: t.slice(0, -2), confidence: 40 } : t.endsWith("?") ? { text: t.slice(0, -1), confidence: 70 } : { text: t, confidence: 95 })),
});
const TODAY = "2026-11-27";

const IOCL = [
  line("INDIAN OIL CORPORATION LTD"), line("SRI SAI FUEL STATION"), line("OUTER RING ROAD KORAMANGALA"), line("BANGALORE 560034"),
  line("BILL NO: 004512"), line("DATE: 27/11/2026 TIME: 18:04"), line("NOZZLE NO: 2"), line("PRODUCT: PETROL"),
  line("RATE/LTR: 102.86"), line("VOLUME(LTR): 9.72"), line("AMOUNT(RS): 1000.00"), line("THANK YOU VISIT AGAIN"),
];

/** A thermal HP bill as printed, a year and a half before it is added: no total line, "Sale" for the amount, no vehicle number entered. */
const HP = [
  line("LT.VIJYANT MOTORS"), line("SEC.41 NOIDA"), line("GST-09AAEFL9676P1Z8"), line("0120-4332573"),
  line("Bill No:645268-ORGNL"), line("Trns.ID:0000005051827922"), line("Atnd.ID:"), line("Receipt:Physical Receipt"),
  line("Vehi.No:NotEntered"), line("Mob.No :NotEntered"), line("Date :18/05/2025"), line("Time :12:42:59"), line("FP. ID :1"), line("Nozl No:1"),
  line("Fuel :PETROL"), line("Density:7540kg/m3"), line("Preset :NON PRESET"), line("Rate :Rs.94.87"), line("Sale :Rs.880.39"), line("Volume :9.28L"),
];

/** The same bill as Tesseract read it off the rider's photo: the logo as junk, the point of the rate as a comma and a gap, the colon after "Time" as a 1. */
const w = (text: string, confidence: number) => ({ text, confidence });
const HP_AS_READ: OcrLine[] = [
  [w("y,", 37), w("LT.VIJYANT", 87), w("MOTORS", 96)], [w("|", 89), w("SEC.41", 87), w("NOIDA", 96)], [w("GST-09AAEFL9676P128", 40)], [w("0120-4332573", 88)],
  [w("Bil]", 41), w("No:645268-ORGNL", 57), w("_", 88)], [w("Trns.ID:0000005051827922", 46)], [w("Atnd.ID:", 89)], [w("Receipt:Physical", 82), w("Receipt", 92)],
  [w("vehi", 13), w(".No:NotEntered", 13)], [w("Mob.No", 90), w(":NotEntered", 91)], [w("pate", 96), w(":18/05/2025", 72)], [w("Time", 94), w("112:42:59", 0)],
  [w("FP.", 95), w("ID", 93), w(":1", 92)], [w("Nozl", 68), w("No:1", 74)], [w("Fuel", 95), w(":", 80), w("PETROL", 96)], [w("Density:", 0), w("7540kg/m3", 0)],
  [w("|", 74), w("Preset", 93), w(":NON", 86), w("PRESET", 95)], [w("Rate", 69), w(" :Rs.94,", 52), w("87", 96)], [w("Sale", 96), w("880.39", 95)], [w("Volume", 91), w(":9.28L", 64)],
].map((words) => ({ height: 20, words }));

describe("parseDecimal", () => {
  test.each([["9.72", 9.72], ["9.720", 9.72], ["102,86", 102.86], ["Rs.102.86", 102.86], ["9.72L", 9.72], ["1OO.5", 100.5], ["45", 45]])("%s → %s", (w, n) => expect(parseDecimal(w)).toBe(n));
  test.each(["27/11/2026", "18:04", "004512", "abc", "1,234.56", "0", "12-5"])("%s is not a plain decimal", (w) => expect(parseDecimal(w)).toBeNull());
});

describe("readBill", () => {
  test("a clear bill: amount, litres, date, time and station", () => {
    expect(readBill(IOCL, TODAY, "INR")).toEqual({
      amountMinor: 100_000, quantityMilli: 9720, date: "2026-11-27", time: "18:04", fuel: "petrol",
      stationName: "Sri Sai Fuel Station", stationBrand: "Indian Oil", stationAddress: "Outer Ring Road Koramangala, Bangalore 560034",
    });
  });

  test("an old thermal bill: the bill's own date and time, the three numbers, the station and its locality, the fuel", () => {
    // no brand: the oil company is only in the logo, which is not text
    expect(readBill(HP, TODAY, "INR")).toEqual({
      amountMinor: 88_039, quantityMilli: 9280, date: "2025-05-18", time: "12:42", fuel: "petrol",
      stationName: "LT. Vijyant Motors", stationAddress: "Sec. 41 Noida",
    });
  });

  test("that bill as the device really read it: a rate split at its point still counts, because the sum comes out to the paisa", () => {
    expect(readBill(HP_AS_READ, TODAY, "INR")).toEqual({
      amountMinor: 88_039, quantityMilli: 9280, date: "2025-05-18", time: "12:42", fuel: "petrol",
      stationName: "LT. Vijyant Motors", stationAddress: "Sec. 41 Noida",
    });
  });

  test("a weakly read number that is a paisa-rounding out of the sum is dropped, not trusted", () => {
    // 9.29 for 9.28 is within one percent, and still not this bill's sum
    const off = HP_AS_READ.map((l) => (l.words[0].text === "Volume" ? { ...l, words: [w("Volume", 91), w(":9.29L", 45)] } : l));
    const r = readBill(off, TODAY, "INR");
    expect(r.amountMinor).toBeUndefined();
    expect(r.quantityMilli).toBeUndefined();
    // a weak rate next to an amount and a quantity both read surely: the two stand without it
    const two = [line("RATE/LTR: 1O2.36??"), line("VOLUME(LTR): 9.72"), line("AMOUNT(RS): 1000.00")].map((l) => ({ ...l, words: l.words.map((x) => (x.confidence === 40 ? { ...x, confidence: 45 } : x)) }));
    expect(readBill(two, TODAY, "INR")).toMatchObject({ amountMinor: 100_000, quantityMilli: 9720 });
  });

  test("one of the three misread on that bill fills in no number, and the rest still stands", () => {
    const r = readBill(HP.map((l) => (l.words[0].text === "Sale" ? line("Sale :Rs.830.39") : l)), TODAY, "INR");
    expect(r).toEqual({ date: "2025-05-18", time: "12:42", fuel: "petrol", stationName: "LT. Vijyant Motors", stationAddress: "Sec. 41 Noida" });
  });

  test("a vehicle number is read when one was entered", () => {
    expect(readBill(HP.map((l) => (l.words[0].text.startsWith("Vehi")) ? line("Vehi.No:UP16 AB 1234") : l), TODAY, "INR").vehicleNo).toBe("UP16AB1234");
    expect(findVehicleNo([line("VEHICLE NO: MH-12-AB-1234")])).toBe("MH12AB1234");
    expect(findVehicleNo([line("Vehi.No:NotEntered"), line("Mob.No :9812345678")])).toBeUndefined();
  });

  test("numbers read less surely still count when the three agree", () => {
    const lines = [line("HP PETROL PUMP"), line("RATE 102.86?"), line("QTY 9.72?"), line("SALE 1000.00?")];
    expect(readBill(lines, TODAY, "INR")).toMatchObject({ amountMinor: 100_000, quantityMilli: 9720 });
  });

  test("three numbers that disagree fill in nothing", () => {
    const lines = [line("RATE/LTR: 102.86"), line("VOLUME(LTR): 8.72"), line("AMOUNT(RS): 1000.00")];
    const r = readBill(lines, TODAY, "INR");
    expect(r.amountMinor).toBeUndefined();
    expect(r.quantityMilli).toBeUndefined();
  });

  test("amount and rate, both sure, give the litres", () => {
    const r = readBill([line("RATE/LTR: 100.00"), line("AMOUNT(RS): 500.00")], TODAY, "INR");
    expect(r).toMatchObject({ amountMinor: 50_000, quantityMilli: 5000 });
  });

  test("two numbers, one read unsurely: only a total found by the strict rules is kept", () => {
    const r = readBill([line("VOLUME(LTR): 9.72?"), line("TOTAL AMOUNT 1000.00")], TODAY, "INR");
    expect(r.amountMinor).toBe(100_000);
    expect(r.quantityMilli).toBeUndefined();
  });

  test("a rate line is not mistaken for the quantity, nor a bill number for the amount", () => {
    const r = readBill([line("BILL NO: 1000"), line("RATE/LTR: 102.86"), line("LTR: 9.72"), line("AMOUNT: 1000.00")], TODAY, "INR");
    expect(r).toMatchObject({ amountMinor: 100_000, quantityMilli: 9720 });
  });

  test("the number under a label that stands alone", () => {
    const r = readBill([line("RATE"), line("102.86"), line("VOLUME"), line("9.72"), line("AMOUNT"), line("1000.00")], TODAY, "INR");
    expect(r).toMatchObject({ amountMinor: 100_000, quantityMilli: 9720 });
  });

  test("nothing readable gives nothing", () => {
    expect(readBill([line("lorem?? ipsum??"), line("12?? 99??")], TODAY, "INR")).toEqual({});
  });
});

describe("findDate", () => {
  test("day first for rupees, month first for dollars", () => {
    expect(findDate([line("05/11/2026")], TODAY, "INR").date).toBe("2026-11-05");
    expect(findDate([line("05/11/2026")], TODAY, "USD").date).toBe("2026-05-11");
  });
  test("a day above 12 settles it either way", () => {
    expect(findDate([line("11/27/2026")], TODAY, "INR").date).toBe("2026-11-27");
  });
  test("two-digit years, named months, and afternoon times", () => {
    expect(findDate([line("DT 27-11-26 06:04 PM")], TODAY, "INR")).toEqual({ date: "2026-11-27", time: "18:04" });
    expect(findDate([line("27 Nov 2026")], TODAY, "INR").date).toBe("2026-11-27");
  });
  test("a date in the future, over ten years old or impossible is no date; an old bill's date is one", () => {
    expect(findDate([line("30/11/2026")], TODAY, "INR")).toEqual({});
    expect(findDate([line("27/11/2014")], TODAY, "INR")).toEqual({});
    expect(findDate([line("31/02/2026")], TODAY, "INR")).toEqual({});
    expect(findDate([line("27/11/2024")], TODAY, "INR")).toEqual({ date: "2024-11-27" });
  });
});

describe("stationFromHeader", () => {
  test.each([
    [["BHARAT PETROLEUM", "ANAND AUTO SERVICE", "MG ROAD PUNE"], "Bharat Petroleum", "Anand Auto Service", "MG Road Pune"],
    [["HPCL DEALER", "SHREE GANESH ENTERPRISES"], "HP", "Shree Ganesh Enterprises", undefined],
    [["SHELL", "WELCOME", "KRISHNA FILLING STATION"], "Shell", "Krishna Filling Station", undefined],
    [["IOCL", "NH 48 ROAD SIDE", "HIGHWAY FUELS CENTRE"], "Indian Oil", "Highway Fuels Centre", undefined],
    [["1ND1AN 01L", "SRI SAI FUEL STATION"], "Indian Oil", "Sri Sai Fuel Station", undefined],
  ])("%j", (header, brand, name, address) => {
    expect(stationFromHeader([...header.map((h) => line(h)), line("BILL NO: 12")])).toEqual({ name, brand, ...(address ? { address } : {}) });
  });

  test("the address is the lines under the name: a pin code stays, a phone or a tax number does not", () => {
    const header = [line("SRI SAI FUEL STATION"), line("OUTER RING ROAD"), line("BANGALORE 560034"), line("PH: 080 25531234"), line("GSTIN 29ABCDE1234F1Z5"), line("BILL NO 7")];
    expect(stationFromHeader(header)).toEqual({ name: "Sri Sai Fuel Station", address: "Outer Ring Road, Bangalore 560034" });
  });

  test("titles, phone numbers and tax ids are not names", () => {
    expect(stationFromHeader([line("TAX INVOICE"), line("PH: 080 25531234"), line("GSTIN 29ABCDE1234F1Z5"), line("BILL NO 7")])).toEqual({});
  });

  test("a header read unsurely gives the brand at most, never a guessed name", () => {
    expect(stationFromHeader([line("INDIAN OIL"), line("SR1?? SA1?? FUEL?? STAT10N??"), line("DATE: 27/11/2026")])).toEqual({ brand: "Indian Oil" });
  });

  test("only the lines above the bill's body are the header", () => {
    expect(stationFromHeader([line("DATE: 27/11/2026"), line("KRISHNA FILLING STATION")])).toEqual({});
  });
});

describe("findFuel", () => {
  test("the product line names the fuel; the pump's own name does not", () => {
    expect(findFuel([line("HP PETROL PUMP"), line("PRODUCT: HSD")])).toBe("diesel");
    expect(findFuel([line("HINDUSTAN PETROLEUM"), line("Fuel :PETROL")])).toBe("petrol");
    expect(findFuel([line("ITEM XP95 9.72")])).toBe("petrol");
    expect(findFuel([line("HP PETROL PUMP"), line("AMOUNT 500.00")])).toBeUndefined();
  });
  test("a bill that names two fuels is no answer", () => {
    expect(findFuel([line("PETROL 102.86"), line("DIESEL 89.62")])).toBeUndefined();
  });
});

describe("pickOdometer", () => {
  const w = (text: string, confidence = 95) => ({ text, confidence });
  test("money and the clock are not readings: a bill's amount is never an odometer", () => {
    expect(pickOdometer([w("94.87"), w("880.39"), w("18:04")], {})).toBeNull();
    expect(pickOdometer([w("12,410")], {})).toBe(12_410_000);
  });
  test("the reading that follows the last one, among a dashboard's other numbers", () => {
    expect(pickOdometer([w("62"), w("12410"), w("18:04"), w("3")], { prevOdometerM: 12_000_000 })).toBe(12_410_000);
  });
  test("a reading that went backwards or jumped too far is not offered", () => {
    expect(pickOdometer([w("11900")], { prevOdometerM: 12_000_000 })).toBeNull();
    expect(pickOdometer([w("99999")], { prevOdometerM: 12_000_000 })).toBeNull();
  });
  test("a tenths digit after a point is kept", () => {
    expect(pickOdometer([w("12410.6")], { prevOdometerM: 12_000_000 })).toBe(12_410_600);
    expect(pickOdometer([w("1:24"), w("3804.4"), w("0")], {})).toBe(3_804_400);
  });
  test("with no earlier reading it must be read with confidence", () => {
    expect(pickOdometer([w("12410", 70)], {})).toBeNull();
    expect(pickOdometer([w("12410", 95)], {})).toBe(12_410_000);
    expect(pickOdometer([w("12410", 70)], { prevOdometerM: 12_000_000 })).toBe(12_410_000);
  });
});
