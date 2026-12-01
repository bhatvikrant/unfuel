/**
 * Everything the screens show, worked out once from the few queries the app keeps (and caches for
 * offline use): the current vehicle, its fill-ups, and the mileage figures built on them
 * (convex/lib/mileage.ts). Nothing here asks the server for a number.
 */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { brandFigures, dip, facts, headline, litresPrinted, lowTank, months, nextFill, reaches, stationFigures, stretches, total, type Fill as MileageFill, type Stretch } from "@convex/lib/mileage";
import { stationBrand } from "@convex/lib/stations";
import { dues } from "@convex/lib/upkeep";
import { hasVehicle } from "@convex/lib/vehicles";
import { useQuery } from "./convex";
import { leftOutText } from "./format";
import type { LocalFill, Settings, Station, Vehicle } from "@/offline/overlay";
import { currencyOpen } from "@/lib/firstCurrency";

export type { LocalFill as Fill, Station, Vehicle, Settings };

const toMileage = (f: LocalFill): MileageFill => ({
  id: f._id, date: f.date, time: f.time, odometerM: f.odometerM, quantityMilli: f.quantityMilli ?? 0, printed: litresPrinted(f), amountMinor: f.amountMinor ?? 0, currency: f.currency,
  fullTank: f.fullTank, missedBefore: f.missedBefore, stationId: f.stationId, createdAt: f._creationTime,
});

function useCompute() {
  const me = useQuery(api.users.me);
  const settings = useQuery(api.settings.get);
  const vehicles = useQuery(api.vehicles.list);
  const allFills = useQuery(api.fillUps.list) as LocalFill[] | undefined;
  const stations = useQuery(api.stations.list);
  const allUpkeep = useQuery(api.upkeep.list);

  return useMemo(() => {
    const live = (vehicles ?? []).filter((v) => !v.deletedAt);
    const vehicle = live.find((v) => v._id === settings?.currentVehicleId) ?? live[0] ?? null;
    const mine = (allFills ?? []).filter((f) => vehicle && f.vehicleId === vehicle._id);
    // newest first, as every list shows them
    const fills = [...mine].sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || b._creationTime - a._creationTime);
    const done = fills.filter((f) => f.status === "done").map(toMileage);
    const list = stretches(done);
    const currency = settings?.currency ?? "INR";
    const stationById = new Map((stations ?? []).map((s) => [s._id as string, s]));
    // newest first, as the fill-ups are
    const upkeep = (allUpkeep ?? []).filter((u) => vehicle && u.vehicleId === vehicle._id).sort((a, b) => b.date.localeCompare(a.date) || b._creationTime - a._creationTime);
    return {
      loading: me === undefined || settings === undefined || vehicles === undefined || allFills === undefined,
      /** The stations and the upkeep log load after the rest: until they have, their screens show no "nothing yet". */
      stationsReady: stations !== undefined,
      upkeepReady: allUpkeep !== undefined,
      me: me ?? null,
      settings,
      /** The account is still to be asked its currency (components/CurrencyAsk.tsx). Undefined until that is known: the shell waits, so the question never arrives over a screen in use. */
      currencyOpen: currencyOpen(settings, allFills ?? [], allUpkeep, vehicles ?? []),
      vehicles: vehicles ?? [],
      /** Whether the account has a vehicle to track, a live one that was set up: until it has, the app shows nothing but the steps of adding one. */
      hasVehicle: hasVehicle(vehicles ?? []),
      vehicle,
      stations: stations ?? [],
      stationById,
      allFills: allFills ?? [],
      /** Every vehicle's upkeep entries: whether one is still there at all, and what a change of currency asks about (`upkeep` below is the current vehicle's). */
      allUpkeep: allUpkeep ?? [],
      /** The current vehicle's fill-ups, newest first, whatever their state. */
      fills,
      /** Those waiting to be read or needing a look: counted in no figure. */
      pending: (allFills ?? []).filter((f) => f.status !== "done"),
      done,
      stretches: list,
      /**
       * The complete fill-ups, and the stretches, paid for in the rider's currency. A rate or an average is in one currency,
       * so these are all a cost per km, a price or a monthly cost counts; a sum gives a figure for each currency instead
       * (moneyTotals), and a screen says what its cost figures left out (`leftOut` below).
       */
      paid: done.filter((f) => f.currency === currency),
      costed: list.filter((s) => s.currency === currency),
      /** The sentence for what the cost figures of a screen left out of these fill-ups and upkeep entries, or nothing. */
      leftOut: (fills: { currency: string }[], entries?: { currency: string }[]) => leftOutText(currency, fills, entries),
      /** The stretch that ended at a fill-up, by the fill-up's id. */
      stretchOf: new Map<string, Stretch>(list.map((s) => [s.id, s])),
      headline: headline(list),
      overall: total(list),
      dip: dip(list),
      low: lowTank(list),
      /** The current vehicle's costs other than fuel, newest first, and what they bring due, soonest first. */
      upkeep,
      dues: dues(upkeep, (odometerM) => reaches(done, list, odometerM)),
      /** The day the next fill-up is likely, "YYYY-MM-DD". */
      next: nextFill(done),
      months: months(done, list, currency),
      facts: facts(done, list, currency),
      stationFigures: stationFigures(done, list, currency),
      brandFigures: brandFigures(done, list, (id) => { const s = stationById.get(id); return s && stationBrand(s); }, currency),
      /**
       * The current vehicle's monthly fuel budget, when it is in the rider's currency: one set in another is compared with nothing.
       * shortcut: a budget set before budgets carried a currency reads as the new one's on a device that changed currency offline, until it syncs (settings.changeCurrency marks it then).
       */
      budget: vehicle?.budgetMinor && (vehicle.budgetCurrency ?? currency) === currency ? vehicle.budgetMinor : undefined,
      currency,
      unit: settings?.efficiencyUnit ?? "km/l",
      fuel: vehicle?.fuelType ?? "petrol",
    };
  }, [me, settings, vehicles, allFills, stations, allUpkeep]);
}

export type Fuel = ReturnType<typeof useCompute>;
const Ctx = createContext<Fuel | null>(null);

export function FuelProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={useCompute()}>{children}</Ctx.Provider>;
}

export function useFuel(): Fuel {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFuel must be used inside FuelProvider");
  return v;
}
