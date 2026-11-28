/**
 * Reading a fill-up's photos on the device, with no AI: for accounts Claude does not read for, and
 * when it cannot (the monthly cap, a failed read). The photo's own details first (src/lib/exif.ts),
 * then the bill's text, then, on a photo with no amount on it, the odometer. Whatever is found
 * fills the form for the rider to check; nothing is saved from here. The engine (src/lib/ocr.ts)
 * is its own chunk, loaded the first time it is needed.
 */
import { plateKey } from "@convex/lib/vehicles";
import { bump } from "./counters";
import { isBill, pickOdometer, readBill, type BillRead } from "./fuelText";

export type DeviceRead = BillRead & { odometerM?: number };
/** The fields a read can fill, as the form names them. */
export const filledOf = (r: DeviceRead): string[] => (["amountMinor", "quantityMilli", "date", "odometerM", "stationName"] as const).filter((k) => r[k] !== undefined);

/** The form's fields a read filled, each marked for the rider to check. */
export const marksOf = (r: DeviceRead, vehicles: { plate?: string; deletedAt?: number }[]): string[] => [...filledOf(r), ...(r.time ? ["time"] : []), ...(vehicleByPlate(vehicles, r.vehicleNo) ? ["vehicleId"] : [])];

type Neighbours = { prevOdometerM?: number; nextOdometerM?: number };

/** The rider's vehicle with the plate a bill prints, if they have one. */
export function vehicleByPlate<V extends { plate?: string; deletedAt?: number }>(vehicles: V[], plate: string | undefined): V | undefined {
  return plate ? vehicles.find((v) => !v.deletedAt && v.plate && plateKey(v.plate) === plateKey(plate)) : undefined;
}

/** The odometers of a vehicle's fill-ups on the days before and after `date`, as the server compares them (convex/fillUps.ts). */
export function odometersAround(fills: { _id: string; vehicleId: string; status: string; date: string; odometerM?: number }[], vehicleId: string, date: string, except?: string): Neighbours {
  const read = fills.filter((f) => f.vehicleId === vehicleId && f._id !== except && f.status === "done" && f.odometerM !== undefined).sort((a, b) => a.date.localeCompare(b.date));
  return { prevOdometerM: read.findLast((f) => f.date < date)?.odometerM, nextOdometerM: read.find((f) => f.date > date)?.odometerM };
}

/**
 * Bills first, on every photo; then the odometer, on the photos that were not a bill. In that
 * order because the bill's date (and its vehicle number, when it has one) decides which fill-ups
 * the reading must sit between: `around` answers that for what the bills said.
 */
export async function readOnDevice(photos: Blob[], ctx: { today: string; currency: string; around: (bill: BillRead) => Neighbours }): Promise<DeviceRead> {
  const out: DeviceRead = {};
  try {
    const { readText, readDigits, readDisplay } = await import("./ocr");
    const others: Blob[] = [];
    for (const photo of photos) {
      const bill = await readText<BillRead>(photo, (lines) => { const value = readBill(lines, ctx.today, ctx.currency); return { found: !!value.amountMinor, value }; }, {});
      // a dashboard has words on it too (the maker's name): only a bill is believed about a station
      if (!isBill(bill)) { others.push(photo); continue; }
      // the first photo to give each field wins: a second bill photo does not overwrite the first
      for (const k of Object.keys(bill) as (keyof BillRead)[]) if (out[k] === undefined && bill[k] !== undefined) (out as Record<string, unknown>)[k] = bill[k];
    }
    const near = ctx.around(out);
    for (const photo of others) {
      // plain digits first; then the segmented digits of an LCD, which need a reader of their own
      const m = pickOdometer(await readDigits(photo), near) ?? pickOdometer(await readDisplay(photo), near);
      if (m !== null) { out.odometerM = m; break; }
    }
  } catch {
    // the engine could not load (first use with no signal): the form opens empty
  }
  bump("deviceReads");
  bump("deviceFieldsFound", filledOf(out).length);
  return out;
}
