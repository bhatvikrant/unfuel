import { expect, test } from "vitest";
import { billConfirms, billDenies, brandOf, haversineM, lastPlace, locatedThen, nearestOwn, ownByBill, pickByText, pickStation, searchOrigin, stationAt, stationName, stationOwnName, type Candidate } from "@convex/lib/stations";

test("a search looks around the fill-up, else the rider, else where they last filled up", () => {
  const fill = { lat: 1, lng: 1 }, device = { lat: 2, lng: 2 }, last = { lat: 3, lng: 3 };
  expect(searchOrigin(fill, device, last)).toEqual({ at: fill, here: true });
  expect(searchOrigin(null, device, last)).toEqual({ at: device, here: true });
  // the last fill-up's station is only a lean: nothing is "nearby" it, and no distance is measured from it
  expect(searchOrigin(null, null, last)).toEqual({ at: last, here: false });
  expect(searchOrigin(null, null, null)).toBeNull();
});

test("where the rider last filled up: a fill-up's own place counts before its station's", () => {
  const station = { lat: 1, lng: 1 };
  // a station picked by hand has no place, but the fill-up was photographed somewhere
  expect(lastPlace([{ date: "2026-11-20", lat: 5, lng: 6, stationId: "typed" }], () => null)).toEqual({ lat: 5, lng: 6 });
  expect(lastPlace([{ date: "2026-11-20", lat: 5, lng: 6, stationId: "a" }], () => station)).toEqual({ lat: 5, lng: 6 });
  // the newest fill-up says nothing, so the one before it does
  expect(lastPlace([{ date: "2026-11-25" }, { date: "2026-11-20", lat: 5, lng: 6 }], () => null)).toEqual({ lat: 5, lng: 6 });
});

test("where the rider last filled up: the latest fill-up whose station has a place", () => {
  const places: Record<string, { lat: number; lng: number }> = { a: { lat: 1, lng: 1 }, b: { lat: 2, lng: 2 } };
  const placeOf = (id: string) => places[id] ?? null;
  const fills = [
    { date: "2026-11-01", stationId: "a" },
    { date: "2026-11-20", time: "09:00", stationId: "b" },
    { date: "2026-11-20", time: "18:30", stationId: "typed" },
    { date: "2026-11-25" },
  ];
  // the two newest have no station with a place, so the one before them counts
  expect(lastPlace(fills, placeOf)).toEqual(places.b);
  expect(lastPlace([{ date: "2026-11-25" }], placeOf)).toBeNull();
  expect(lastPlace([], placeOf)).toBeNull();
});

const c = (placeId: string, name: string, distanceM?: number): Candidate => ({ placeId, name, distanceM });

test("a location counts for the station only when it was fixed when the fuel was bought", () => {
  // both times known: within half an hour, across midnight too
  expect(locatedThen({ date: "2026-11-29", time: "12:42", locatedOn: "2026-11-29T12:50" })).toBe(true);
  expect(locatedThen({ date: "2026-11-29", time: "12:42", locatedOn: "2026-11-29T13:12" })).toBe(true);
  expect(locatedThen({ date: "2026-11-29", time: "12:42", locatedOn: "2026-11-29T13:24" })).toBe(false);
  expect(locatedThen({ date: "2026-11-29", time: "12:42", locatedOn: "2026-11-29T19:30" })).toBe(false);
  expect(locatedThen({ date: "2026-11-29", time: "23:50", locatedOn: "2026-11-30T00:05" })).toBe(true);
  expect(locatedThen({ date: "2025-05-18", time: "12:42", locatedOn: "2026-11-29T12:42" })).toBe(false);
  // only the days known: the same day, give or take one (a bill photographed past midnight, a phone in another time zone)
  expect(locatedThen({ date: "2026-11-29", locatedOn: "2026-11-29T19:30" })).toBe(true);
  expect(locatedThen({ date: "2026-11-28", time: "12:42", locatedOn: "2026-11-29" })).toBe(true);
  expect(locatedThen({ date: "2026-11-27", locatedOn: "2026-11-29" })).toBe(false);
  expect(locatedThen({ date: "2025-05-18", locatedOn: "2026-11-29" })).toBe(false);
  // a bill that prints no time, dated the day before it was photographed: only just past midnight
  expect(locatedThen({ date: "2026-11-28", locatedOn: "2026-11-29T00:40" })).toBe(true);
  expect(locatedThen({ date: "2026-11-28", locatedOn: "2026-11-29T09:15" })).toBe(false);
  expect(locatedThen({ date: "2026-11-28", locatedOn: "2026-11-29T19:30" })).toBe(false);
  // dated the day after, on a phone whose clock is behind: still counts
  expect(locatedThen({ date: "2026-11-30", locatedOn: "2026-11-29T23:50" })).toBe(true);
  // fill-ups from before the time was kept
  expect(locatedThen({ date: "2025-05-18", time: "12:42" })).toBe(true);
});

test("the rider's own station by the bill's name, for a fill-up with no location to go by", () => {
  const noida = { id: "a", billName: "LT. VIJYANT MOTORS", billBrand: "HP", billAddress: "SEC. 41 NOIDA" };
  const sai = { id: "b", billName: "Sri Sai Fuel Station", billBrand: "Indian Oil" };
  const picked = { id: "c", googleName: "HP Petrol Pump" };
  expect(ownByBill([sai, picked, noida], { name: "Lt Vijyant Motors", brand: "HP" })?.id).toBe("a");
  expect(ownByBill([sai, picked, noida], { name: "SRI SAI FUELS", brand: "Indian Oil" })?.id).toBe("b");
  // another oil company, a name that is only partly the same, or no name: none
  expect(ownByBill([noida], { name: "LT. VIJYANT MOTORS", brand: "Indian Oil" })).toBeNull();
  expect(ownByBill([noida], { name: "Vijyant Motors", brand: "HP" })).toBeNull();
  expect(ownByBill([noida, picked], { brand: "HP" })).toBeNull();
  // two of one name: the one at the bill's address, else the first
  const other = { id: "d", billName: "LT. VIJYANT MOTORS", billBrand: "HP", billAddress: "MG ROAD PUNE" };
  expect(ownByBill([other, noida], { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC.41 NOIDA" })?.id).toBe("a");
  expect(ownByBill([other, noida], { name: "LT. VIJYANT MOTORS", brand: "HP" })?.id).toBe("d");
});

test("distance between two points", () => {
  // one thousandth of a degree of latitude is about 111 m
  expect(haversineM({ lat: 12.935, lng: 77.625 }, { lat: 12.936, lng: 77.625 })).toBeCloseTo(111.2, 0);
  expect(haversineM({ lat: 12.935, lng: 77.625 }, { lat: 12.935, lng: 77.625 })).toBe(0);
});

test("the rider's own nearest station within 150 m, else none", () => {
  const mine = [{ id: "far", lat: 12.94, lng: 77.625 }, { id: "near", lat: 12.9355, lng: 77.625 }, { id: "nowhere" }];
  expect(nearestOwn(mine, { lat: 12.935, lng: 77.625 })?.id).toBe("near");
  expect(nearestOwn(mine, { lat: 13.5, lng: 77.625 })).toBeNull();
});

test("brands in the forms bills and Google use", () => {
  expect(brandOf("IOCL DEALER")).toBe("Indian Oil");
  expect(brandOf("Hindustan Petroleum Corporation")).toBe("HP");
  expect(brandOf("Jio-bp Mobility Station")).toBe("Jio-bp");
  expect(brandOf("Sri Sai Fuel Station")).toBeUndefined();
});

test("one result nearby is the station", () => {
  expect(pickStation([c("a", "HP Petrol Pump", 40)])?.placeId).toBe("a");
});

test("one result nearby is not the station when it is another oil company's than the bill's", () => {
  expect(pickStation([c("a", "Indian Oil Petrol Pump", 40)], { brand: "HP", name: "LT. VIJYANT MOTORS" })).toBeNull();
  expect(pickStation([c("a", "Hindustan Petroleum Corporation Limited", 40)], { brand: "HP", name: "LT. VIJYANT MOTORS" })?.placeId).toBe("a");
  // no oil company on one side: nothing says it is not
  expect(pickStation([c("a", "Sri Sai Fuel Station", 40)], { brand: "HP" })?.placeId).toBe("a");
  expect(pickStation([c("a", "Indian Oil Petrol Pump", 40)], { name: "Sri Sai Fuel Station" })?.placeId).toBe("a");
});

test("the bill confirms a result by a word of its name or by its address, not by the oil company alone", () => {
  const bill = { brand: "HP", name: "LT. VIJYANT MOTORS", address: "SEC. 41 NOIDA" };
  expect(billConfirms(c("a", "HP Petrol Pump - Vijyant Motors"), bill)).toBe(true);
  expect(billConfirms({ ...c("a", "Hindustan Petroleum Corporation Limited"), address: "Dadri Road, Sector 41, Noida" }, bill)).toBe(true);
  expect(billConfirms({ ...c("a", "HP Petrol Pump"), address: "80 Feet Rd, Koramangala, Bengaluru" }, bill)).toBe(false);
});

test("a bill denies one of the rider's stations by another oil company, or another dealer's name than an earlier bill gave it", () => {
  const mine = { billName: "Sri Sai Fuel Station", billBrand: "Indian Oil", googleName: "Indian Oil Petrol Pump" };
  expect(billDenies(mine, { brand: "HP", name: "LT. VIJYANT MOTORS" })).toBe(true);
  expect(billDenies(mine, { brand: "Indian Oil", name: "Balaji Service Station" })).toBe(true);
  // the same name read a little differently, or a bill that says less
  expect(billDenies(mine, { brand: "Indian Oil", name: "SRI SAI FUELS" })).toBe(false);
  expect(billDenies(mine, { brand: "Indian Oil" })).toBe(false);
  expect(billDenies(mine, {})).toBe(false);
  // a station picked by hand has only Google's name: its oil company counts, its words do not
  expect(billDenies({ googleName: "Shell Whitefield" }, { brand: "HP", name: "Sai Fuels" })).toBe(true);
  expect(billDenies({ googleName: "Shell Whitefield" }, { brand: "Shell", name: "Sri Venkateshwara Enterprises" })).toBe(false);
  expect(billDenies({}, { brand: "HP", name: "Sai Fuels" })).toBe(false);
});

test("several results: the one the bill names, by brand and by name", () => {
  const near = [c("a", "Shell", 30), c("b", "Indian Oil - Sri Sai Fuel Station", 70), c("c", "Indian Oil Petrol Pump", 90)];
  expect(pickStation(near, { brand: "Indian Oil", name: "Sri Sai Fuel Station" })?.placeId).toBe("b");
  expect(pickStation(near, { brand: "Shell" })?.placeId).toBe("a");
  // the bill's brand is not among them: no guess
  expect(pickStation(near, { brand: "Nayara" })).toBeNull();
});

test("several results and no bill: the nearest only when it is very near and clearly nearest", () => {
  expect(pickStation([c("a", "Shell", 25), c("b", "HP", 140)])?.placeId).toBe("a");
  expect(pickStation([c("a", "Shell", 50), c("b", "HP", 70)])).toBeNull();
  expect(pickStation([c("a", "Shell", 90), c("b", "HP", 400)])).toBeNull();
  expect(pickStation([])).toBeNull();
});

test("two stations of the same brand, equally near, with nothing else to go on: no guess", () => {
  expect(pickStation([c("a", "HP Petrol Pump", 60), c("b", "HP Petrol Pump", 60)], { brand: "HP" })).toBeNull();
});

test("a text search result needs the brand and a word of the name", () => {
  const found = [c("a", "Indian Oil - Sri Sai Fuel Station"), c("b", "Indian Oil Petrol Pump")];
  expect(pickByText(found, { brand: "Indian Oil", name: "Sri Sai Fuel Station" })?.placeId).toBe("a");
  expect(pickByText(found, { brand: "Indian Oil" })).toBeNull();
});

test("a text search result under the oil company's name alone is taken by the bill's address", () => {
  // what Google answers for the HP bill of Lt. Vijyant Motors, Sec. 41 Noida
  const hp: Candidate = { placeId: "a", name: "Hindustan Petroleum Corporation Limited", address: "Plot No J/14B Dadri Road, Dsc Sector-40-41 Rd, Sector 41, Noida" };
  const bill = { brand: "HP", name: "LT. VIJYANT MOTORS", address: "SEC. 41 NOIDA" };
  expect(pickByText([hp], bill)?.placeId).toBe("a");
  // the same company in another sector, or with no address on the bill: no guess
  expect(pickByText([{ ...hp, address: "Sector 62, Noida" }], bill)).toBeNull();
  expect(pickByText([hp], { brand: "HP", name: "LT. VIJYANT MOTORS" })).toBeNull();
  // two of them at that address: no guess; one that carries the dealer's name wins over the address
  expect(pickByText([hp, { ...hp, placeId: "b" }], bill)).toBeNull();
  expect(pickByText([hp, c("c", "HP Petrol Pump - Vijyant Motors")], bill)?.placeId).toBe("c");
  // "Limited" is no dealer's name
  expect(pickByText([hp], { brand: "HP", name: "Sai Fuels Limited" })).toBeNull();
});

test("the name shown: the rider's, then Google's, then the bill's", () => {
  expect(stationName({ customName: "Home pump", googleName: "HP Petrol Pump", billName: "Sri Sai" })).toBe("Home pump");
  expect(stationName({ googleName: "Shell Whitefield", billName: "Sri Sai" })).toBe("Shell Whitefield");
  // Google has only the oil company's name: the bill says which station
  expect(stationName({ googleName: "Hindustan Petroleum Corporation Limited", billName: "LT. VIJYANT MOTORS", billBrand: "HP" })).toBe("HP · LT. VIJYANT MOTORS");
  expect(stationName({ googleName: "Hindustan Petroleum Corporation Limited" })).toBe("Hindustan Petroleum Corporation Limited");
  expect(stationName({ billName: "Sri Sai Fuel Station", billBrand: "Indian Oil" })).toBe("Indian Oil · Sri Sai Fuel Station");
  expect(stationName({ billBrand: "Shell" })).toBe("Shell station");
  expect(stationName({})).toBe("Fuel station");
});

test("the station map's name for a station never holds Google's: their terms bar it beside a map that is not theirs", () => {
  expect(stationOwnName({ googleName: "Shell Koramangala" })).toBe("Fuel station");
  expect(stationOwnName({ googleName: "Shell Koramangala", billBrand: "Shell" })).toBe("Shell station");
  expect(stationOwnName({ googleName: "Shell Koramangala", billName: "KRISHNA FUELS", billBrand: "Shell" })).toBe("Shell · KRISHNA FUELS");
  expect(stationOwnName({ googleName: "Shell Koramangala", customName: "Near work" })).toBe("Near work");
});

test("a station with no position is where a fill-up the rider set it on was, if it was located then", () => {
  const s = { _id: "a" }, f = { stationId: "a", stationSetBy: "user", date: "2026-12-01", locatedOn: "2026-12-01T10:00", lat: 12, lng: 77 };
  expect(stationAt({ ...s, lat: 1, lng: 2 }, [f])).toEqual({ lat: 1, lng: 2 });
  expect(stationAt(s, [f])).toEqual({ lat: 12, lng: 77 });
  // another station's, one the server set, and one located days later say nothing of where it is
  expect(stationAt(s, [{ ...f, stationId: "b" }, { ...f, stationSetBy: "auto" }, { ...f, locatedOn: "2026-12-09T10:00" }])).toBeNull();
});
