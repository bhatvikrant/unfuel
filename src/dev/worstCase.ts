/**
 * Dev only (src/offline/context.tsx answers from here only under import.meta.env.DEV): the data the screens are
 * built from, swapped at the query boundary for a worst case, an empty account, one of everything, or 1,000
 * fill-ups. Flipped from the toggle at the foot of the screen (DataToggle.tsx) or with `?data=worst` in the address.
 * Every value is one a real rider could produce, or the longest the server keeps (convex/vehicles.ts, stations.ts,
 * upkeep.ts). Writes still go to the real server and fail there: these screens are for looking at.
 */
import { useSyncExternalStore } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@convex/_generated/api";
import { todayISO } from "@/lib/format";

export const MODES = [["demo", "Demo"], ["worst", "Worst case"], ["empty", "Empty"], ["one", "One"], ["huge", "1,000 rows"]] as const;
export type DataMode = (typeof MODES)[number][0];

type Me = FunctionReturnType<typeof api.users.me>;
type Settings = FunctionReturnType<typeof api.settings.get>;
type Vehicle = FunctionReturnType<typeof api.vehicles.list>[number];
type Fill = FunctionReturnType<typeof api.fillUps.list>[number];
type Station = FunctionReturnType<typeof api.stations.list>[number];
type Upkeep = FunctionReturnType<typeof api.upkeep.list>[number];
type Data = { me: Me; settings: Settings; vehicles: Vehicle[]; fills: Fill[]; stations: Station[]; upkeep: Upkeep[] };

const KEY = "unfuel:data";
const listeners = new Set<() => void>();
const isMode = (s: string | null): s is DataMode => MODES.some(([m]) => m === s);
function initial(): DataMode {
  const asked = new URLSearchParams(location.search).get("data");
  if (isMode(asked)) sessionStorage.setItem(KEY, asked);
  // kept for the tab: a link inside the app drops the address's ?data=
  const kept = sessionStorage.getItem(KEY);
  return isMode(kept) ? kept : "demo";
}
let mode: DataMode | null = null;
const current = () => (mode ??= initial());

export function setDataMode(next: DataMode) {
  mode = next;
  sessionStorage.setItem(KEY, next);
  const url = new URL(location.href);
  if (next === "demo") url.searchParams.delete("data");
  else url.searchParams.set("data", next);
  // react-router keeps its own state in the entry: replaced with the address only, Back still works
  history.replaceState(history.state, "", url);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
export const useDataMode = () => useSyncExternalStore(subscribe, current);

const id = <T>(s: string) => s as T;
const ago = (days: number) => todayISO(new Date(Date.now() - days * 86_400_000));
const at = (days: number) => Date.now() - days * 86_400_000;
const USER = "dev_user" as Fill["userId"];

function vehicle(_id: string, name: string, extra: Partial<Vehicle> = {}): Vehicle {
  return { _id: id(_id), _creationTime: at(800), userId: USER, name, kind: "car", fuelType: "diesel", body: "suv", order: 0, ...extra };
}
/** The account, its vehicles and stations, as every fixture shares them. Built when asked, not at load: nothing here runs, or ships, outside dev. */
function cast() {
  const me: NonNullable<Me> = {
    id: USER, createdAt: at(900), ai: true, docs: true, superadmin: false, places: true,
    // a ZWJ emoji first (half a surrogate pair for .slice(0, 1)), a long double surname, an unbreakable address, a photo that 404s
    name: "👩🏽‍💻 Priya Venkatanarasimharajuvaripeta",
    email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    image: "/dev-avatar-that-404s.png",
  };
  const settings: Settings = {
    currency: "INR", currencyChosen: true, efficiencyUnit: "km/l", theme: "system", fullTankDefault: true,
    accent: "neutral", tint: "plain", pattern: "none", corners: "soft", trueBlack: false, currentVehicleId: id("dev_v_long"), unMoney: { tail: "9f2c", auto: false },
  };
  // the longest name the server keeps (40), a one-letter one, an unbreakable compound, and an archived one
  const LONG = vehicle("dev_v_long", "Mahindra Scorpio-N Z8L Diesel 4WD AT 7S", { color: "#7a1f2b", plate: "MH 12 AB 1234", tankMilli: 57_000, budgetMinor: 3_000_000 });
  const fleet: Vehicle[] = [
    LONG,
    vehicle("dev_v_j", "J", { kind: "bike", fuelType: "petrol", body: "commuter", order: 1 }),
    vehicle("dev_v_de", "Motorradfahrschulfahrzeug", { kind: "bike", fuelType: "petrol", body: "sport", order: 2, plate: "KA 05 MN 9087" }),
    vehicle("dev_v_old", "Dad’s old Bajaj Chetak, sold in 2023", { kind: "scooter", fuelType: "petrol", body: "scooter", order: 3, deletedAt: at(300) }),
  ];

  function station(_id: string, s: Partial<Station>): Station {
    return { _id: id(_id), _creationTime: at(700), userId: USER, lat: 19.17, lng: 72.85, ...s };
  }
  const stations: Station[] = [
    station("dev_s_google", {
      placeId: "dev-place", googleFetchedAt: Date.now(), billBrand: "Indian Oil",
      googleName: "Indian Oil - COCO Outlet, Western Express Highway, Goregaon East",
      googleAddress: "Survey No. 254/2, Opp. Oberoi Mall, Western Express Hwy, Goregaon East, Mumbai, Maharashtra 400063",
    }),
    station("dev_s_bill", { billName: "BHARAT PETROLEUM CORPN LTD - M/S SHREE GANESH AUTOMOBILES", billBrand: "Bharat Petroleum", billAddress: "Plot 7, MIDC, Andheri (E)" }),
    // Devanagari: the tall marks above and below the line, inside one-line boxes
    station("dev_s_hindi", { billName: "हिंदुस्तान पेट्रोलियम - श्री साईं फ्यूल्स", billBrand: "HP" }),
    station("dev_s_q", { customName: "Q" }),
    // nothing to name it by: "Fuel station"
    station("dev_s_none", {}),
  ];
  return { me, settings, LONG, fleet, stations };
}

/** `n` fill-ups `every` days apart, newest first, about 430 km a tank: the newest odometer well past 2 lakh km. */
function fills(vehicleId: string, n: number, every: number, stationIds: (string | undefined)[]): Fill[] {
  return Array.from({ length: n }, (_, i) => {
    const litres = 38 + ((i * 7) % 18) + 0.37;
    const paisePerLitre = 8_950 + Math.floor((n - i) / 4) * 15;
    const days = i * every + (i % 3);
    return {
      _id: id(`dev_f_${vehicleId}_${i}`), _creationTime: at(days), userId: USER, vehicleId: id(vehicleId), status: "done", source: "manual",
      date: ago(days), time: i % 4 ? `${String(7 + (i % 14)).padStart(2, "0")}:${String((i * 13) % 60).padStart(2, "0")}` : undefined,
      odometerM: (248_900 - i * 430 - ((i * 37) % 90)) * 1000, quantityMilli: Math.round(litres * 1000), amountMinor: Math.round(litres * paisePerLitre),
      currency: "INR", fullTank: i % 9 !== 4, missedBefore: i === 17, stationId: stationIds[i % stationIds.length] as Fill["stationId"], photoIds: [],
    } satisfies Fill;
  });
}

function worst(): Data {
  const { me, settings, LONG, fleet, stations } = cast();
  const ids = stations.map((s) => s._id as string);
  const list = fills(LONG._id, 40, 9, [...ids, undefined]);
  // the newest: a long note with a line break in it; one paid in another currency, left out of the cost figures
  list[0] = { ...list[0], note: "Highway trip to Pune and back.\nTyre pressure checked, AC was on the whole way, two people and luggage." };
  list[6] = { ...list[6], currency: "KWD", amountMinor: 12_750 };
  const pending: Fill[] = [
    { ...list[0], _id: id("dev_f_review"), date: ago(0), status: "review", source: "photo", amountMinor: undefined, odometerM: undefined, photoIds: [], read: { kinds: {}, printed: {}, issues: ["amount", "mismatch", "odometer"] } },
    { ...list[0], _id: id("dev_f_reading"), date: ago(0), status: "reading", source: "photo", note: undefined, photoIds: [] },
  ];
  const upkeep: Upkeep[] = [
    // overdue, at the 60 characters a name keeps
    { _id: id("dev_u_ins"), _creationTime: at(400), userId: USER, vehicleId: LONG._id, kind: "insurance", title: "Comprehensive + zero-dep + engine protect, ICICI Lombard 2y", date: ago(400), amountMinor: 3_845_000, currency: "INR", nextDate: ago(35) },
    { _id: id("dev_u_svc"), _creationTime: at(60), userId: USER, vehicleId: LONG._id, kind: "service", title: "Servicing at 2,40,000 km with clutch plate and flywheel", date: ago(60), amountMinor: 2_489_950, currency: "INR", odometerM: 240_000_000, nextOdometerM: 250_000_000, note: "Clutch plate, pressure plate and release bearing replaced. Flywheel resurfaced. Engine oil 5W-30 synthetic, oil filter, air filter, cabin filter, diesel filter. Wheel alignment and balancing. Brake fluid flushed. Coolant topped up. Wipers replaced, both front. AC gas recharged and the condenser cleaned, which they said was the cause of the weak cooling in May. Next service at 2,50,000 km or in a year, whichever comes first." },
    { _id: id("dev_u_puc"), _creationTime: at(170), userId: USER, vehicleId: LONG._id, kind: "emission", date: ago(170), amountMinor: 40_000, currency: "INR", nextDate: ago(-12) },
    // a reminder with no cost
    { _id: id("dev_u_tyre"), _creationTime: at(30), userId: USER, vehicleId: LONG._id, kind: "tyres", date: ago(30), currency: "INR", nextDate: ago(-200) },
    { _id: id("dev_u_ac"), _creationTime: at(10), userId: USER, vehicleId: LONG._id, kind: "repair", title: "AC", date: ago(10), amountMinor: 120_000, currency: "KWD" },
  ];
  return { me, settings, vehicles: fleet, fills: [...pending, ...list, ...fills("dev_v_j", 3, 20, [undefined])], stations, upkeep };
}

const DATA: Record<Exclude<DataMode, "demo">, () => Data> = {
  worst,
  empty: () => { const { me, settings, LONG } = cast(); return { me: { ...me, name: "Jo", email: "a@b.test", image: null }, settings, vehicles: [{ ...LONG, name: "Car", budgetMinor: undefined }], fills: [], stations: [], upkeep: [] }; },
  one: () => { const { me, settings, LONG, stations } = cast(); return {
    me: { ...me, name: null, image: null }, settings, vehicles: [LONG], stations: [stations[0]],
    fills: fills(LONG._id, 1, 0, [stations[0]._id]),
    upkeep: [{ _id: id("dev_u_one"), _creationTime: at(5), userId: USER, vehicleId: LONG._id, kind: "service", date: ago(5), amountMinor: 450_000, currency: "INR", nextDate: ago(-20) }],
  }; },
  huge: () => { const { LONG, stations } = cast(); return { ...worst(), fills: fills(LONG._id, 1000, 2, stations.map((s) => s._id)) }; },
};

const built = new Map<DataMode, Data>();
/** What a query answers in the mode the toggle is on; undefined in Demo, or for a query this does not cover (the live answer stands). */
export function useFixture(name: string, args: unknown): unknown {
  const m = useDataMode();
  if (m === "demo") return undefined;
  if (!built.has(m)) built.set(m, DATA[m]());
  const d = built.get(m)!;
  switch (name) {
    case "users:me": return d.me;
    case "settings:get": return d.settings;
    case "vehicles:list": return d.vehicles;
    case "fillUps:list": return d.fills;
    case "stations:list": return d.stations;
    case "upkeep:list": return d.upkeep;
    case "fillUps:get": {
      const f = d.fills.find((x) => x._id === (args as { id?: string } | undefined)?.id);
      return f ? { ...f, photoUrls: [] } : null;
    }
    default: return undefined;
  }
}
