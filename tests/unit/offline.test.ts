import { expect, test } from "vitest";
import { applyOp, withMappedIds, type Fill, type Settings, type Station, type Vehicle } from "@/offline/overlay";
import { SPECS, withCurrency, type PrepareCtx } from "@/offline/specs";
import { OfflineStore } from "@/offline/store";
import type { Op } from "@/offline/types";

const me = { id: "user1", ai: false };
const settings = { currency: "INR", efficiencyUnit: "km/l", theme: "system", fullTankDefault: true, currentVehicleId: "veh1", unmoney: null } as unknown as Settings;
const vehicle = { _id: "veh1", _creationTime: 1, userId: "user1", name: "Activa", kind: "scooter", fuelType: "petrol", order: 0 } as unknown as Vehicle;
const cached: Record<string, unknown> = { "settings:get": settings, "vehicles:list": [vehicle] };
const ctx: PrepareCtx = { me, read: (name) => cached[name] };

let seq = 0;
/** What the sync engine does with a call made offline: prepare it, and queue the op. */
function queue(fn: string, args: Record<string, unknown>): Op {
  const p = SPECS[fn].prepare(args, ctx);
  return { id: `op_${++seq}`, seq, fn, args: p.args, tempId: p.tempId, extra: p.extra, me, createdAt: 1000 + seq, attempts: 0 };
}
const typed = { date: "2026-11-27", quantityMilli: 9430, amountMinor: 100_000, fullTank: false };
const list = (ops: Op[], base: Fill[] = []) => ops.reduce((v, op) => applyOp(op, { name: "fillUps:list", args: {} }, v) as Fill[], base);

test("a fill-up typed offline shows at once, on the current vehicle, in the account's currency", () => {
  const op = queue("fillUps:createManual", { ...typed, odometerM: 12_410_000, lat: 12.9, lng: 77.6 });
  const [f] = list([op]);
  expect(f).toMatchObject({ _id: op.tempId, status: "done", source: "manual", vehicleId: "veh1", currency: "INR", amountMinor: 100_000, odometerM: 12_410_000, lat: 12.9, locationSource: "device", photoIds: [] });
  expect(f._id.startsWith("tmp_")).toBe(true);
});

test("a fill-up read on the device and saved offline carries what the read saw, as the server will keep it", () => {
  // so its litres count as printed at once, and not only once it has synced (convex/lib/mileage.ts, litresPrinted)
  const op = queue("fillUps:createManual", { ...typed, source: "device", photoKeys: ["blob1"], printed: { amountMinor: "100000", quantityMilli: "9430" } });
  expect(list([op])[0]).toMatchObject({ source: "device", read: { kinds: {}, printed: { amountMinor: "100000", quantityMilli: "9430" }, issues: [] } });
  // typed, or photographed for AI to read: nothing was read yet
  expect(list([queue("fillUps:createManual", typed)])[0]).not.toHaveProperty("read");
  expect(list([queue("fillUps:createFromPhotos", { date: "2026-11-27", photoIds: [] })])[0]).not.toHaveProperty("read");
});

test("a typed fill-up goes with the currency it was typed in, and shows in it before it syncs", () => {
  // typed as ¥1,500 on a form in yen while this device knows the account as one in rupees: a fill-up being fixed (src/pages/Add.tsx)
  const op = queue("fillUps:createManual", { ...typed, amountMinor: 1500, currency: "JPY" });
  expect(op.args.currency).toBe("JPY");
  expect(list([op])[0]).toMatchObject({ amountMinor: 1500, currency: "JPY" });
  // photos carry no amount and name no currency: the row is in the account's until it is read
  const photos = queue("fillUps:createFromPhotos", { date: "2026-11-27", photoIds: [] });
  expect(photos.args).not.toHaveProperty("currency");
  expect(list([photos])[0].currency).toBe("INR");
});

test("a typed fill-up queued by a copy of the app from before amounts went with their currency is sent with the one its op kept", () => {
  // as that copy queued it: the currency the form was in is only in `extra`, where the overlay reads it
  const old = queue("fillUps:createManual", typed);
  expect(old.args).not.toHaveProperty("currency");
  expect(withCurrency(old, old.args)).toEqual({ ...typed, currency: "INR" });
  // one that names its currency is sent as it is, and so is a fill-up from photos, whose mutation takes none
  const named = queue("fillUps:createManual", { ...typed, currency: "JPY" });
  expect(withCurrency(named, named.args)).toBe(named.args);
  const photos = queue("fillUps:createFromPhotos", { date: "2026-11-27", photoIds: [] });
  expect(withCurrency(photos, photos.args)).toBe(photos.args);
});

test("photos taken offline stay on the device: their keys never reach the server's arguments", () => {
  const op = queue("fillUps:createFromPhotos", { date: "2026-11-27", photoIds: [], photoKeys: ["photo_a", "photo_b"] });
  expect(op.args).not.toHaveProperty("photoKeys");
  expect(op.extra?.blobKeys).toEqual(["photo_a", "photo_b"]);
  const [f] = list([op]);
  // waiting to be read, counted in no figure, with its photos to show from the device
  expect(f).toMatchObject({ status: "reading", source: "photo", fullTank: true, localPhotos: ["photo_a", "photo_b"] });
});

test("an edit, a delete and an undo made offline all show", () => {
  const made = queue("fillUps:createManual", typed);
  const id = made.tempId!;
  const edited = list([made, queue("fillUps:update", { id, amountMinor: 120_000, odometerM: 12_500_000, note: "highway" })]);
  expect(edited[0]).toMatchObject({ amountMinor: 120_000, odometerM: 12_500_000, note: "highway" });
  const cleared = list([made, queue("fillUps:update", { id, odometerM: 12_500_000 }), queue("fillUps:update", { id, odometerM: null, stationId: null })]);
  expect(cleared[0].odometerM).toBeUndefined();
  expect(cleared[0].stationSetBy).toBe("user");

  const gone = list([made, queue("fillUps:remove", { id })]);
  expect(gone).toEqual([]);
  const restore = queue("fillUps:restore", { id, prev: edited[0] });
  // the fill-up handed over for the undo is not sent to the server
  expect(restore.args).toEqual({ id });
  expect(list([made, queue("fillUps:remove", { id }), restore])).toHaveLength(1);
});

test("a fill-up that needed a look becomes complete once it has an amount and a quantity", () => {
  const waiting = { _id: "f1", status: "review", vehicleId: "veh1", date: "2026-11-27", photoIds: [], fullTank: false, missedBefore: false } as unknown as Fill;
  const [f] = list([queue("fillUps:update", { id: "f1", amountMinor: 100_000, quantityMilli: 9430 })], [waiting]);
  expect(f.status).toBe("done");
});

test("an amount typed in an edit made offline shows in the currency it was typed in", () => {
  // photos waiting to be read, made while the account was in rupees; the rider types the numbers under "Amount (¥)"
  const waiting = { _id: "f1", status: "reading", vehicleId: "veh1", date: "2026-11-27", currency: "INR", photoIds: [], fullTank: false, missedBefore: false } as unknown as Fill;
  expect(list([queue("fillUps:update", { id: "f1", amountMinor: 1500, quantityMilli: 9430, currency: "JPY" })], [waiting])[0]).toMatchObject({ status: "done", amountMinor: 1500, currency: "JPY" });
  // an edit with no amount, or from a copy of the app that names no currency, leaves the fill-up's own
  expect(list([queue("fillUps:update", { id: "f1", note: "highway", currency: "JPY" })], [waiting])[0].currency).toBe("INR");
  expect(list([queue("fillUps:update", { id: "f1", amountMinor: 1500 })], [waiting])[0].currency).toBe("INR");
});

test("once the server gives a real id, queued edits follow it", () => {
  const made = queue("fillUps:createManual", typed);
  const edit = queue("fillUps:update", { id: made.tempId, note: "later" });
  const server = [{ _id: "real1", status: "done", vehicleId: "veh1", date: "2026-11-27", photoIds: [], fullTank: false, missedBefore: false } as unknown as Fill];
  const mapped = withMappedIds(edit, { [made.tempId!]: "real1" });
  expect(mapped.args.id).toBe("real1");
  expect((applyOp(mapped, { name: "fillUps:list", args: {} }, server) as Fill[])[0].note).toBe("later");
});

test("a vehicle added offline is listed and becomes the current one", () => {
  const op = queue("vehicles:create", { name: "Bullet", kind: "bike", fuelType: "petrol", tankMilli: 13_500 });
  const vehicles = applyOp(op, { name: "vehicles:list", args: {} }, [vehicle]) as Vehicle[];
  expect(vehicles.map((v) => v.name)).toEqual(["Activa", "Bullet"]);
  expect((applyOp(op, { name: "settings:get", args: {} }, settings) as Settings).currentVehicleId).toBe(op.tempId);
  // the flow's details ride along, and a null clears one
  const styled = applyOp(queue("vehicles:update", { id: "veh1", body: "scooter", color: "#b3261e", plate: "KA 01 AB 1234", tankMilli: null }), { name: "vehicles:list", args: {} }, [{ ...vehicle, tankMilli: 5300 }]) as Vehicle[];
  expect(styled[0]).toMatchObject({ name: "Activa", body: "scooter", color: "#b3261e", plate: "KA 01 AB 1234" });
  expect(styled[0].tankMilli).toBeUndefined();
  const archived = applyOp(queue("vehicles:setArchived", { id: "veh1", archived: true }), { name: "vehicles:list", args: {} }, vehicles) as Vehicle[];
  expect(archived[0].deletedAt).toBeDefined();
});

test("a vehicle deleted offline goes at once, with its fill-ups, and stops being the current one", () => {
  const op = queue("vehicles:remove", { id: "veh1" });
  expect(applyOp(op, { name: "vehicles:list", args: {} }, [vehicle, { ...vehicle, _id: "veh2" }])).toHaveLength(1);
  const fills = [{ _id: "f1", vehicleId: "veh1" }, { _id: "f2", vehicleId: "veh2" }] as unknown as Fill[];
  expect((applyOp(op, { name: "fillUps:list", args: {} }, fills) as Fill[]).map((f) => f._id)).toEqual(["f2"]);
  expect((applyOp(op, { name: "settings:get", args: {} }, { ...settings, currentVehicleId: "veh1" }) as Settings).currentVehicleId).toBeNull();
  expect((applyOp(op, { name: "settings:get", args: {} }, { ...settings, currentVehicleId: "veh2" }) as Settings).currentVehicleId).toBe("veh2");
});

test("settings and station names changed offline show", () => {
  expect(applyOp(queue("settings:update", { efficiencyUnit: "l/100km" }), { name: "settings:get", args: {} }, settings)).toMatchObject({ efficiencyUnit: "l/100km", currency: "INR" });
  // a currency given offline is the rider's answer at once, so the app does not ask again before it has synced; any other setting is not one
  const unasked = { ...settings, currencyChosen: false };
  expect(applyOp(queue("settings:chooseCurrency", { currency: "JPY" }), { name: "settings:get", args: {} }, unasked)).toMatchObject({ currency: "JPY", currencyChosen: true });
  expect(applyOp(queue("settings:update", { currency: "JPY" }), { name: "settings:get", args: {} }, unasked)).toMatchObject({ currency: "JPY", currencyChosen: true });
  expect(applyOp(queue("settings:update", { theme: "dark" }), { name: "settings:get", args: {} }, unasked)).toMatchObject({ currency: "INR", currencyChosen: false });
  // the question's answer counts once, as on the server: one queued after the account was answered changes nothing
  expect(applyOp(queue("settings:chooseCurrency", { currency: "JPY" }), { name: "settings:get", args: {} }, { ...settings, currency: "KWD", currencyChosen: true })).toMatchObject({ currency: "KWD" });
  // a style choice made offline: the one changed shows, the others stay
  const styled = applyOp(queue("settings:update", { accent: "blue", trueBlack: true }), { name: "settings:get", args: {} }, { ...settings, tint: "sage" });
  expect(styled).toMatchObject({ accent: "blue", trueBlack: true, tint: "sage", theme: "system" });
  expect(applyOp(queue("settings:update", { tint: "plain", pattern: "dots", corners: "round" }), { name: "settings:get", args: {} }, styled)).toMatchObject({ accent: "blue", tint: "plain", pattern: "dots", corners: "round" });
  const station = { _id: "st1", _creationTime: 1, userId: "user1", googleName: "HP Petrol Pump" } as unknown as Station;
  const renamed = applyOp(queue("stations:rename", { id: "st1", name: "Home pump" }), { name: "stations:list", args: {} }, [station]) as Station[];
  expect(renamed[0].customName).toBe("Home pump");
  const custom = queue("stations:chooseCustom", { fillUpId: "f1", name: "Uncle's pump" });
  expect((applyOp(custom, { name: "stations:list", args: {} }, [station]) as Station[]).map((s) => s.customName)).toEqual([undefined, "Uncle's pump"]);
});

test("a query with nothing cached yet is left alone, and unknown queries pass through", () => {
  const op = queue("fillUps:createManual", typed);
  expect(applyOp(op, { name: "fillUps:list", args: {} }, undefined)).toBeUndefined();
  expect(applyOp(op, { name: "users:me", args: {} }, { id: "user1" })).toEqual({ id: "user1" });
});

test("every write that changes what a screen shows can be made offline", () => {
  expect(Object.keys(SPECS).sort()).toEqual([
    "fillUps:createFromPhotos", "fillUps:createManual", "fillUps:remove", "fillUps:restore", "fillUps:update",
    "settings:chooseCurrency", "settings:update", "stations:chooseCustom", "stations:rename", "vehicles:create", "vehicles:remove", "vehicles:setArchived", "vehicles:update",
  ]);
  for (const fn of ["fillUps:createManual", "fillUps:createFromPhotos", "vehicles:create", "stations:chooseCustom"]) expect(SPECS[fn].clientKey, fn).toBe(true);
});

test("a fill-up the server refuses is kept to be fixed, but not one refused after the device was signed out", async () => {
  const store = new OfflineStore();
  await store.hydrated;
  const refused = queue("fillUps:createManual", typed);
  await store.enqueue(refused);
  await store.park(refused, "The odometer cannot go backwards");
  expect(store.failed.map((f) => f.op.id)).toEqual([refused.id]);
  expect(store.outbox).toEqual([]);

  // signed out while this one was on its way to the server: the answer comes after the device was wiped
  const late = queue("fillUps:createManual", typed);
  await store.enqueue(late);
  await store.wipe();
  await store.park(late, "You need to be signed in");
  expect(store.failed).toEqual([]);
});
