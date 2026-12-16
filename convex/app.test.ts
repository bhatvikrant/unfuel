/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { SUPERADMIN_EMAIL } from "./lib/admin";
import { READ_MONTHLY_CAP } from "./lib/fuelRead";
import { litresPrinted } from "./lib/mileage";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  delete process.env.GOOGLE_MAPS_API_KEY;
});

function setup() {
  const t = convexTest({ schema, modules });
  rateLimiter.register(t);
  const user = async (email: string, more: { aiEnabled?: boolean } = {}) => {
    const id = await t.run((ctx) => ctx.db.insert("users", { email, ...more }));
    return { id, as: t.withIdentity({ subject: `${id}|session` }) };
  };
  /**
   * A file as an upload leaves it. The real backend records the upload's Content-Type on the file;
   * convex-test does not, so it is written here the way the backend would have.
   */
  const store = async (type: string, bytes = 10) => {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })));
    await t.run((ctx) => ctx.db.patch(storageId as unknown as Id<"fillUps">, { contentType: type } as never));
    return storageId;
  };
  /** A photo as the app uploads it: stored, then claimed by its owner. */
  const photo = async (as: Awaited<ReturnType<typeof user>>["as"], type = "image/webp", bytes = 10) => {
    const storageId = await store(type, bytes);
    expect(await as.mutation(api.files.claim, { storageId })).toBe("ok");
    return storageId;
  };
  return { t, user, photo, store };
}

const typed = { date: "2026-11-01", quantityMilli: 9430, amountMinor: 100_000, fullTank: false };

test("signed out, nothing answers", async () => {
  const { t } = setup();
  await expect(t.query(api.fillUps.list, {})).rejects.toThrow(/signed in/);
  await expect(t.mutation(api.fillUps.createManual, typed)).rejects.toThrow(/signed in/);
  expect(await t.query(api.users.me, {})).toBeNull();
});

test("a typed fill-up gets a vehicle of its own accord, and only its owner sees it", async () => {
  const { user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const id = await a.as.mutation(api.fillUps.createManual, { ...typed, odometerM: 12_000_000 });
  const mine = await a.as.query(api.fillUps.list, {});
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ status: "done", source: "manual", currency: "INR", odometerM: 12_000_000 });
  expect((await a.as.query(api.vehicles.list, {})).map((v) => v.name)).toEqual(["My vehicle"]);

  expect(await b.as.query(api.fillUps.list, {})).toEqual([]);
  expect(await b.as.query(api.fillUps.get, { id })).toBeNull();
  await expect(b.as.mutation(api.fillUps.update, { id, amountMinor: 1 })).rejects.toThrow(/Not found/);
  await expect(b.as.mutation(api.fillUps.remove, { id })).rejects.toThrow(/Not found/);
});

test("a vehicle keeps its shape, colour and plate, and its kind follows its shape", async () => {
  const { user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const id = await a.as.mutation(api.vehicles.create, { name: " Meteor  350 ", kind: "car", fuelType: "petrol", body: "cruiser", color: "#7A1F2B", seatColor: "#5A3A22", plate: " mh 12  ab 1234 ", engineCc: 349, year: 2023 });
  expect((await a.as.query(api.vehicles.list, {}))[0]).toMatchObject({ name: "Meteor 350", kind: "bike", body: "cruiser", color: "#7a1f2b", seatColor: "#5a3a22", plate: "MH 12 AB 1234", engineCc: 349, year: 2023 });

  await a.as.mutation(api.vehicles.update, { id, body: "suv", plate: null, engineCc: null });
  const changed = (await a.as.query(api.vehicles.list, {}))[0];
  expect(changed).toMatchObject({ kind: "car", body: "suv", color: "#7a1f2b", year: 2023 });
  expect(changed.plate).toBeUndefined();
  expect(changed.engineCc).toBeUndefined();

  await expect(a.as.mutation(api.vehicles.update, { id, color: "red" })).rejects.toThrow(/colour/);
  await expect(a.as.mutation(api.vehicles.update, { id, seatColor: "brown" })).rejects.toThrow(/colour/);
  // a seat given back is grey again: nothing is kept for it
  await a.as.mutation(api.vehicles.update, { id, seatColor: null });
  expect((await a.as.query(api.vehicles.list, {}))[0].seatColor).toBeUndefined();
  await expect(a.as.mutation(api.vehicles.update, { id, engineCc: 1.5 })).rejects.toThrow(/engine size/);
  await expect(a.as.mutation(api.vehicles.update, { id, year: 1492 })).rejects.toThrow(/year/);
  await expect(b.as.mutation(api.vehicles.update, { id, body: "sedan" })).rejects.toThrow(/Not found/);
});

test("deleting a vehicle takes its fill-ups with it and leaves the others alone", async () => {
  const { user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const car = await a.as.mutation(api.vehicles.create, { name: "Car", kind: "car", fuelType: "petrol", body: "sedan" });
  const onBike = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike });
  await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: car });
  expect((await a.as.query(api.settings.get, {}))?.currentVehicleId).toBe(car);

  await expect(b.as.mutation(api.vehicles.remove, { id: car })).rejects.toThrow(/Not found/);
  await a.as.mutation(api.vehicles.remove, { id: car });
  expect((await a.as.query(api.vehicles.list, {})).map((v) => v.name)).toEqual(["Bike"]);
  expect((await a.as.query(api.fillUps.list, {})).map((f) => f._id)).toEqual([onBike]);
  // the current vehicle was the one deleted: none is named, and a new fill-up goes to the one left
  expect((await a.as.query(api.settings.get, {}))?.currentVehicleId).toBeNull();
  await a.as.mutation(api.fillUps.createManual, typed);
  expect((await a.as.query(api.fillUps.list, {})).every((f) => f.vehicleId === bike)).toBe(true);
  expect(await a.as.query(api.vehicles.list, {})).toHaveLength(1);
});

test("the only vehicle can be archived: nothing is made in its place, and it can be brought back", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const fill = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike });
  await a.as.mutation(api.vehicles.setArchived, { id: bike, archived: true });
  const all = await a.as.query(api.vehicles.list, {});
  expect(all).toHaveLength(1);
  expect(all[0].deletedAt).toBeDefined();
  expect((await a.as.query(api.settings.get, {}))?.currentVehicleId).toBeNull();
  // its fill-ups stay
  expect((await a.as.query(api.fillUps.list, {})).map((f) => f._id)).toEqual([fill]);
  await a.as.mutation(api.vehicles.setArchived, { id: bike, archived: false });
  expect((await a.as.query(api.vehicles.list, {}))[0].deletedAt).toBeUndefined();
});

test("a fill-up deleted with its vehicle cannot be brought back", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const car = await a.as.mutation(api.vehicles.create, { name: "Car", kind: "car", fuelType: "petrol", body: "sedan" });
  const fill = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: car });
  await a.as.mutation(api.vehicles.remove, { id: car });
  expect((await t.run((ctx) => ctx.db.get(fill)))?.deletedAt).toBeDefined();
  await expect(a.as.mutation(api.fillUps.restore, { id: fill })).rejects.toThrow(/vehicle has been deleted/);
});

test("the placeholder a fill-up makes for itself is set up in place, keeping its fill-ups", async () => {
  const { user } = setup();
  const a = await user("a@x");
  await a.as.mutation(api.fillUps.createManual, typed);
  const [placeholder] = await a.as.query(api.vehicles.list, {});
  expect(placeholder.body).toBeUndefined();
  await a.as.mutation(api.vehicles.update, { id: placeholder._id, name: "My scooter", kind: "scooter", fuelType: "petrol", body: "scooter" });
  expect(await a.as.query(api.vehicles.list, {})).toHaveLength(1);
  expect((await a.as.query(api.fillUps.list, {}))[0].vehicleId).toBe(placeholder._id);
});

test("the same queued fill-up sent twice is one fill-up", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const first = await a.as.mutation(api.fillUps.createManual, { ...typed, clientKey: "op_1" });
  const again = await a.as.mutation(api.fillUps.createManual, { ...typed, clientKey: "op_1" });
  expect(again).toBe(first);
  expect(await a.as.query(api.fillUps.list, {})).toHaveLength(1);
});

test("an odometer must sit between the fill-ups around it", async () => {
  const { user } = setup();
  const a = await user("a@x");
  await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-01", odometerM: 12_000_000 });
  await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-20", odometerM: 12_800_000 });
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-10", odometerM: 11_900_000 })).rejects.toThrow(/already at 12000 km/);
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-10", odometerM: 12_900_000 })).rejects.toThrow(/12800 km at the fill-up after/);
  await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-10", odometerM: 12_400_000 });
  expect(await a.as.query(api.fillUps.list, {})).toHaveLength(3);
});

test("numbers that are not numbers are refused", async () => {
  const { user } = setup();
  const a = await user("a@x");
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, amountMinor: 0 })).rejects.toThrow(/amount/);
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, quantityMilli: 1.5 })).rejects.toThrow(/quantity/);
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-02-31" })).rejects.toThrow(/date/);
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, lat: 200, lng: 0 })).rejects.toThrow(/location/);
});

test("only an optimised image can be claimed, and only its owner may use it", async () => {
  const { t, user, photo, store } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const pdf = await store("application/pdf");
  // refused and gone: the delete is not rolled back by an error
  expect(await a.as.mutation(api.files.claim, { storageId: pdf })).toBe("refused");
  expect(await t.run((ctx) => ctx.db.system.get("_storage", pdf))).toBeNull();
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [pdf] })).rejects.toThrow(/not yours/);
  const huge = await store("image/webp", 2 * 1024 * 1024 + 1);
  expect(await a.as.mutation(api.files.claim, { storageId: huge })).toBe("refused");
  expect(await t.run((ctx) => ctx.db.system.get("_storage", huge))).toBeNull();

  const mine = await photo(a.as);
  await expect(b.as.mutation(api.files.claim, { storageId: mine })).rejects.toThrow(/someone else/);
  await expect(b.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [mine] })).rejects.toThrow(/not yours/);
  const unclaimed = await store("image/webp");
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [unclaimed] })).rejects.toThrow(/not yours/);
  const id = await a.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [mine], source: "device" });
  expect((await a.as.query(api.fillUps.get, { id }))?.source).toBe("device");
});

test("uploads nobody claimed are swept after a day; claimed ones stay", async () => {
  vi.useFakeTimers();
  const { t, user, photo, store } = setup();
  const a = await user("a@x");
  const kept = await photo(a.as);
  const stray = await store("image/webp");
  vi.advanceTimersByTime(25 * 60 * 60 * 1000);
  await t.mutation(internal.files.sweepUnclaimed, {});
  expect(await t.run((ctx) => ctx.db.system.get("_storage", stray))).toBeNull();
  expect(await t.run((ctx) => ctx.db.system.get("_storage", kept))).not.toBeNull();
  vi.useRealTimers();
});

test("AI is off until the superadmin turns it on: photos are kept, and nothing is read", async () => {
  const { t, user, photo } = setup();
  const plain = await user("rider@x");
  expect((await plain.as.query(api.users.me, {}))?.ai).toBe(false);
  const id = await plain.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(plain.as)] });
  const f = await plain.as.query(api.fillUps.get, { id });
  expect(f).toMatchObject({ status: "review", read: { issues: ["aiOff"] } });
  expect(f?.photoIds).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(0);
  await expect(plain.as.mutation(api.fillUps.retryRead, { id })).rejects.toThrow(/not on/);
});

test("the superadmin and accounts switched on get their photos read", async () => {
  const { t, user, photo } = setup();
  const admin = await user(SUPERADMIN_EMAIL), rider = await user("rider@x");
  expect((await admin.as.query(api.users.me, {}))).toMatchObject({ ai: true, superadmin: true });
  await admin.as.mutation(api.admin.setAi, { userIds: [rider.id], on: true });
  expect((await rider.as.query(api.users.me, {}))).toMatchObject({ ai: true, superadmin: false });
  const id = await rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(rider.as)] });
  expect((await rider.as.query(api.fillUps.get, { id }))?.status).toBe("reading");
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  expect(scheduled.map((s) => s.name)).toEqual(["ai:readFillUp"]);
});

test("with no API key on the deployment nobody has AI", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const { user } = setup();
  const admin = await user(SUPERADMIN_EMAIL);
  expect((await admin.as.query(api.users.me, {}))?.ai).toBe(false);
});

test("a read is counted before it is made, once per fill-up, up to the month's cap", async () => {
  const { t, user } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const fill = () => rider.as.mutation(api.fillUps.createManual, typed);
  const claim = (fillUpId: Id<"fillUps">) => t.mutation(internal.usage.claimAi, { userId: rider.id, fillUpId, model: "claude-haiku-5-5", cap: READ_MONTHLY_CAP });
  const first = await fill();
  const row = await claim(first);
  expect(row).not.toBeNull();
  // a retry of the same fill-up reuses its row
  expect(await claim(first)).toBe(row);
  for (let i = 1; i < READ_MONTHLY_CAP; i++) expect(await claim(await fill())).not.toBeNull();
  expect(await claim(await fill())).toBeNull();
  expect(await t.run((ctx) => ctx.db.query("aiReads").collect())).toHaveLength(READ_MONTHLY_CAP);
});

test("a read's tokens are priced and added up across retries", async () => {
  const { t, user } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const fillUpId = await rider.as.mutation(api.fillUps.createManual, typed);
  const readId = (await t.mutation(internal.usage.claimAi, { userId: rider.id, fillUpId, model: "claude-haiku-5-5", cap: 60 }))!;
  const tokens = { input: 2000, output: 1000, cacheWrite: 0, cacheRead: 0 };
  await t.mutation(internal.usage.recordAi, { readId, model: "claude-haiku-5-5", outcome: "error", issues: ["error"], kinds: {}, tokens: { ...tokens, input: 0, output: 0 }, latencyMs: 500 });
  await t.mutation(internal.usage.recordAi, { readId, model: "claude-haiku-5-5", outcome: "saved", issues: [], kinds: { bill: 1, odometer: 1 }, tokens, latencyMs: 1500 });
  const row = await t.run((ctx) => ctx.db.get(readId));
  expect(row).toMatchObject({ attempts: 2, outcome: "saved", inputTokens: 2000, outputTokens: 1000, latencyMs: 2000, kinds: { bill: 1, odometer: 1 } });
  // 2,000 in at $0.10 and 1,000 out at $0.50 per million
  expect(row!.costUsd).toBeCloseTo(0.0007, 10);
});

test("a clean read saves the fill-up; one with issues waits; neither overwrites what the rider typed meanwhile", async () => {
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const make = async () => rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(rider.as)] });
  const read = { kinds: { bill: 1, odometer: 1 }, printed: { amount: "1000" } };

  const clean = await make();
  expect(await t.mutation(internal.fillUps.applyRead, { fillUpId: clean, ...read, issues: [], fields: { amountMinor: 100_000, quantityMilli: 9430, odometerM: 12_410_000, date: "2026-10-30", stationName: "Sri Sai Fuel Station", stationBrand: "Indian Oil" } })).toBe("done");
  expect(await rider.as.query(api.fillUps.get, { id: clean })).toMatchObject({ status: "done", amountMinor: 100_000, date: "2026-10-30", billStation: { name: "Sri Sai Fuel Station", brand: "Indian Oil" } });

  const unsure = await make();
  expect(await t.mutation(internal.fillUps.applyRead, { fillUpId: unsure, ...read, issues: ["mismatch"], fields: {} })).toBe("review");
  expect((await rider.as.query(api.fillUps.get, { id: unsure }))?.read?.issues).toEqual(["mismatch"]);

  const typedFirst = await make();
  await rider.as.mutation(api.fillUps.update, { id: typedFirst, amountMinor: 50_000, quantityMilli: 4700 });
  expect(await t.mutation(internal.fillUps.applyRead, { fillUpId: typedFirst, ...read, issues: [], fields: { amountMinor: 100_000, quantityMilli: 9430 } })).toBeNull();
  expect((await rider.as.query(api.fillUps.get, { id: typedFirst }))?.amountMinor).toBe(50_000);
});

test("Claude's answer is checked against the bill's own day and vehicle, and a bill already added is not saved again", async () => {
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const bike = await rider.as.mutation(api.vehicles.create, { name: "Meteor", kind: "bike", body: "cruiser", fuelType: "petrol", plate: "UP16 AB 1234" });
  const car = await rider.as.mutation(api.vehicles.create, { name: "City", kind: "car", body: "sedan", fuelType: "petrol", plate: "DL 3C AB 9876" });
  // the bike's log already runs past the old bill being added: 3,500 km before it, 9,000 km after
  await rider.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike, date: "2025-04-20", odometerM: 3_500_000 });
  await rider.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike, date: "2026-11-20", odometerM: 9_000_000 });
  const hp = {
    photos: ["bill", "odometer"], amount: 880.39, quantity: 9.28, quantityUnit: "l", unitPrice: 94.87, currency: null, date: "2025-05-18", time: "12:42",
    product: "PETROL", fuel: "petrol", stationName: "LT.VIJYANT MOTORS", stationBrand: "Hindustan Petroleum", stationAddress: "SEC.41 NOIDA", vehicleNumber: "UP16AB1234", odometer: 3804.4, odometerUnit: "km",
  };
  // added on the car, with the date the photo itself carried
  const make = async () => rider.as.mutation(api.fillUps.createFromPhotos, { vehicleId: car, date: "2025-05-18", time: "12:44", photoIds: [await photo(rider.as)] });
  const apply = (fillUpId: Id<"fillUps">, answer: unknown) => t.mutation(internal.fillUps.applyAnswer, { fillUpId, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify(answer) });

  const first = await make();
  expect(await apply(first, hp)).toEqual({ status: "done", issues: [], kinds: { bill: 1, odometer: 1 } });
  expect(await rider.as.query(api.fillUps.get, { id: first })).toMatchObject({
    status: "done", vehicleId: bike, date: "2025-05-18", time: "12:42", amountMinor: 88_039, quantityMilli: 9280, odometerM: 3_804_400,
    billStation: { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" },
  });

  // the same photos again
  const again = await make();
  expect(await apply(again, hp)).toMatchObject({ status: "review", issues: ["duplicate"] });

  // no vehicle number on the bill: it stays on the vehicle it was added to, whose log it does not clash with
  const plain = await make();
  expect(await apply(plain, { ...hp, vehicleNumber: null })).toMatchObject({ status: "done" });
  expect((await rider.as.query(api.fillUps.get, { id: plain }))?.vehicleId).toBe(car);

  // an answer that is not one leaves the fill-up to be typed
  const cut = await make();
  expect(await t.mutation(internal.fillUps.applyAnswer, { fillUpId: cut, model: "claude-haiku-5-5", today: "2026-11-29", answer: "" })).toMatchObject({ status: "review", issues: ["unreadable"] });
});

test("a fill-up's litres are its read's, by AI or on the device, until the rider types others over them, before saving or after", async () => {
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  /** What the screens are told of a fill-up's litres (src/lib/fuel.tsx): the price rule counts printed ones to a pump's two decimals. */
  const printed = async (id: Id<"fillUps">) => litresPrinted((await rider.as.query(api.fillUps.list, {})).find((f) => f._id === id)!);

  // by AI: ₹200 for 1.90 L, which the answer carries as the number 1.9
  const byAi = await rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-29", photoIds: [await photo(rider.as)] });
  const answer = { photos: ["bill"], amount: 200, quantity: 1.9, quantityUnit: "l", unitPrice: 105.26, currency: null, date: "2026-11-29", time: null, fuel: "petrol" };
  expect(await t.mutation(internal.fillUps.applyAnswer, { fillUpId: byAi, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify(answer) })).toMatchObject({ status: "done" });
  expect(await rider.as.query(api.fillUps.get, { id: byAi })).toMatchObject({ source: "photo", quantityMilli: 1900, read: { printed: { quantity: "1.9" } } });
  expect(await printed(byAi)).toBe(true);
  // its page saves every field again: nothing was changed, so they are still the read's
  await rider.as.mutation(api.fillUps.update, { id: byAi, amountMinor: 20_000, quantityMilli: 1900, note: "Highway" });
  expect(await printed(byAi)).toBe(true);
  await rider.as.mutation(api.fillUps.update, { id: byAi, quantityMilli: 2000 });
  expect(await printed(byAi)).toBe(false);
  // litres AI worked out from the amount and the price were not on the bill
  const worked = await rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-27", photoIds: [await photo(rider.as)] });
  expect(await t.mutation(internal.fillUps.applyAnswer, { fillUpId: worked, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify({ ...answer, quantity: null, date: "2026-11-27" }) })).toMatchObject({ status: "done" });
  expect(await rider.as.query(api.fillUps.get, { id: worked })).toMatchObject({ quantityMilli: 1900 });
  expect(await printed(worked)).toBe(false);

  // on the device (src/pages/Add.tsx): the read saw 1.94 L. Saved as read; or with 1.9 typed over it before saving; or rounded on its page afterwards
  const device = async (date: string, quantityMilli: number) => rider.as.mutation(api.fillUps.createManual, { ...typed, date, amountMinor: 20_000, quantityMilli, source: "device", photoIds: [await photo(rider.as)], printed: { amountMinor: "20000", quantityMilli: "1940", date } });
  const asRead = await device("2026-11-20", 1940);
  expect(await printed(asRead)).toBe(true);
  expect(await printed(await device("2026-11-21", 1900))).toBe(false);
  await rider.as.mutation(api.fillUps.update, { id: asRead, quantityMilli: 1900 });
  expect(await printed(asRead)).toBe(false);
  // and a typed fill-up never is
  expect(await printed(await rider.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-22", quantityMilli: 1900 }))).toBe(false);
});

test("the first bill sets the account's currency; a later bill in another does not, and waits for a look in its own", async () => {
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const make = async () => rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(rider.as)] });
  const apply = (fillUpId: Id<"fillUps">, currency: string) => t.mutation(internal.fillUps.applyRead, { fillUpId, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 5000, quantityMilli: 12_000, currency } });
  const first = await make();
  expect(await apply(first, "USD")).toBe("done");
  expect((await rider.as.query(api.settings.get, {})).currency).toBe("USD");
  expect((await rider.as.query(api.fillUps.get, { id: first }))?.currency).toBe("USD");
  const second = await make();
  expect(await apply(second, "EUR")).toBe("review");
  expect((await rider.as.query(api.settings.get, {})).currency).toBe("USD");
  expect(await rider.as.query(api.fillUps.get, { id: second })).toMatchObject({ status: "review", amountMinor: 5000, currency: "EUR", read: { issues: ["currency"] } });
});

test("a rider who has said which currency they pay in keeps it: their first bill in another waits for a look in its own", async () => {
  const { t, user, photo } = setup();
  const bill = async (r: Awaited<ReturnType<typeof user>>, currency: string) => {
    const fillUpId = await r.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(r.as)] });
    const status = await t.mutation(internal.fillUps.applyRead, { fillUpId, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 5000, quantityMilli: 12_000, currency } });
    return { status, stored: (await r.as.query(api.fillUps.get, { id: fillUpId }))! };
  };
  // at the question a first vehicle ends on, and under More: either is the rider's own word
  const asked = await user("asked@x", { aiEnabled: true });
  await asked.as.mutation(api.settings.chooseCurrency, { currency: "KWD" });
  const more = await user("more@x", { aiEnabled: true });
  await more.as.mutation(api.settings.update, { currency: "JPY" });
  for (const [r, own] of [[asked, "KWD"], [more, "JPY"]] as const) {
    // the account has no fill-up yet, and its first bill is in dollars: the account does not move, and the bill is not saved unasked
    const first = await bill(r, "USD");
    expect(first.status, own).toBe("review");
    expect(first.stored, own).toMatchObject({ status: "review", amountMinor: 5000, currency: "USD", read: { issues: ["currency"] } });
    expect(await r.as.query(api.settings.get, {}), own).toMatchObject({ currency: own, currencyChosen: true });
    // a bill in the currency they chose is saved as any clean read is
    const second = await bill(r, own);
    expect(second.status, own).toBe("done");
    expect(second.stored.currency, own).toBe(own);
  }
});

test("a bill in another currency is kept in its own, never as an amount of the rider's, and waits for the rider to confirm it", async () => {
  vi.useFakeTimers(); // no read is made behind the test: each answer is handed over below
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  await rider.as.mutation(api.fillUps.createManual, typed);
  const bill = {
    photos: ["bill"], amount: 1500, quantity: 9.43, quantityUnit: "l", unitPrice: 159.07, currency: "JPY", date: "2026-11-28", time: "18:42",
    product: "REGULAR", fuel: "petrol", stationName: "ENEOS", stationBrand: null, stationAddress: null, vehicleNumber: null, odometer: null, odometerUnit: null,
  };
  const answer = (fillUpId: Id<"fillUps">, a: unknown) => t.mutation(internal.fillUps.applyAnswer, { fillUpId, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify(a) });
  const read = async (a: unknown) => {
    const id = await rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-28", time: "18:44", photoIds: [await photo(rider.as)] });
    return { id, result: await answer(id, a), stored: (await rider.as.query(api.fillUps.get, { id }))! };
  };

  // ¥1,500 for a rider in rupees who has a fill-up already: 1500 yen, not 1500 paise, and not saved unasked
  const yen = await read(bill);
  expect(yen.result).toMatchObject({ status: "review", issues: ["currency"] });
  expect(yen.stored).toMatchObject({ status: "review", amountMinor: 1500, quantityMilli: 9430, currency: "JPY", read: { issues: ["currency"] } });
  expect((await rider.as.query(api.settings.get, {})).currency).toBe("INR");
  // read again, it is compared with the rider's currency once more, not with the yen the fill-up now carries
  await rider.as.mutation(api.fillUps.retryRead, { id: yen.id });
  expect(await answer(yen.id, bill)).toMatchObject({ status: "review", issues: ["currency"] });
  // saved as it stands, it is a fill-up of ¥1,500
  await rider.as.mutation(api.fillUps.update, { id: yen.id });
  expect(await rider.as.query(api.fillUps.get, { id: yen.id })).toMatchObject({ status: "done", amountMinor: 1500, currency: "JPY" });

  // the same photos again are the same bill; the same figures in rupees (₹15.00 for 9.43 L) are another
  expect((await read(bill)).result).toMatchObject({ status: "review", issues: ["duplicate", "currency"] });
  expect((await read({ ...bill, amount: 15, unitPrice: 1.59, currency: null })).stored).toMatchObject({ status: "done", amountMinor: 1500, currency: "INR" });

  // dinars have three decimals
  expect((await read({ ...bill, amount: 12.5, quantity: 40, unitPrice: 0.3125, currency: "KWD", date: "2026-11-27" })).stored).toMatchObject({ status: "review", amountMinor: 12_500, currency: "KWD" });
  // a bill that names no currency, or one the app does not know, is in the rider's
  expect((await read({ ...bill, amount: 1000, quantity: 9.5, unitPrice: 105.26, currency: null, date: "2026-11-26" })).stored).toMatchObject({ status: "done", amountMinor: 100_000, currency: "INR" });
  expect((await read({ ...bill, amount: 1000, quantity: 9.6, unitPrice: 104.17, currency: "XYZ", date: "2026-11-25" })).stored).toMatchObject({ status: "done", amountMinor: 100_000, currency: "INR" });

  // once the rider is in yen, a rupee bill is the one in another currency, and a yen bill is saved without asking
  await rider.as.mutation(api.settings.update, { currency: "JPY" });
  expect((await read({ ...bill, amount: 1000, quantity: 9.7, unitPrice: 103.09, currency: "INR", date: "2026-11-24" })).stored).toMatchObject({ status: "review", amountMinor: 100_000, currency: "INR", read: { issues: ["currency"] } });
  expect((await read({ ...bill, quantity: 9.44, date: "2026-11-23" })).stored).toMatchObject({ status: "done", amountMinor: 1500, currency: "JPY" });
  vi.useRealTimers();
});

test("a typed fill-up is kept in the currency it was typed in, whatever the account's is by the time the server takes it", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const stored = async (id: Id<"fillUps">) => { const f = await a.as.query(api.fillUps.get, { id }); return [f?.amountMinor, f?.currency]; };
  // typed with no connection as ¥1,500; the account is moved to rupees on another device before the fill-up arrives.
  // Without its currency it was given the account's: 1500 INR, which is ₹15.00
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  await a.as.mutation(api.settings.update, { currency: "INR" });
  expect(await stored(await a.as.mutation(api.fillUps.createManual, { ...typed, amountMinor: 1500, currency: "JPY", clientKey: "op_1" }))).toEqual([1500, "JPY"]);
  // the account stays where the rider put it
  expect((await a.as.query(api.settings.get, {})).currency).toBe("INR");
  // dinars have three decimals: KWD 12.500 is not ₹125.00
  expect(await stored(await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-02", amountMinor: 12_500, currency: "KWD" }))).toEqual([12_500, "KWD"]);
  // a copy of the app that does not say which currency means the account's
  expect(await stored(await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-03" }))).toEqual([100_000, "INR"]);
  await expect(a.as.mutation(api.fillUps.createManual, { ...typed, currency: "XYZ" })).rejects.toThrow(/currency/);
  // an account whose own currency the app does not list (its first bill set it, before bills were checked) still saves in it
  const b = await user("b@x");
  await b.as.mutation(api.settings.update, {});
  await t.run(async (ctx) => { const s = await ctx.db.query("settings").withIndex("by_userId", (q) => q.eq("userId", b.id)).unique(); await ctx.db.patch("settings", s!._id, { currency: "XYZ" }); });
  const odd = await b.as.mutation(api.fillUps.createManual, { ...typed, currency: "XYZ" });
  await b.as.mutation(api.fillUps.update, { id: odd, amountMinor: 120_000, currency: "XYZ" });
  expect(await b.as.query(api.fillUps.get, { id: odd })).toMatchObject({ amountMinor: 120_000, currency: "XYZ" });
});

test("an amount typed in an edit is kept in the currency its form showed, though the fill-up's own has changed since", async () => {
  vi.useFakeTimers(); // no read is made behind the test
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const get = (id: Id<"fillUps">) => rider.as.query(api.fillUps.get, { id });
  const make = async (date: string) => rider.as.mutation(api.fillUps.createFromPhotos, { date, photoIds: [await photo(rider.as)] });

  // photos added with no connection while the rider was in yen, the numbers typed by hand while they waited ("Amount (¥)");
  // the account is in rupees by the time both arrive, so the fill-up is made in rupees. The edit made it 1500 INR
  const waited = await make("2026-11-10");
  expect(await get(waited)).toMatchObject({ status: "reading", currency: "INR" });
  await rider.as.mutation(api.fillUps.update, { id: waited, amountMinor: 1500, quantityMilli: 9430, currency: "JPY" });
  expect(await get(waited)).toMatchObject({ status: "done", amountMinor: 1500, currency: "JPY" });

  // a read gives a fill-up its bill's currency while an edit typed under the old one waits: ₹1,000.00 was made ¥100,000
  const read = await make("2026-11-28");
  await t.mutation(internal.fillUps.applyRead, { fillUpId: read, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 1500, quantityMilli: 9430, currency: "JPY" } });
  expect(await get(read)).toMatchObject({ status: "review", amountMinor: 1500, currency: "JPY" });
  await rider.as.mutation(api.fillUps.update, { id: read, amountMinor: 100_000, quantityMilli: 9500, currency: "INR" });
  expect(await get(read)).toMatchObject({ status: "done", amountMinor: 100_000, currency: "INR" });

  // an edit that types no amount leaves the currency alone, and so does a copy of the app that does not say which it typed in
  await rider.as.mutation(api.fillUps.update, { id: waited, note: "highway", currency: "INR" });
  await rider.as.mutation(api.fillUps.update, { id: waited, amountMinor: 1600 });
  expect(await get(waited)).toMatchObject({ amountMinor: 1600, currency: "JPY", note: "highway" });
  await expect(rider.as.mutation(api.fillUps.update, { id: waited, amountMinor: 1600, currency: "XYZ" })).rejects.toThrow(/currency/);
  vi.useRealTimers();
});

test("style choices are kept with the account, start as the stock look, and take only short keys", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const b = await user("b@x");
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ theme: "system", accent: "neutral", tint: "plain", pattern: "none", corners: "soft", trueBlack: false });
  await a.as.mutation(api.settings.update, { theme: "dark", accent: "blue", tint: "sage", pattern: "dots", corners: "round", trueBlack: true });
  // one choice changed leaves the others as they were
  await a.as.mutation(api.settings.update, { accent: "green" });
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ theme: "dark", accent: "green", tint: "sage", pattern: "dots", corners: "round", trueBlack: true, currency: "INR" });
  expect((await b.as.query(api.settings.get, {})).accent).toBe("neutral");
  for (const bad of ["", "Blue", "url(x)", "a".repeat(21)]) await expect(a.as.mutation(api.settings.update, { pattern: bad })).rejects.toThrow(/style/);
  expect((await a.as.query(api.settings.get, {})).pattern).toBe("dots");
});

test("an account is in rupees until the rider says which currency they pay in, and the first answer is the one that counts", async () => {
  const { user } = setup();
  const a = await user("a@x");
  // nobody has asked yet: rupees, and not chosen, with or without a settings row behind the answer
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ currency: "INR", currencyChosen: false });
  const bike = await a.as.mutation(api.vehicles.create, { name: "Activa", kind: "scooter", fuelType: "petrol" });
  await a.as.mutation(api.settings.update, { theme: "dark", fullTankDefault: true });
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ currency: "INR", currencyChosen: false, currentVehicleId: bike });
  // the answer to the question, and what is typed after it is in that currency, three decimals and all
  await a.as.mutation(api.settings.chooseCurrency, { currency: "KWD" });
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ currency: "KWD", currencyChosen: true, theme: "dark" });
  const fill = await a.as.mutation(api.fillUps.createManual, { ...typed, amountMinor: 1200, vehicleId: bike });
  expect((await a.as.query(api.fillUps.get, { id: fill }))?.currency).toBe("KWD");
  // a second answer, from a device that had not heard of the first, changes nothing: More is where a currency is changed
  await a.as.mutation(api.settings.chooseCurrency, { currency: "JPY" });
  expect((await a.as.query(api.settings.get, {})).currency).toBe("KWD");
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ currency: "JPY", currencyChosen: true });

  // a currency the app does not offer is refused, and leaves the account as it was
  const b = await user("b@x");
  await expect(b.as.mutation(api.settings.chooseCurrency, { currency: "XXX" })).rejects.toThrow(/currency/);
  await expect(b.as.mutation(api.settings.update, { currency: "XXX" })).rejects.toThrow(/currency/);
  expect(await b.as.query(api.settings.get, {})).toMatchObject({ currency: "INR", currencyChosen: false });
  // a currency picked under More is an answer too, the rupees the account already had included
  await b.as.mutation(api.settings.update, { currency: "INR" });
  expect(await b.as.query(api.settings.get, {})).toMatchObject({ currency: "INR", currencyChosen: true });
});

test("an answer to the currency question that arrives after an amount was typed changes nothing", async () => {
  const { user } = setup();
  // each rider was never asked, and holds one amount in the rupees they were handed: a fill-up, an upkeep entry, a budget
  const held: Record<string, (as: Awaited<ReturnType<typeof user>>["as"], vehicleId: Id<"vehicles">) => Promise<unknown>> = {
    "fill-up": (as, vehicleId) => as.mutation(api.fillUps.createManual, { ...typed, vehicleId }),
    upkeep: (as, vehicleId) => as.mutation(api.upkeep.create, { vehicleId, kind: "service", date: "2026-11-12", amountMinor: 180_000 }),
    budget: (as, id) => as.mutation(api.vehicles.update, { id, budgetMinor: 300_000 }),
  };
  for (const [what, hold] of Object.entries(held)) {
    const r = await user(`${what}@x`);
    const bike = await r.as.mutation(api.vehicles.create, { name: "Activa", kind: "scooter", fuelType: "petrol" });
    await hold(r.as, bike);
    // the answer of a device that was offline while the amount was typed on another
    await r.as.mutation(api.settings.chooseCurrency, { currency: "JPY" });
    expect(await r.as.query(api.settings.get, {}), what).toMatchObject({ currency: "INR", currencyChosen: false });
  }
  // rows that hold no amount do not count: a fill-up deleted, an upkeep entry kept for its reminder alone
  const r = await user("empty@x");
  const bike = await r.as.mutation(api.vehicles.create, { name: "Activa", kind: "scooter", fuelType: "petrol" });
  await r.as.mutation(api.fillUps.remove, { id: await r.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike }) });
  await r.as.mutation(api.upkeep.create, { vehicleId: bike, kind: "insurance", date: "2026-11-12", nextDate: "2027-11-12" });
  await r.as.mutation(api.settings.chooseCurrency, { currency: "JPY" });
  expect(await r.as.query(api.settings.get, {})).toMatchObject({ currency: "JPY", currencyChosen: true });
});

test("what a rider changes after an AI read is recorded by field name", async () => {
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const id = await rider.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-01", photoIds: [await photo(rider.as)] });
  const readId = (await t.mutation(internal.usage.claimAi, { userId: rider.id, fillUpId: id, model: "claude-haiku-5-5", cap: 60 }))!;
  await t.mutation(internal.fillUps.applyRead, { fillUpId: id, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 100_000, quantityMilli: 9430, odometerM: 12_410_000 } });
  await rider.as.mutation(api.fillUps.update, { id, odometerM: 12_470_000, note: "highway" });
  expect((await t.run((ctx) => ctx.db.get(readId)))?.corrected).toEqual(["odometerM"]);
});

test("delete and undo", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const id = await a.as.mutation(api.fillUps.createManual, typed);
  await a.as.mutation(api.fillUps.remove, { id });
  expect(await a.as.query(api.fillUps.list, {})).toEqual([]);
  await a.as.mutation(api.fillUps.restore, { id });
  expect(await a.as.query(api.fillUps.list, {})).toHaveLength(1);
});

test("a deleted fill-up and its photos are removed for good after 30 days, not before", async () => {
  vi.useFakeTimers();
  const { t, user, photo } = setup();
  const a = await user("a@x");
  const p = await photo(a.as);
  const id = await a.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [p] });
  const kept = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-02", photoIds: [await photo(a.as)] });
  await a.as.mutation(api.fillUps.remove, { id });
  vi.advanceTimersByTime(29 * 24 * 60 * 60 * 1000);
  await t.mutation(internal.fillUps.purgeDeleted, {});
  expect(await t.run((ctx) => ctx.db.get(id))).not.toBeNull();
  vi.advanceTimersByTime(2 * 24 * 60 * 60 * 1000);
  await t.mutation(internal.fillUps.purgeDeleted, {});
  expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
  expect(await t.run((ctx) => ctx.db.system.get("_storage", p))).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(kept))).not.toBeNull();
  expect(await t.run((ctx) => ctx.db.system.query("_storage").collect())).toHaveLength(1);
  vi.useRealTimers();
});

test("a station the rider chose is never replaced by detection; one Google place is one station", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const place = { placeId: "ChIJabcdefghijkl", name: "HP Petrol Pump", address: "Koramangala" };
  const one = await a.as.mutation(api.fillUps.createManual, { ...typed, lat: 12.935, lng: 77.625 });
  const two = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-05", lat: 12.9351, lng: 77.625 });
  const s1 = await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: one, by: "auto", place });
  const s2 = await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: two, by: "auto", place });
  expect(s2).toBe(s1);
  const stations = await a.as.query(api.stations.list, {});
  expect(stations).toHaveLength(1);
  // the station sits where the rider was, not where Google says the place is
  expect(stations[0]).toMatchObject({ placeId: place.placeId, googleName: "HP Petrol Pump", lat: 12.935, lng: 77.625 });

  const mine = await a.as.mutation(api.stations.chooseCustom, { fillUpId: one, name: "Uncle's pump" });
  expect(await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: one, by: "auto", place })).toBeNull();
  expect((await a.as.query(api.fillUps.get, { id: one }))?.stationId).toBe(mine);
  // cleared by the rider: detection leaves it empty
  await a.as.mutation(api.fillUps.update, { id: one, stationId: null });
  expect(await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: one, by: "auto", place })).toBeNull();
});

test("a bill waiting for a look gets its station too, by the bill's address where Google has only the oil company's name", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user, photo } = setup();
  const a = await user("a@x", { aiEnabled: true });
  const asked: string[] = [];
  // what Google answers for this bill
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(`${url} ${String(init.body)}`);
    return Response.json({ places: [{ id: "ChIJ-53yke7lDDkRSDq2bj4qH7U", displayName: { text: "Hindustan Petroleum Corporation Limited" }, shortFormattedAddress: "Plot No J/14B Dadri Road, Dsc Sector-40-41 Rd, Sector 41, Noida" }] });
  });
  const id = await a.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-29", photoIds: [await photo(a.as)] });
  const answer = {
    photos: ["bill", "odometer"], amount: 880.39, quantity: 9.28, quantityUnit: "l", unitPrice: 94.87, currency: null, date: "2025-05-18", time: "12:42",
    product: "PETROL", fuel: "petrol", stationName: "LT. VIJYANT MOTORS", stationBrand: "HP", stationAddress: "SEC.41 NOIDA", vehicleNumber: null, odometer: 3804.4, odometerUnit: "km",
  };
  // an old bill added today: its date is the rider's to confirm
  expect(await t.mutation(internal.fillUps.applyAnswer, { fillUpId: id, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify(answer) })).toMatchObject({ status: "review", issues: ["date"] });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain("places:searchText");
  expect(asked[0]).toContain("HP LT. VIJYANT MOTORS SEC. 41 NOIDA");
  const f = await a.as.query(api.fillUps.get, { id });
  expect(f).toMatchObject({ status: "review", stationSetBy: "auto" });
  expect(await a.as.query(api.stations.list, {})).toMatchObject([{ _id: f!.stationId, placeId: "ChIJ-53yke7lDDkRSDq2bj4qH7U", googleName: "Hindustan Petroleum Corporation Limited", billName: "LT. VIJYANT MOTORS", billBrand: "HP" }]);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a location that is not the station's: the bill's name and address find the station, and the location is not kept as its position", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user } = setup();
  const a = await user("a@x");
  const noida = { id: "ChIJ-53yke7lDDkRSDq2bj4qH7U", displayName: { text: "Hindustan Petroleum Corporation Limited" }, shortFormattedAddress: "Plot No J/14B Dadri Road, Dsc Sector-40-41 Rd, Sector 41, Noida", location: { latitude: 28.5665, longitude: 77.3585 } };
  const home = { id: "ChIJhomehomehomehome", displayName: { text: "HP Petrol Pump" }, shortFormattedAddress: "80 Feet Rd, Koramangala, Bengaluru", location: { latitude: 12.9352, longitude: 77.625 } };
  let near = [home];
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url.split(":").pop()!); return Response.json({ places: url.endsWith("searchNearby") ? near : [noida] }); });
  const bill = { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" };

  // an old bill added from home, where the one station nearby is of the same oil company
  const old = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2025-05-18", lat: 12.935, lng: 77.625, billStation: bill });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(asked).toEqual(["searchNearby", "searchText"]);
  const [station] = await a.as.query(api.stations.list, {});
  expect((await a.as.query(api.fillUps.get, { id: old }))?.stationId).toBe(station._id);
  expect(station).toMatchObject({ placeId: noida.id, billName: "LT. VIJYANT MOTORS" });
  expect(station.lat).toBeUndefined();

  // the same bill photographed at the pump: the result nearby is at the bill's address, so the text is not asked, and the rider's fix is the station's position
  near = [noida];
  asked.length = 0;
  const there = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2025-06-02", lat: 28.5664, lng: 77.3584, billStation: bill });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(asked).toEqual(["searchNearby"]);
  expect((await a.as.query(api.fillUps.get, { id: there }))?.stationId).toBe(station._id);
  expect(await a.as.query(api.stations.list, {})).toMatchObject([{ _id: station._id, lat: 28.5664, lng: 77.3584 }]);

  // nothing nearby the bill confirms and nothing clear by its text either: the result nearby stands, as before
  near = [home];
  vi.stubGlobal("fetch", async (url: string) => Response.json({ places: url.endsWith("searchNearby") ? near : [] }));
  const unsure = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2025-07-01", lat: 12.935, lng: 77.625, billStation: { name: "Sai Fuels", brand: "HP" } });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const got = (await a.as.query(api.stations.list, {})).find((s) => s.placeId === home.id);
  expect(got).toMatchObject({ lat: 12.935, lng: 77.625 });
  expect((await a.as.query(api.fillUps.get, { id: unsure }))?.stationId).toBe(got!._id);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the rider's own station nearby is taken with no call to Google, unless the bill plainly names another", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user } = setup();
  const a = await user("a@x");
  const place = (id: string, name: string, address: string) => ({ id, displayName: { text: name }, shortFormattedAddress: address });
  const home = place("ChIJhomehomehomehome", "Indian Oil Petrol Pump", "80 Feet Rd, Koramangala, Bengaluru");
  const noida = place("ChIJ-53yke7lDDkRSDq2bj4qH7U", "Hindustan Petroleum Corporation Limited", "Plot No J/14B Dadri Road, Dsc Sector-40-41 Rd, Sector 41, Noida");
  const balaji = place("ChIJbalajibalajibalaji", "Indian Oil - Balaji Service Station", "Hosur Rd, Bengaluru");
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(url.split(":").pop()!);
    return Response.json({ places: url.endsWith("searchNearby") ? [home] : String(init.body).includes("Balaji") ? [balaji] : [noida] });
  });
  const here = { lat: 12.935, lng: 77.625 };
  const add = async (date: string, billStation?: { name?: string; brand?: string; address?: string }) => {
    const id = await a.as.mutation(api.fillUps.createManual, { ...typed, date, ...here, billStation });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const stationId = (await a.as.query(api.fillUps.get, { id }))?.stationId;
    return (await a.as.query(api.stations.list, {})).find((s) => s._id === stationId)!;
  };

  // the pump by the rider's home, from a bill of its own
  const mine = await add("2026-11-01", { name: "Sri Sai Fuel Station", brand: "Indian Oil" });
  expect(mine).toMatchObject({ placeId: home.id, billName: "Sri Sai Fuel Station", ...here });

  // there again: no call to Google, with its name read a little differently, and with no bill at all
  asked.length = 0;
  expect((await add("2026-11-05", { name: "SRI SAI FUELS", brand: "Indian Oil" }))._id).toBe(mine._id);
  expect((await add("2026-11-07"))._id).toBe(mine._id);
  expect(asked).toEqual([]);

  // an old bill of another oil company added from home: not the pump by home
  const hp = await add("2025-05-18", { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" });
  expect(hp).toMatchObject({ placeId: noida.id });
  expect(hp.lat).toBeUndefined();

  // the same oil company, another dealer's name: not the pump by home either
  expect(await add("2025-06-01", { name: "Balaji Service Station", brand: "Indian Oil" })).toMatchObject({ placeId: balaji.id });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a station of the rider's that no bill has named yet: a bill is checked with Google once, then the station carries its name", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user } = setup();
  const a = await user("a@x");
  const home = { id: "ChIJhomehomehomehome", displayName: { text: "HP Petrol Pump" }, shortFormattedAddress: "80 Feet Rd, Koramangala, Bengaluru" };
  const noida = { id: "ChIJ-53yke7lDDkRSDq2bj4qH7U", displayName: { text: "Hindustan Petroleum Corporation Limited" }, shortFormattedAddress: "Plot No J/14B Dadri Road, Dsc Sector-40-41 Rd, Sector 41, Noida" };
  let near = [home];
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(url.split(":").pop()!);
    return Response.json({ places: url.endsWith("searchNearby") ? near : String(init.body).includes("VIJYANT") ? [noida] : [] });
  });
  const here = { lat: 12.935, lng: 77.625 };
  const add = async (date: string, at: { lat: number; lng: number }, billStation?: { name?: string; brand?: string; address?: string }) => {
    const id = await a.as.mutation(api.fillUps.createManual, { ...typed, date, ...at, billStation });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const stationId = (await a.as.query(api.fillUps.get, { id }))?.stationId;
    return (await a.as.query(api.stations.list, {})).find((s) => s._id === stationId)!;
  };

  // the pump by the rider's home, picked by hand for a fill-up with no bill
  const first = await a.as.mutation(api.fillUps.createManual, { ...typed, ...here });
  const mine = (await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: first, by: "user", place: { placeId: home.id, name: "HP Petrol Pump" } }))!;
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  asked.length = 0;

  // an old bill of the same oil company added from home: Google has the station the bill names, so it is not the pump by home
  const hp = await add("2025-05-18", here, { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" });
  expect(hp).toMatchObject({ placeId: noida.id });
  expect(hp._id).not.toBe(mine);
  expect(asked).toEqual(["searchNearby", "searchText"]);

  // a bill of the pump by home: Google has nothing the bill confirms, so the rider's own station stands, and takes the bill's name
  asked.length = 0;
  expect(await add("2026-11-05", here, { name: "Sai Fuels", brand: "HP" })).toMatchObject({ _id: mine, billName: "Sai Fuels", billBrand: "HP" });
  expect(asked).toEqual(["searchNearby", "searchText"]);
  // from then on, no call
  asked.length = 0;
  expect((await add("2026-11-09", here, { name: "SAI FUELS", brand: "HP" }))._id).toBe(mine);
  expect(asked).toEqual([]);

  // a station Google does not have, typed by the rider: a bill there does not make a second station
  const far = { lat: 13.2, lng: 77.9 };
  near = [];
  const typedFill = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-12", ...far });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const uncle = await a.as.mutation(api.stations.chooseCustom, { fillUpId: typedFill, name: "Uncle's pump" });
  expect(await add("2026-11-15", far, { name: "Sri Sai Fuel Station", brand: "Indian Oil" })).toMatchObject({ _id: uncle, customName: "Uncle's pump", billName: "Sri Sai Fuel Station" });
  expect(await a.as.query(api.stations.list, {})).toHaveLength(3);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a location from another day than the bill's is not where the station is: no station is looked for around it, and none takes it as its position", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user } = setup();
  const a = await user("a@x");
  const asked: string[] = [];
  // Google has nothing clear for the bill
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url.split(":").pop()!); return Response.json({ places: [] }); });
  const here = { lat: 12.935, lng: 77.625 };

  // the pump by the rider's home, picked by hand: no bill has named it
  const first = await a.as.mutation(api.fillUps.createManual, { ...typed, ...here, locatedOn: typed.date });
  const mine = (await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: first, by: "user", place: { placeId: "ChIJhomehomehomehome", name: "HP Petrol Pump" } }))!;
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect((await a.as.query(api.stations.list, {}))[0]).toMatchObject({ _id: mine, ...here });
  asked.length = 0;

  // an old bill of the same oil company, added from home today
  const old = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2025-05-18", ...here, locatedOn: "2026-11-29", billStation: { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" } });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(asked).toEqual(["searchText"]);
  const stations = await a.as.query(api.stations.list, {});
  // the bill's own name makes its station, with no position
  const its = stations.find((s) => s.billName === "LT. VIJYANT MOTORS")!;
  expect((await a.as.query(api.fillUps.get, { id: old }))?.stationId).toBe(its._id);
  expect(its._id).not.toBe(mine);
  expect(its.lat).toBeUndefined();
  // the pump by home is left as it was, with no bill's name
  expect(stations.find((s) => s._id === mine)?.billName).toBeUndefined();

  // the same, read by AI: the fill-up starts on the photo's day and gets the bill's date from the read
  const ai = await user("ai@x", { aiEnabled: true });
  const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(10)], { type: "image/webp" })));
  await t.run((ctx) => ctx.db.patch(storageId as unknown as Id<"fillUps">, { contentType: "image/webp" } as never));
  await ai.as.mutation(api.files.claim, { storageId });
  const read = await ai.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-29", photoIds: [storageId], ...here, locatedOn: "2026-11-29" });
  await t.mutation(internal.fillUps.applyRead, { fillUpId: read, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 88_039, quantityMilli: 9280, date: "2025-05-18", stationName: "LT. VIJYANT MOTORS", stationBrand: "HP" } });
  asked.length = 0;
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(asked).toEqual(["searchText"]);
  const [made] = await ai.as.query(api.stations.list, {});
  expect(made).toMatchObject({ billName: "LT. VIJYANT MOTORS" });
  expect(made.lat).toBeUndefined();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a bill added later the same day from somewhere else: its location is not the station's, and the rider's station of that name is found by the bill", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user } = setup();
  const a = await user("a@x");
  const asked: string[] = [];
  // Google has nothing clear, nearby or by the bill's text
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url.split(":").pop()!); return Response.json({ places: [] }); });
  const home = { lat: 12.935, lng: 77.625 }, pump = { lat: 28.5664, lng: 77.3584 };
  const add = async (args: Record<string, unknown>) => {
    asked.length = 0;
    const id = await a.as.mutation(api.fillUps.createManual, { ...typed, ...args } as never);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const stationId = (await a.as.query(api.fillUps.get, { id }))?.stationId;
    return (await a.as.query(api.stations.list, {})).find((s) => s._id === stationId);
  };

  // the pump by the rider's home, picked by hand: no bill has named it
  const first = await a.as.mutation(api.fillUps.createManual, { ...typed, ...home, locatedOn: `${typed.date}T10:00`, time: "10:00" });
  const mine = (await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: first, by: "user", place: { placeId: "ChIJhomehomehomehome", name: "HP Petrol Pump" } }))!;
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // fuel bought at 12:42 somewhere else, the bill added from home that evening: not the pump by home
  const bill = { name: "LT. VIJYANT MOTORS", brand: "HP", address: "SEC. 41 NOIDA" };
  const its = (await add({ date: "2026-11-20", time: "12:42", ...home, locatedOn: "2026-11-20T19:30", billStation: bill }))!;
  expect(asked).toEqual(["searchText"]);
  expect(its).toMatchObject({ billName: "LT. VIJYANT MOTORS" });
  expect(its._id).not.toBe(mine);
  expect(its.lat).toBeUndefined();
  expect((await a.as.query(api.stations.list, {})).find((s) => s._id === mine)?.billName).toBeUndefined();

  // the next bill of that station, added the same way: the same station, with no call
  expect((await add({ date: "2026-11-24", time: "13:05", ...home, locatedOn: "2026-11-24T21:10", billStation: { ...bill, name: "Lt Vijyant Motors" } }))?._id).toBe(its._id);
  expect(asked).toEqual([]);

  // added at the pump minutes after: the location counts, Google is asked around it, and the station takes it as its position
  expect(await add({ date: "2026-11-26", time: "09:10", ...pump, locatedOn: "2026-11-26T09:18", billStation: bill })).toMatchObject({ _id: its._id, ...pump });
  expect(asked).toEqual(["searchNearby", "searchText"]);
  // there again: the rider's own station nearby, with no call
  expect((await add({ date: "2026-11-28", time: "18:00", ...pump, locatedOn: "2026-11-28T18:04", billStation: bill }))?._id).toBe(its._id);
  expect(asked).toEqual([]);

  // a bill with only the oil company on it, added that evening from home: nothing to go by, so no station
  expect(await add({ date: "2026-11-29", time: "12:00", ...home, locatedOn: "2026-11-29T20:00", billStation: { brand: "HP" } })).toBeUndefined();
  expect(asked).toEqual([]);
  expect(await a.as.query(api.stations.list, {})).toHaveLength(2);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a bill that prints no time, read the day after it was paid: its photo's location is not the station's", async () => {
  vi.useFakeTimers();
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  const { t, user, photo } = setup();
  const a = await user("a@x", { aiEnabled: true });
  const asked: string[] = [];
  // one station by the rider's home, of the bill's oil company
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url.split(":").pop()!);
    return Response.json({ places: url.endsWith("searchNearby") ? [{ id: "ChIJhomehomehomehome", displayName: { text: "HP Petrol Pump" }, shortFormattedAddress: "80 Feet Rd, Koramangala, Bengaluru" }] : [] });
  });
  const home = { lat: 12.935, lng: 77.625 };
  const answer = {
    photos: ["bill"], amount: 880.39, quantity: 9.28, quantityUnit: "l", unitPrice: 94.87, currency: null, date: "2026-11-28", time: null,
    product: "PETROL", fuel: "petrol", stationName: "LT. VIJYANT MOTORS", stationBrand: "HP", stationAddress: null, vehicleNumber: null, odometer: null, odometerUnit: null,
  };
  const read = async (locatedOn: string) => {
    asked.length = 0;
    const id = await a.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-29", time: locatedOn.slice(11), photoIds: [await photo(a.as)], ...home, locatedOn });
    await t.mutation(internal.fillUps.applyAnswer, { fillUpId: id, model: "claude-haiku-5-5", today: "2026-11-29", answer: JSON.stringify(answer) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const f = (await a.as.query(api.fillUps.get, { id }))!;
    return { f, station: (await a.as.query(api.stations.list, {})).find((s) => s._id === f.stationId) };
  };

  // photographed at home the next evening: the bill's day, no time, and the pump by home is not looked at
  const later = await read("2026-11-29T19:30");
  expect(later.f).toMatchObject({ date: "2026-11-28" });
  expect(later.f.time).toBeUndefined();
  expect(asked).toEqual(["searchText"]);
  expect(later.station).toMatchObject({ billName: "LT. VIJYANT MOTORS" });
  expect(later.station?.placeId).toBeUndefined();
  expect(later.station?.lat).toBeUndefined();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("deleting a station keeps its fill-ups, without a station, and detection does not put one back", async () => {
  const { t, user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const place = { placeId: "ChIJabcdefghijkl", name: "HP Petrol Pump", address: "Koramangala" };
  const fill = await a.as.mutation(api.fillUps.createManual, { ...typed, lat: 12.935, lng: 77.625 });
  const station = (await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: fill, by: "auto", place }))!;

  await expect(b.as.mutation(api.stations.remove, { id: station })).rejects.toThrow(/Not found/);
  await a.as.mutation(api.stations.remove, { id: station });
  expect(await a.as.query(api.stations.list, {})).toEqual([]);
  const kept = await a.as.query(api.fillUps.get, { id: fill });
  expect(kept).not.toBeNull();
  expect(kept?.stationId).toBeUndefined();
  expect(await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: fill, by: "auto", place })).toBeNull();

  // chosen again by the rider, the same place is the same station, brought back
  expect(await t.mutation(internal.stations.attach, { userId: a.id, fillUpId: fill, by: "user", place })).toBe(station);
  expect(await a.as.query(api.stations.list, {})).toHaveLength(1);
});

test("an UnMoney link must be UnMoney's, and only its last four characters come back", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const good = "https://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop1234";
  for (const bad of ["not a link", "https://evil.example/unfuel/abcdefghijklmnop1234", "http://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop1234", "https://brilliant-cheetah-609.convex.site/unfuel/short"]) {
    await expect(a.as.mutation(api.settings.setUnMoney, { url: bad })).rejects.toThrow(/link/);
  }
  // a local UnMoney over plain http is refused unless this deployment lists it by name
  const local = "http://127.0.0.1:3211/unfuel/abcdefghijklmnop1234";
  await expect(a.as.mutation(api.settings.setUnMoney, { url: local })).rejects.toThrow(/link/);
  process.env.UNMONEY_HOSTS = "127.0.0.1:3211, plain.example";
  await a.as.mutation(api.settings.setUnMoney, { url: local });
  await expect(a.as.mutation(api.settings.setUnMoney, { url: "http://plain.example/unfuel/abcdefghijklmnop1234" })).rejects.toThrow(/link/);
  await expect(a.as.mutation(api.settings.setUnMoney, { url: good })).rejects.toThrow(/link/);
  delete process.env.UNMONEY_HOSTS;

  await a.as.mutation(api.settings.setUnMoney, { url: good, auto: true });
  expect((await a.as.query(api.settings.get, {})).unMoney).toEqual({ tail: "1234", auto: true });
  expect(JSON.stringify(await a.as.query(api.settings.get, {}))).not.toContain("abcdefghijklmnop");
  await a.as.mutation(api.settings.setUnMoney, { clear: true });
  expect((await a.as.query(api.settings.get, {})).unMoney).toBeNull();
});

test("a fill-up is sent to UnMoney once, as its endpoint expects it; a refusal is shown, not retried", async () => {
  vi.useFakeTimers();
  const { t, user } = setup();
  const a = await user("a@x");
  const link = "https://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop1234";
  await a.as.mutation(api.settings.setUnMoney, { url: link });
  const id = await a.as.mutation(api.fillUps.createManual, { ...typed, time: "18:04" });
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  let answer = () => new Response("Added to UnMoney.", { status: 200 });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return answer(); });

  // the button: nothing goes on its own while "send every fill-up" is off
  expect(sent).toEqual([]);
  await a.as.mutation(api.fillUps.sendToUnMoney, { id });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toBe(link);
  expect(sent[0].body).toEqual({ v: 1, source: "unfuel", ref: id, amount: "1000.00", currency: "INR", date: "2026-11-01", time: "18:04", note: "Fuel", description: "9.43 L petrol · My vehicle", category: "Fuel" });
  expect((await a.as.query(api.fillUps.get, { id }))?.unMoneySentAt).toBeGreaterThan(0);
  await expect(a.as.mutation(api.fillUps.sendToUnMoney, { id })).rejects.toThrow(/already in UnMoney/);

  // every fill-up, once the switch is on; what UnMoney says when it refuses is what the rider sees
  await a.as.mutation(api.settings.setUnMoney, { auto: true });
  answer = () => new Response("This fill-up is in INR and your UnMoney is in USD.", { status: 422 });
  const second = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-05" });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toHaveLength(2);
  expect(await a.as.query(api.fillUps.get, { id: second })).toMatchObject({ unMoneyError: "This fill-up is in INR and your UnMoney is in USD." });
  expect((await a.as.query(api.fillUps.get, { id: second }))?.unMoneySentAt).toBeUndefined();

  // UnMoney down: tried again three times, then said so
  answer = () => new Response("oops", { status: 503 });
  const third = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-09" });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toHaveLength(6);
  expect((await a.as.query(api.fillUps.get, { id: third }))?.unMoneyError).toBe("UnMoney could not be reached");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("an upkeep entry's cost is sent to UnMoney once, as its endpoint expects it, and only when asked", async () => {
  vi.useFakeTimers();
  const { t, user } = setup();
  const a = await user("a@x");
  const link = "https://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop1234";
  const vehicleId = await a.as.mutation(api.vehicles.create, { name: "Meteor 350", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const id = await a.as.mutation(api.upkeep.create, { vehicleId, kind: "service", title: "Second free service", date: "2026-12-14", amountMinor: 185_000, odometerM: 5_362_000 });
  const bare = await a.as.mutation(api.upkeep.create, { vehicleId, kind: "insurance", date: "2026-12-14" });
  await expect(a.as.mutation(api.upkeep.sendToUnMoney, { id })).rejects.toThrow(/Connect UnMoney first/);
  await a.as.mutation(api.settings.setUnMoney, { url: link, auto: true });
  await expect(a.as.mutation(api.upkeep.sendToUnMoney, { id: bare })).rejects.toThrow(/Save a cost/);
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return new Response("Added to UnMoney.", { status: 200 }); });

  // "send every fill-up" is about fill-ups: a new entry does not go on its own
  await a.as.mutation(api.upkeep.create, { vehicleId, kind: "repair", date: "2026-12-15", amountMinor: 45_000 });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toEqual([]);
  await a.as.mutation(api.upkeep.sendToUnMoney, { id });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toEqual([{ url: link, body: { v: 1, source: "unfuel", kind: "upkeep", ref: id, amount: "1850.00", currency: "INR", date: "2026-12-14", time: null, note: "Second free service", description: "Service · Meteor 350 · 5,362 km" } }]);
  expect((await a.as.query(api.upkeep.list, {})).find((u) => u._id === id)?.unMoneySentAt).toBeGreaterThan(0);
  await expect(a.as.mutation(api.upkeep.sendToUnMoney, { id })).rejects.toThrow(/already in UnMoney/);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("where UnMoney says the expense is, it is kept; an entry sent before is asked again by migrations:unMoneyUrls, and adds nothing there", async () => {
  vi.useFakeTimers();
  const { t, user } = setup();
  const a = await user("a@x");
  await a.as.mutation(api.settings.setUnMoney, { url: "https://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop1234" });
  const vehicleId = await a.as.mutation(api.vehicles.create, { name: "Meteor 350", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const [one, two, old] = [
    await a.as.mutation(api.upkeep.create, { vehicleId, kind: "service", date: "2026-12-14", amountMinor: 185_000 }),
    await a.as.mutation(api.upkeep.create, { vehicleId, kind: "repair", date: "2026-12-14", amountMinor: 45_000 }),
    await a.as.mutation(api.upkeep.create, { vehicleId, kind: "tyres", date: "2026-12-01", amountMinor: 300_000 }),
  ];
  await t.run((ctx) => ctx.db.patch(old, { unMoneySentAt: 5 }));
  const posted: string[] = [];
  let header = "https://unmoney.example/t/tx1";
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => { posted.push(JSON.parse(String(init.body)).ref); return new Response("Added to UnMoney.", { headers: { "X-UnMoney-Url": header } }); });
  const row = async (id: typeof one) => (await a.as.query(api.upkeep.list, {})).find((u) => u._id === id);

  await a.as.mutation(api.upkeep.sendToUnMoney, { id: one });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect((await row(one))?.unMoneyUrl).toBe("https://unmoney.example/t/tx1");
  header = "javascript:alert(1)";
  await a.as.mutation(api.upkeep.sendToUnMoney, { id: two });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await row(two)).toMatchObject({ unMoneySentAt: expect.any(Number) });
  expect((await row(two))?.unMoneyUrl).toBeUndefined();

  header = "https://unmoney.example/t/tx0";
  posted.length = 0;
  await t.mutation(internal.migrations.unMoneyUrls, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  // the one with an address is not asked again; the others are, and keep when they were sent
  expect(posted.sort()).toEqual([old, two].sort());
  expect(await row(old)).toMatchObject({ unMoneySentAt: 5, unMoneyUrl: "https://unmoney.example/t/tx0" });
  expect((await row(one))?.unMoneyUrl).toBe("https://unmoney.example/t/tx1");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("an upkeep entry keeps its photos, adds to them, and deletes them with itself", async () => {
  const { t, user } = setup();
  const [a, b] = [await user("a@x"), await user("b@x")];
  const vehicleId = await a.as.mutation(api.vehicles.create, { name: "Meteor 350", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const photo = async (who: typeof a) => {
    const id = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "image/jpeg" })));
    await t.run((ctx) => ctx.db.insert("fileOwners", { storageId: id, userId: who.id }));
    return id;
  };
  const [p1, p2, theirs] = [await photo(a), await photo(a), await photo(b)];
  await expect(a.as.mutation(api.upkeep.create, { vehicleId, kind: "service", date: "2026-12-14", photoIds: [theirs] })).rejects.toThrow(/not yours/);
  const id = await a.as.mutation(api.upkeep.create, { vehicleId, kind: "service", date: "2026-12-14", photoIds: [p1] });
  await a.as.mutation(api.upkeep.update, { id, kind: "service", date: "2026-12-14", addPhotoIds: [p2, p1] });
  expect((await a.as.query(api.upkeep.list, {}))[0].photoIds).toEqual([p1, p2]);
  expect(await a.as.query(api.upkeep.photos, { id })).toHaveLength(2);
  expect(await b.as.query(api.upkeep.photos, { id })).toBeNull();
  await a.as.mutation(api.upkeep.remove, { id });
  expect(await t.run((ctx) => ctx.storage.getUrl(p1))).toBeNull();
  expect(await t.run((ctx) => ctx.db.query("fileOwners").collect())).toHaveLength(1);
});

test("migrations:unMoneyNames moves the old unmoney names to the new ones, and a link pasted again in between wins", async () => {
  vi.useFakeTimers();
  const { t, user } = setup();
  const [a, b] = [await user("a@x"), await user("b@x")];
  const link = (tail: string) => `https://brilliant-cheetah-609.convex.site/unfuel/abcdefghijklmnop${tail}`;
  const sent = await a.as.mutation(api.fillUps.createManual, typed);
  const refused = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-05" });
  const plain = await a.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-09" });
  const row = (userId: Id<"users">) => t.run(async (ctx) => (await ctx.db.query("settings").withIndex("by_userId", (q) => q.eq("userId", userId)).unique())!);
  // as production holds them before the rename
  for (const u of [a, b]) {
    await u.as.mutation(api.settings.setUnMoney, { url: link("1234"), auto: true });
    const s = await row(u.id);
    await t.run((ctx) => ctx.db.patch(s._id, { unmoney: s.unMoney, unMoney: undefined }));
  }
  await t.run(async (ctx) => {
    await ctx.db.patch(sent, { unmoneySentAt: 5 });
    await ctx.db.patch(refused, { unmoneyError: "No" });
  });
  expect((await a.as.query(api.settings.get, {})).unMoney).toBeNull();
  await b.as.mutation(api.settings.setUnMoney, { url: link("5678") });

  await t.mutation(internal.migrations.unMoneyNames, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect((await a.as.query(api.settings.get, {})).unMoney).toEqual({ tail: "1234", auto: true });
  expect((await b.as.query(api.settings.get, {})).unMoney).toEqual({ tail: "5678", auto: false });
  expect(await a.as.query(api.fillUps.get, { id: sent })).toMatchObject({ unMoneySentAt: 5 });
  expect(await a.as.query(api.fillUps.get, { id: refused })).toMatchObject({ unMoneyError: "No" });
  const docs = [await row(a.id), await row(b.id), ...(await Promise.all([sent, refused, plain].map((id) => t.run((ctx) => ctx.db.get(id)))))];
  expect(Object.keys(Object.assign({}, ...docs)).filter((k) => k.startsWith("unmoney"))).toEqual([]);
  expect(Object.keys((await t.run((ctx) => ctx.db.get(plain)))!).filter((k) => /money/i.test(k))).toEqual([]);

  // again: nothing left to move
  expect(await t.mutation(internal.migrations.unMoneyNames, {})).toBe(0);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect((await a.as.query(api.settings.get, {})).unMoney).toEqual({ tail: "1234", auto: true });
  vi.useRealTimers();
});

test("the dashboard answers the superadmin and nobody else", async () => {
  const { user } = setup();
  const admin = await user(SUPERADMIN_EMAIL), rider = await user("rider@x");
  const range = { from: "2026-11-01", to: "2026-11-30", now: 0 };
  await expect(rider.as.query(api.admin.overview, range)).rejects.toThrow(/Not allowed/);
  await expect(rider.as.query(api.admin.badReads, {})).rejects.toThrow(/Not allowed/);
  await expect(rider.as.query(api.admin.userSessions, { userId: admin.id })).rejects.toThrow(/Not allowed/);
  await expect(rider.as.mutation(api.admin.setAi, { userIds: [rider.id], on: true })).rejects.toThrow(/Not allowed/);
  await expect(rider.as.mutation(api.admin.refresh, {})).rejects.toThrow(/Not allowed/);
  // a look-alike address is not the superadmin
  const fake = await user(`x${SUPERADMIN_EMAIL}`);
  await expect(fake.as.query(api.admin.overview, range)).rejects.toThrow(/Not allowed/);

  const o = await admin.as.query(api.admin.overview, range);
  expect(o.users.map((u) => u.email).sort()).toEqual([SUPERADMIN_EMAIL, "rider@x", `x${SUPERADMIN_EMAIL}`].sort());
});

test("the overview carries counts, never a rider's amounts, readings or places", async () => {
  const { t, user } = setup();
  const admin = await user(SUPERADMIN_EMAIL), rider = await user("rider@x");
  await rider.as.mutation(api.fillUps.createManual, { ...typed, amountMinor: 987_654, odometerM: 55_555_000, lat: 12.3456789, lng: 77.6543219, note: "secret note" });
  await t.action(internal.admin.refreshUser, { userId: rider.id });
  const text = JSON.stringify(await admin.as.query(api.admin.overview, { from: "2020-01-01", to: "2030-01-01", now: 0 }));
  for (const secret of ["987654", "55555000", "12.3456789", "77.6543219", "secret note"]) expect(text).not.toContain(secret);
  const stats = (await admin.as.query(api.admin.overview, { from: "2020-01-01", to: "2030-01-01", now: 0 })).stats.find((s) => s.userId === rider.id)!;
  expect(stats.fillUps).toMatchObject({ manual: 1, withLocation: 1, withNote: 1 });
  expect(stats.tables.fillUps.count).toBe(1);
  expect(stats.features).toMatchObject({ typedOnly: true, location: true, aiReading: false });
});

test("a usage ping sent twice counts once, and grows by what was added", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const ping = (totals: Record<string, number>) => a.as.mutation(api.usage.ping, {
    sessionId: "s1", deviceId: "d1", day: "2026-11-27", hour: 18, startedAt: Date.now() - 60_000, tzOffset: 330, os: "Android", browser: "Chrome", formFactor: "phone", standalone: true, appVersion: "2026.11.27-18:00",
    totals, screens: { home: 1 },
  });
  await ping({ activeMs: 20_000, opsSent: 1, photos: 2, photoBytesBefore: 6_000_000, photoBytesAfter: 500_000, madeUp: 9 });
  await ping({ activeMs: 20_000, opsSent: 1, photos: 2, photoBytesBefore: 6_000_000, photoBytesAfter: 500_000 });
  await ping({ activeMs: 30_000, opsSent: 3, photos: 2, photoBytesBefore: 6_000_000, photoBytesAfter: 500_000 });
  const days = await t.run((ctx) => ctx.db.query("usageDaily").collect());
  expect(days).toHaveLength(1);
  expect(days[0]).toMatchObject({ opens: 1, hours: { h18: 1 }, screens: { home: 1 } });
  expect(days[0].totals).toMatchObject({ activeMs: 30_000, opsSent: 3, photos: 2, photoBytesBefore: 6_000_000 });
  expect(days[0].totals.madeUp).toBeUndefined();
  expect(await t.run((ctx) => ctx.db.query("usageDevices").collect())).toHaveLength(1);
});

test("deleting an account removes every row and photo of that user, and nothing of anyone else's", async () => {
  vi.useFakeTimers();
  const { t, user, photo } = setup();
  const me = await user("me@x", { aiEnabled: true }), other = await user("other@x");
  for (const u of [me, other]) {
    const p = await photo(u.as);
    const id = await u.as.mutation(api.fillUps.createManual, { ...typed, photoIds: [p], lat: 12.9, lng: 77.6 });
    await u.as.mutation(api.stations.chooseCustom, { fillUpId: id, name: "Pump" });
    await u.as.mutation(api.usage.ping, { sessionId: `s-${u.id}`, deviceId: "d", day: "2026-11-27", hour: 1, startedAt: Date.now(), tzOffset: 0, os: "iOS", browser: "Safari", formFactor: "phone", standalone: false, appVersion: "v", totals: {}, screens: {} });
    await t.mutation(internal.usage.claimAi, { userId: u.id, fillUpId: id, model: "claude-haiku-5-5", cap: 60 });
    await t.mutation(internal.usage.countPlaces, { userId: u.id, sku: "nearby" });
  }
  await me.as.mutation(api.account.remove, { confirm: "DELETE" });
  // a device still holding the old token cannot write while the purge runs
  await expect(me.as.mutation(api.fillUps.createManual, typed)).rejects.toThrow(/signed in/);
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const left = await t.run(async (ctx) => {
    const count: Record<string, { mine: number; theirs: number }> = {};
    for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
      const rows = (await ctx.db.query(table).collect()) as { userId?: Id<"users"> }[];
      if (rows.some((r) => "userId" in r)) count[table] = { mine: rows.filter((r) => r.userId === me.id).length, theirs: rows.filter((r) => r.userId === other.id).length };
    }
    return { count, files: (await ctx.db.system.query("_storage").collect()).length, users: (await ctx.db.query("users").collect()).map((u) => u.email) };
  });
  for (const [table, n] of Object.entries(left.count)) {
    expect(n.mine, `${table} of the deleted user`).toBe(0);
    expect(n.theirs, `${table} of the other user`).toBeGreaterThan(0);
  }
  expect(left.files).toBe(1);
  expect(left.users).toEqual(["other@x"]);
  vi.useRealTimers();
});

test("upkeep: an entry is its owner's, is cleaned, and goes with its vehicle and its account", async () => {
  vi.useFakeTimers();
  const { t, user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const car = await a.as.mutation(api.vehicles.create, { name: "Car", kind: "car", fuelType: "petrol", body: "sedan" });
  const service = { kind: "service" as const, title: "  Second   service ", date: "2026-03-05", amountMinor: 180_000, odometerM: 5_360_000, nextDate: "2026-09-05", nextOdometerM: 10_360_000 };
  const id = await a.as.mutation(api.upkeep.create, { vehicleId: bike, ...service });
  await a.as.mutation(api.upkeep.create, { vehicleId: car, kind: "insurance", date: "2026-01-12", nextDate: "2027-01-12" });
  expect(await a.as.query(api.upkeep.list, {})).toEqual([
    expect.objectContaining({ vehicleId: bike, title: "Second service", currency: "INR", amountMinor: 180_000, nextOdometerM: 10_360_000 }),
    expect.objectContaining({ vehicleId: car, kind: "insurance", nextDate: "2027-01-12" }),
  ]);

  // nobody else sees it, adds to the vehicle, changes it or deletes it
  expect(await b.as.query(api.upkeep.list, {})).toEqual([]);
  await expect(b.as.mutation(api.upkeep.create, { vehicleId: bike, ...service })).rejects.toThrow(/Not found/);
  await expect(b.as.mutation(api.upkeep.update, { id, ...service })).rejects.toThrow(/Not found/);
  await expect(b.as.mutation(api.upkeep.remove, { id })).rejects.toThrow(/Not found/);
  await expect(a.as.mutation(api.upkeep.create, { vehicleId: bike, kind: "service", date: "2026-02-31" })).rejects.toThrow(/date/);
  await expect(a.as.mutation(api.upkeep.create, { vehicleId: bike, ...service, nextDate: "soon" })).rejects.toThrow(/due date/);
  await expect(a.as.mutation(api.upkeep.create, { vehicleId: bike, ...service, amountMinor: -5 })).rejects.toThrow(/amount/);

  // an edit sends every field: one left out is cleared
  await a.as.mutation(api.upkeep.update, { id, kind: "service", date: "2026-03-06" });
  const edited = (await a.as.query(api.upkeep.list, {}))[0];
  expect(edited).toMatchObject({ date: "2026-03-06", kind: "service" });
  expect([edited.title, edited.amountMinor, edited.nextDate, edited.nextOdometerM]).toEqual([undefined, undefined, undefined, undefined]);

  // deleting the car takes its entry and leaves the bike's; deleting the account takes the rest
  await a.as.mutation(api.vehicles.remove, { id: car });
  expect((await a.as.query(api.upkeep.list, {})).map((u) => u._id)).toEqual([id]);
  await a.as.mutation(api.account.remove, { confirm: "DELETE" });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await t.run((ctx) => ctx.db.query("upkeep").collect())).toEqual([]);
  vi.useRealTimers();
});

test("upkeep: a new entry is in the currency its cost was typed in, whatever the account's is when it arrives", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const service = { vehicleId: await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" }), kind: "service" as const, date: "2026-11-12" };
  const costs = async (of = a) => (await of.as.query(api.upkeep.list, {})).map((u) => `${u.amountMinor} ${u.currency}`);
  // typed as ¥1,800 on a device that shows yen, its change to yen still waiting behind earlier writes: the account is in rupees. Not 1800 paise
  await a.as.mutation(api.upkeep.create, { ...service, amountMinor: 1800, currency: "JPY" });
  // typed as ₹1,800.00 on a device that has not heard yet that the account was moved to yen on another. Not ¥180,000
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  await a.as.mutation(api.upkeep.create, { ...service, amountMinor: 180_000, currency: "INR" });
  // a copy of the app that does not say which currency means the account's
  await a.as.mutation(api.upkeep.create, { ...service, amountMinor: 2000 });
  expect(await costs()).toEqual(["1800 JPY", "180000 INR", "2000 JPY"]);
  await expect(a.as.mutation(api.upkeep.create, { ...service, amountMinor: 2000, currency: "XYZ" })).rejects.toThrow(/Unknown currency/);
  // an account whose own currency the app does not list (its first bill set it, before bills were checked) still saves in it
  const b = await user("b@x");
  const bike = await b.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  await t.run(async (ctx) => { const s = await ctx.db.query("settings").withIndex("by_userId", (q) => q.eq("userId", b.id)).unique(); await ctx.db.patch("settings", s!._id, { currency: "XYZ" }); });
  await b.as.mutation(api.upkeep.create, { ...service, vehicleId: bike, amountMinor: 2000, currency: "XYZ" });
  expect(await costs(b)).toEqual(["2000 XYZ"]);
});

test("a vehicle's monthly fuel budget is set, checked and cleared, and is kept with the currency it was set in", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const budget = async () => { const [v] = await a.as.query(api.vehicles.list, {}); return [v.budgetMinor, v.budgetCurrency]; };
  // a copy of the app that does not say which currency means the account's
  await a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: 300_000 });
  expect(await budget()).toEqual([300_000, "INR"]);
  await expect(a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: -1 })).rejects.toThrow(/budget/);
  await expect(a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: 600, budgetCurrency: "XYZ" })).rejects.toThrow(/currency/);

  // the account moves to yen: the budget is still 3,000 rupees, and an edit of something else leaves it alone
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  await a.as.mutation(api.vehicles.update, { id: bike, name: "Meteor" });
  expect(await budget()).toEqual([300_000, "INR"]);
  // one set now is in yen, as the app says
  await a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: 30_000, budgetCurrency: "JPY" });
  expect(await budget()).toEqual([30_000, "JPY"]);
  await a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: null });
  expect(await budget()).toEqual([undefined, undefined]);
});

test("a budget set before budgets carried a currency is marked as the account's old one when the account moves to another", async () => {
  vi.useFakeTimers();
  const { t, user, photo } = setup();
  // by the rider, in More
  const a = await user("a@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  await a.as.mutation(api.vehicles.create, { name: "Car", kind: "car", fuelType: "petrol", body: "sedan" });
  await t.run((ctx) => ctx.db.patch(bike, { budgetMinor: 300_000 }));
  await a.as.mutation(api.settings.update, { theme: "dark" });
  await a.as.mutation(api.settings.update, { currency: "INR" });
  expect((await a.as.query(api.vehicles.list, {})).map((v) => [v.name, v.budgetMinor, v.budgetCurrency])).toEqual([["Bike", 300_000, undefined], ["Car", undefined, undefined]]);
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  await a.as.mutation(api.settings.update, { currency: "KWD" });
  expect((await a.as.query(api.vehicles.list, {})).map((v) => [v.name, v.budgetMinor, v.budgetCurrency])).toEqual([["Bike", 300_000, "INR"], ["Car", undefined, undefined]]);

  // by the first bill read, which sets the account's currency on its own
  const b = await user("b@x", { aiEnabled: true });
  const scooter = await b.as.mutation(api.vehicles.create, { name: "Scooter", kind: "scooter", fuelType: "petrol", body: "scooter" });
  await t.run((ctx) => ctx.db.patch(scooter, { budgetMinor: 200_000 }));
  const id = await b.as.mutation(api.fillUps.createFromPhotos, { date: "2026-11-28", photoIds: [await photo(b.as)] });
  await t.mutation(internal.fillUps.applyRead, { fillUpId: id, kinds: { bill: 1 }, printed: {}, issues: [], fields: { amountMinor: 1500, quantityMilli: 9430, currency: "JPY" } });
  expect((await b.as.query(api.settings.get, {})).currency).toBe("JPY");
  expect((await b.as.query(api.vehicles.list, {}))[0]).toMatchObject({ budgetMinor: 200_000, budgetCurrency: "INR" });
  vi.useRealTimers();
});

test("a change of currency that takes the earlier amounts with it: fill-ups, upkeep entries and budgets of every vehicle become the same figures, and what the new currency cannot hold stays as it is", async () => {
  const { t, user } = setup();
  const a = await user("a@x"), b = await user("b@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const car = await a.as.mutation(api.vehicles.create, { name: "Car", kind: "car", fuelType: "petrol", body: "sedan" });
  const van = await a.as.mutation(api.vehicles.create, { name: "Van", kind: "car", fuelType: "diesel", body: "suv" });
  // all typed under the rupees a new account starts in: ₹1,000 and ₹1,500.50 for the bike, ₹4,000 for the car and ₹2,000 since deleted
  const round = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike });
  const paise = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike, date: "2026-11-10", amountMinor: 150_050 });
  const cars = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: car, amountMinor: 400_000 });
  const deleted = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: car, date: "2026-11-12", amountMinor: 200_000 });
  await a.as.mutation(api.fillUps.remove, { id: deleted });
  // a service of ₹1,800, and an insurance kept for its reminder alone
  await a.as.mutation(api.upkeep.create, { vehicleId: bike, kind: "service", date: "2026-11-12", amountMinor: 180_000 });
  await a.as.mutation(api.upkeep.create, { vehicleId: car, kind: "insurance", date: "2026-01-12", nextDate: "2027-01-12" });
  // budgets: ₹3,000 for the bike; ₹2,500.75 and ₹2,000 set before budgets carried a currency
  await a.as.mutation(api.vehicles.update, { id: bike, budgetMinor: 300_000 });
  await t.run(async (ctx) => { await ctx.db.patch(car, { budgetMinor: 250_075 }); await ctx.db.patch(van, { budgetMinor: 200_000 }); });
  const theirs = await b.as.mutation(api.fillUps.createManual, typed);

  const fills = async () => Promise.all([round, paise, cars, deleted, theirs].map(async (id) => { const f = (await t.run((ctx) => ctx.db.get(id)))!; return `${f.amountMinor} ${f.currency}`; }));
  const upkeep = async () => (await a.as.query(api.upkeep.list, {})).map((u) => `${u.amountMinor} ${u.currency}`);
  const budgets = async () => (await a.as.query(api.vehicles.list, {})).map((x) => `${x.budgetMinor} ${x.budgetCurrency}`);
  const start = { fills: await fills(), upkeep: await upkeep() };
  expect(start).toEqual({ fills: ["100000 INR", "150050 INR", "400000 INR", "200000 INR", "100000 INR"], upkeep: ["180000 INR", "undefined INR"] });

  // to yen, which has no decimals: 100000 paise are ¥1,000, and ₹1,500.50 and ₹2,500.75 are no yen figure
  expect((await a.as.query(api.settings.get, {})).currencyChosen).toBe(false);
  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  // the account is in yen, by the rider's own word under More: the app has no currency left to ask for
  expect(await a.as.query(api.settings.get, {})).toMatchObject({ currency: "JPY", currencyChosen: true });
  expect(await fills()).toEqual(["1000 JPY", "150050 INR", "4000 JPY", "2000 JPY", "100000 INR"]);
  expect(await upkeep()).toEqual(["1800 JPY", "undefined JPY"]);
  expect(await budgets()).toEqual(["3000 JPY", "250075 INR", "2000 JPY"]);
  expect((await b.as.query(api.settings.get, {})).currency).toBe("INR");
  // the fill-up is the one it was: only its amount and currency moved
  expect(await a.as.query(api.fillUps.get, { id: round })).toMatchObject({ status: "done", date: "2026-11-01", quantityMilli: 9430, vehicleId: bike });

  // on to dinars, which have three: ¥1,000 is 1,000,000 fils. What stayed in rupees is not in yen, so it stays again
  await a.as.mutation(api.currency.restate, { from: "JPY", to: "KWD" });
  expect(await fills()).toEqual(["1000000 KWD", "150050 INR", "4000000 KWD", "2000000 KWD", "100000 INR"]);
  expect(await upkeep()).toEqual(["1800000 KWD", "undefined KWD"]);
  expect(await budgets()).toEqual(["3000000 KWD", "250075 INR", "2000000 KWD"]);

  // and back to rupees: every figure is the one that was typed
  await a.as.mutation(api.currency.restate, { from: "KWD", to: "INR" });
  expect({ fills: await fills(), upkeep: await upkeep() }).toEqual(start);
  expect(await budgets()).toEqual(["300000 INR", "250075 INR", "200000 INR"]);
});

test("a fill-up in the currency its bill names is the bill's and stays, waiting or saved; one waiting in the account's changes; one sent to UnMoney changes here and stays sent", async () => {
  vi.useFakeTimers(); // no read is made behind the test: each is handed over below
  const { t, user, photo } = setup();
  const rider = await user("rider@x", { aiEnabled: true });
  const typedOne = await rider.as.mutation(api.fillUps.createManual, typed);
  await t.run((ctx) => ctx.db.patch(typedOne, { unMoneySentAt: 1_700_000_000_000 }));
  const make = async (date: string) => rider.as.mutation(api.fillUps.createFromPhotos, { date, photoIds: [await photo(rider.as)] });
  const apply = (fillUpId: Id<"fillUps">, fields: { amountMinor: number; quantityMilli?: number; currency?: string }, issues: string[] = []) => t.mutation(internal.fillUps.applyRead, { fillUpId, kinds: { bill: 1 }, printed: {}, issues, fields });
  // two bills that name dollars: one still waiting, one the rider has saved as it stands
  const held = await make("2026-11-02"), saved = await make("2026-11-03");
  await apply(held, { amountMinor: 4000, quantityMilli: 12_000, currency: "USD" });
  await apply(saved, { amountMinor: 5000, quantityMilli: 13_000, currency: "USD" });
  await rider.as.mutation(api.fillUps.update, { id: saved });
  // a bill that names no currency, its litres unread; and photos nobody has read yet: both waiting in the account's rupees
  const waiting = await make("2026-11-04"), unread = await make("2026-11-05");
  await apply(waiting, { amountMinor: 90_000 }, ["quantity"]);
  const rows = async (...ids: Id<"fillUps">[]) => Promise.all(ids.map(async (id) => { const f = (await rider.as.query(api.fillUps.get, { id }))!; return `${f.status} ${f.amountMinor} ${f.currency}`; }));
  expect(await rows(typedOne, held, saved, waiting, unread)).toEqual(["done 100000 INR", "review 4000 USD", "done 5000 USD", "review 90000 INR", "reading undefined INR"]);

  await rider.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  expect(await rows(typedOne, held, saved, waiting, unread)).toEqual(["done 1000 JPY", "review 4000 USD", "done 5000 USD", "review 900 JPY", "reading undefined JPY"]);
  // UnMoney has it as ₹1,000 and takes a fill-up once: it is still marked sent
  expect((await rider.as.query(api.fillUps.get, { id: typedOne }))?.unMoneySentAt).toBe(1_700_000_000_000);

  // the rider moves to dollars and keeps: the dollar bills are now in the account's currency, and are the bills' still
  await rider.as.mutation(api.settings.update, { currency: "USD" });
  const dollars = await rider.as.mutation(api.fillUps.createManual, { ...typed, date: "2026-11-20", amountMinor: 4500 });
  await rider.as.mutation(api.currency.restate, { from: "USD", to: "EUR" });
  expect(await rows(dollars, held, saved, typedOne)).toEqual(["done 4500 EUR", "review 4000 USD", "done 5000 USD", "done 1000 JPY"]);
  vi.useRealTimers();
});

test("the change with its amounts answers the account's owner, takes only a currency the app has, and does nothing a second time; an account that has moved elsewhere since is asked again", async () => {
  const { t, user } = setup();
  const a = await user("a@x");
  const id = await a.as.mutation(api.fillUps.createManual, typed);
  const now = async () => `${(await a.as.query(api.fillUps.get, { id }))?.amountMinor} ${(await a.as.query(api.fillUps.get, { id }))?.currency}, account ${(await a.as.query(api.settings.get, {})).currency}`;
  await expect(t.mutation(api.currency.restate, { from: "INR", to: "JPY" })).rejects.toThrow(/signed in/);
  await expect(a.as.mutation(api.currency.restate, { from: "INR", to: "XYZ" })).rejects.toThrow(/Unknown currency/);
  await a.as.mutation(api.currency.restate, { from: "INR", to: "INR" });
  expect(await now()).toBe("100000 INR, account INR");

  // another device moved the account to yen and kept the amounts, while this one was being asked: its answer still changes them
  await a.as.mutation(api.settings.update, { currency: "JPY" });
  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  expect(await now()).toBe("1000 JPY, account JPY");
  // a second tap finds nothing in rupees
  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  expect(await now()).toBe("1000 JPY, account JPY");

  // the rider was asked about yen to euros, and the account has moved to dollars since: nothing is changed
  await a.as.mutation(api.settings.update, { currency: "USD" });
  await expect(a.as.mutation(api.currency.restate, { from: "JPY", to: "EUR" })).rejects.toThrow(/changed since/);
  expect(await now()).toBe("1000 JPY, account USD");
});

test("a long log is changed a batch at a time: the account, its upkeep and its first fill-ups together, the rest right after, and a fill-up added meanwhile is left alone", async () => {
  vi.useFakeTimers(); // the later batches are scheduled: they run when the test lets them
  const { t, user } = setup();
  const a = await user("a@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  await a.as.mutation(api.upkeep.create, { vehicleId: bike, kind: "service", date: "2026-11-12", amountMinor: 180_000 });
  // 1,050 fill-ups in rupees, ₹1,000 and up; every seventh has paise, which yen cannot hold
  const amount = (i: number) => 100_000 + i * 100 + (i % 7 === 0 ? 50 : 0);
  await t.run(async (ctx) => {
    for (let i = 0; i < 1050; i++) await ctx.db.insert("fillUps", { userId: a.id, vehicleId: bike, status: "done", source: "manual", date: "2026-11-01", quantityMilli: 9430, amountMinor: amount(i), currency: "INR", fullTank: false, missedBefore: false, photoIds: [] });
  });
  const tally = async () => {
    const rows = await t.run((ctx) => ctx.db.query("fillUps").withIndex("by_userId", (q) => q.eq("userId", a.id)).collect());
    return { yen: rows.filter((f) => f.currency === "JPY").length, rupees: rows.filter((f) => f.currency === "INR").length, wrong: rows.filter((f, i) => i < 1050 && f.amountMinor !== (f.currency === "JPY" ? amount(i) / 100 : amount(i))).length };
  };

  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  // the first transaction: the account is in yen, its upkeep entry too, and the first 500 fill-ups that yen can hold (72 of them it cannot)
  expect((await a.as.query(api.settings.get, {})).currency).toBe("JPY");
  expect((await a.as.query(api.upkeep.list, {}))[0]).toMatchObject({ amountMinor: 1800, currency: "JPY" });
  expect(await tally()).toEqual({ yen: 428, rupees: 622, wrong: 0 });
  // typed now, in yen, while the rest are on their way
  const now = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike, date: "2026-11-20", amountMinor: 2400 });

  await t.finishAllScheduledFunctions(vi.runAllTimers);
  // every figure yen can hold is in yen, each the figure it was; the 150 with paise stay rupees; the new one is as typed
  expect(await tally()).toEqual({ yen: 901, rupees: 150, wrong: 0 });
  expect(await a.as.query(api.fillUps.get, { id: now })).toMatchObject({ amountMinor: 2400, currency: "JPY" });
  vi.useRealTimers();
});

test("an edit typed before a change of currency and sent after it is never read as the new currency's: a fill-up's lands in the currency it was typed in, an upkeep entry's cost is the same figure in the entry's own", async () => {
  const { user } = setup();
  const a = await user("a@x");
  const bike = await a.as.mutation(api.vehicles.create, { name: "Bike", kind: "bike", fuelType: "petrol", body: "cruiser" });
  const id = await a.as.mutation(api.fillUps.createManual, { ...typed, vehicleId: bike });
  const service = { kind: "service" as const, date: "2026-11-12" };
  const entry = await a.as.mutation(api.upkeep.create, { vehicleId: bike, ...service, amountMinor: 180_000 });
  const fill = async () => { const f = (await a.as.query(api.fillUps.get, { id }))!; return `${f.amountMinor} ${f.currency}`; };
  const cost = async () => { const [u] = await a.as.query(api.upkeep.list, {}); return `${u.amountMinor} ${u.currency}`; };
  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  expect([await fill(), await cost()]).toEqual(["1000 JPY", "1800 JPY"]);

  // A fill-up edit typed as ₹1,100.00 on a phone that was offline, and sent once the fill-up is in yen: stored as it was typed (fillUps.update),
  // ₹1,100 and not the ¥110,000 its 110000 would read as. It is in rupees again: one more amount for the question, which changes it when asked
  await a.as.mutation(api.fillUps.update, { id, amountMinor: 110_000, currency: "INR" });
  expect(await fill()).toBe("110000 INR");
  await a.as.mutation(api.currency.restate, { from: "INR", to: "JPY" });
  expect(await fill()).toBe("1100 JPY");
  // an edit of anything else leaves the amount in yen
  await a.as.mutation(api.fillUps.update, { id, note: "Highway" });
  expect(await fill()).toBe("1100 JPY");

  // An upkeep entry's currency changes in no other way, so its cost typed as ₹1,900.00 in a dialog left open is ¥1,900
  await a.as.mutation(api.upkeep.update, { id: entry, ...service, amountMinor: 190_000, currency: "INR" });
  expect(await cost()).toBe("1900 JPY");
  // ₹1,900.50 is no yen figure: the edit is refused, and nothing changes
  await expect(a.as.mutation(api.upkeep.update, { id: entry, ...service, amountMinor: 190_050, currency: "INR" })).rejects.toThrow(/another currency now/);
  expect(await cost()).toBe("1900 JPY");
  // typed in yen, or sent by a copy of the app that does not say: taken as it is
  await a.as.mutation(api.upkeep.update, { id: entry, ...service, amountMinor: 2100, currency: "JPY" });
  await a.as.mutation(api.upkeep.update, { id: entry, ...service, amountMinor: 2000 });
  expect(await cost()).toBe("2000 JPY");
  // saved with no cost, it has none, and stays in yen for when it gets one
  await a.as.mutation(api.upkeep.update, { id: entry, ...service, currency: "INR" });
  expect(await cost()).toBe("undefined JPY");
});

test("a vehicle's papers are read for every account while there is a key: 10 a month without AI, the fill-ups' 60 with it", async () => {
  const { t, user } = setup();
  const off = await user("off@x"), on = await user("on@x", { aiEnabled: true });
  const photo = new Uint8Array(10).buffer;
  const reads = () => t.run((ctx) => ctx.db.query("aiReads").collect());
  await expect(t.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).rejects.toThrow(/signed in/);
  expect(await off.as.query(api.users.me, {})).toMatchObject({ ai: false, docs: true });
  // a file that only says it is a PDF, a type the app never sends, and files over their size are refused before anything is counted
  const pdfOf = (size: number) => { const b = new Uint8Array(size); b.set(new TextEncoder().encode("%PDF-1.7")); return b.buffer; };
  await expect(on.as.action(api.ai.readVehicleDoc, { photo, mediaType: "application/pdf" })).rejects.toThrow(/cannot be read/);
  await expect(on.as.action(api.ai.readVehicleDoc, { photo, mediaType: "text/html" })).rejects.toThrow(/cannot be read/);
  await expect(on.as.action(api.ai.readVehicleDoc, { photo: new Uint8Array(2 * 1024 * 1024 + 1).buffer, mediaType: "image/webp" })).rejects.toThrow(/cannot be read/);
  await expect(on.as.action(api.ai.readVehicleDoc, { photo: pdfOf(4 * 1024 * 1024 + 1), mediaType: "application/pdf" })).rejects.toThrow(/cannot be read/);
  expect(await reads()).toHaveLength(0);

  const answer = { name: "Royal Enfield Meteor 350", plate: "MH12AB1234", fuel: "petrol", engineCc: 349.34, year: 2023, colour: null, body: "cruiser" };
  const sent: { type: string; source: { media_type: string } }[] = [];
  let pdfTokens = 1200;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).endsWith("/count_tokens")) return Response.json({ input_tokens: pdfTokens });
    sent.push(JSON.parse(String(init.body)).messages[0].content[0]);
    return Response.json({ id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 1000, output_tokens: 100 } });
  });
  expect(await on.as.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).toEqual({ name: "Royal Enfield Meteor 350", plate: "MH12AB1234", fuelType: "petrol", engineCc: 349, year: 2023, body: "cruiser" });
  const [row] = await reads();
  expect(row).toMatchObject({ userId: on.id, feature: "doc", outcome: "saved", attempts: 1, inputTokens: 1000, outputTokens: 100 });
  expect(row.costUsd).toBeGreaterThan(0);
  // nothing was saved but the count: the form is the rider's to finish
  expect(await on.as.query(api.vehicles.list, {})).toHaveLength(0);

  // a PDF is read too, sent as a document and not as an image
  expect(await on.as.action(api.ai.readVehicleDoc, { photo: pdfOf(2000), mediaType: "application/pdf" })).toMatchObject({ plate: "MH12AB1234" });
  expect(sent.map((c) => [c.type, c.source.media_type])).toEqual([["image", "image/webp"], ["document", "application/pdf"]]);
  // one too long is counted and told so, and is never sent to be read
  pdfTokens = 30_001;
  await expect(on.as.action(api.ai.readVehicleDoc, { photo: pdfOf(2000), mediaType: "application/pdf" })).rejects.toThrow(/too long/);
  expect(sent).toHaveLength(2);
  pdfTokens = 1200;
  // one the API cannot open (a password on it) says so, and the call is still counted
  vi.stubGlobal("fetch", async () => Response.json({ type: "error", error: { type: "invalid_request_error", message: "Could not process PDF" } }, { status: 400 }));
  await expect(on.as.action(api.ai.readVehicleDoc, { photo: pdfOf(2000), mediaType: "application/pdf" })).rejects.toThrow(/password/);
  expect((await reads()).map((r) => r.outcome)).toEqual(["saved", "saved", "unreadable", "error"]);

  // an account with AI on shares the month's cap with its fill-up reads
  await t.run(async (ctx) => { for (let i = 4; i < READ_MONTHLY_CAP; i++) await ctx.db.insert("aiReads", { ...row, _id: undefined, _creationTime: undefined } as never); });
  await expect(on.as.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).rejects.toThrow(/used up/);

  // an account without AI is read for too, ten times a month
  vi.stubGlobal("fetch", async () => Response.json({ id: "msg_2", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 1000, output_tokens: 100 } }));
  for (let i = 0; i < 10; i++) expect(await off.as.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).toMatchObject({ plate: "MH12AB1234" });
  await expect(off.as.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).rejects.toThrow(/used up/);
  expect((await reads()).filter((r) => r.userId === off.id)).toHaveLength(10);
  // and its fill-up photos are still not read by AI
  expect((await off.as.query(api.users.me, {}))?.ai).toBe(false);

  // with no key on the deployment nobody is read for
  delete process.env.ANTHROPIC_API_KEY;
  expect((await off.as.query(api.users.me, {}))?.docs).toBe(false);
  await expect(on.as.action(api.ai.readVehicleDoc, { photo, mediaType: "image/webp" })).rejects.toThrow(/not on for this account/);
  vi.unstubAllGlobals();
});
