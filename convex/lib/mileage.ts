/**
 * Mileage, cost per km and the insights built on them, from one vehicle's fill-ups. Pure, so the
 * app computes everything on the device (and offline) from the fill-ups it already has.
 *
 * A stretch is the road between two fill-ups that both have an odometer reading ("anchors").
 *  - exact: between two full-tank anchors. The fuel burnt is everything added after the first,
 *    up to and including the second (partial fills in between are summed in).
 *  - estimated: any other pair of consecutive anchors. The fuel burnt is taken to be what was
 *    added at the first of the two (and at any fill-up with no odometer before the second): right
 *    for a rider who refuels by amount at about the same tank level, off for any single stretch
 *    otherwise, which is why the headline averages five of them.
 * A fill-up marked "missed one before this" breaks the chain: no stretch crosses it.
 *
 * Money: an account can hold fill-ups paid in more than one currency (the rider changed theirs, or a
 * bill was in another). Amounts in different currencies are never added: a stretch says which currency
 * its cost is in, `months`, `years`, `facts` and the station figures take the one currency to count,
 * and `running` and `priceChange` are handed only the fill-ups paid in it (src/lib/fuel.tsx).
 */

export type Fill = {
  id: string;
  date: string;
  time?: string;
  odometerM?: number;
  quantityMilli: number;
  /** The litres are the ones a read of the fill-up's photos saw printed, unchanged since (`litresPrinted`): they count to a pump's two decimals at least (`priceSpan`). */
  printed?: boolean;
  amountMinor: number;
  /** What `amountMinor` is an amount of. */
  currency: string;
  fullTank: boolean;
  missedBefore: boolean;
  stationId?: string;
  createdAt?: number;
};

export type Stretch = {
  /** The fill-up the stretch ends at: its figure is shown on that fill-up. */
  id: string;
  fromId: string;
  /** The days the stretch ran between: the dates of its two fill-ups. */
  fromDate: string;
  date: string;
  distanceM: number;
  fuelMilli: number;
  costMinor: number;
  /** What `costMinor` is an amount of. None when its fuel was paid for in more than one currency: the cost is then no figure at all. */
  currency?: string;
  exact: boolean;
  /** The station whose fuel was burnt: where the stretch began. */
  stationId?: string;
};

export type Rate = { distanceM: number; fuelMilli: number; costMinor: number; exact: boolean };

/** km per litre (or per kg): metres over thousandths are the same ratio. */
export const kmPerUnit = (r: { distanceM: number; fuelMilli: number }) => (r.fuelMilli > 0 ? r.distanceM / r.fuelMilli : 0);
/** Minor units of currency per km. */
export const costPerKm = (r: { distanceM: number; costMinor: number }) => (r.distanceM > 0 ? r.costMinor / (r.distanceM / 1000) : 0);
/** Litres per 100 km. */
export const per100km = (r: { distanceM: number; fuelMilli: number }) => (r.distanceM > 0 ? (r.fuelMilli / r.distanceM) * 100 : 0);

/** Date, then time, then odometer, then the order they were added. */
export function sortFills<T extends Fill>(fills: T[]): T[] {
  return [...fills].sort((a, b) =>
    a.date.localeCompare(b.date)
    || (a.time && b.time ? a.time.localeCompare(b.time) : 0)
    || (a.odometerM !== undefined && b.odometerM !== undefined ? a.odometerM - b.odometerM : 0)
    || (a.createdAt ?? 0) - (b.createdAt ?? 0));
}

export function stretches(input: Fill[]): Stretch[] {
  const fills = sortFills(input);
  // an odometer that did not move forward is a misread or a typo: that fill-up is not an anchor
  const anchors: number[] = [];
  let last = -Infinity;
  fills.forEach((f, i) => {
    if (f.odometerM !== undefined && f.odometerM > last) { anchors.push(i); last = f.odometerM; }
  });
  const sum = (from: number, to: number) => {
    let fuelMilli = 0, costMinor = 0, currency: string | undefined = fills[from].currency;
    for (let i = from; i <= to; i++) {
      fuelMilli += fills[i].quantityMilli; costMinor += fills[i].amountMinor;
      if (fills[i].currency !== currency) currency = undefined;
    }
    return { fuelMilli, costMinor, currency };
  };
  /** No fill-up after `a` up to `b` says one was missed before it. */
  const unbroken = (a: number, b: number) => { for (let i = a + 1; i <= b; i++) if (fills[i].missedBefore) return false; return true; };
  const out: Stretch[] = [];
  const emit = (a: number, b: number, exact: boolean) => {
    const { fuelMilli, costMinor, currency } = exact ? sum(a + 1, b) : sum(a, b - 1);
    const distanceM = fills[b].odometerM! - fills[a].odometerM!;
    if (fuelMilli > 0 && distanceM > 0) out.push({ id: fills[b].id, fromId: fills[a].id, fromDate: fills[a].date, date: fills[b].date, distanceM, fuelMilli, costMinor, currency, exact, stationId: fills[a].stationId });
  };
  let k = 0;
  while (k < anchors.length - 1) {
    const a = anchors[k];
    if (fills[a].fullTank) {
      let j = k + 1;
      while (j < anchors.length && !fills[anchors[j]].fullTank) j++;
      if (j < anchors.length && unbroken(a, anchors[j])) { emit(a, anchors[j], true); k = j; continue; }
    }
    const b = anchors[k + 1];
    if (unbroken(a, b)) emit(a, b, false);
    k++;
  }
  return out;
}

export function total(list: Stretch[]): Rate | null {
  if (!list.length) return null;
  return {
    distanceM: list.reduce((n, s) => n + s.distanceM, 0),
    fuelMilli: list.reduce((n, s) => n + s.fuelMilli, 0),
    costMinor: list.reduce((n, s) => n + s.costMinor, 0),
    exact: list.every((s) => s.exact),
  };
}

/** How many stretches the headline figure averages. */
export const HEADLINE_STRETCHES = 5;
export const headline = (list: Stretch[]) => total(list.slice(-HEADLINE_STRETCHES));

const DIP_RECENT = 3;
const DIP_BASE_MAX = 10;
const DIP_BASE_MIN = 5;
const DIP_AT = 0.1;
const RECOVERED_WITHIN = 0.05;

export type Dip = { state: "dip" | "recovered"; drop: number; since: string; recent: number; base: number };

/** How far the last three stretches are below the up-to-ten before them: 0.12 is 12% worse. Null with too little history. */
function dropAt(list: Stretch[], end: number): { drop: number; recent: number; base: number; since: string } | null {
  const recent = list.slice(end - DIP_RECENT, end);
  const base = list.slice(Math.max(0, end - DIP_RECENT - DIP_BASE_MAX), end - DIP_RECENT);
  if (recent.length < DIP_RECENT || base.length < DIP_BASE_MIN) return null;
  const r = kmPerUnit(total(recent)!), b = kmPerUnit(total(base)!);
  return b > 0 ? { drop: (b - r) / b, recent: r, base: b, since: recent[0].date } : null;
}

/** Mileage dropped 10% or more against its own recent past, or came back within 5% after such a drop. */
export function dip(list: Stretch[]): Dip | null {
  const now = dropAt(list, list.length);
  if (!now) return null;
  if (now.drop >= DIP_AT) return { state: "dip", ...now };
  const before = dropAt(list, list.length - 1);
  if (before && before.drop >= DIP_AT && now.drop <= RECOVERED_WITHIN) return { state: "recovered", ...now };
  return null;
}

const dayNumber = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;
const dateOf = (dayNo: number) => new Date(dayNo * 86_400_000).toISOString().slice(0, 10);

export type Month = { month: string; spendMinor: number; fuelMilli: number; distanceM: number; costMinor: number; fills: number };

/**
 * Per calendar month, oldest first, every month from the first fill-up to the last.
 *  - spendMinor, fuelMilli, fills: by the date of the fill-up (what was paid that month).
 *  - distanceM, costMinor: what was ridden and burnt that month. A stretch's distance, and a fill-up's
 *    cost, are spread evenly over the days since the fill-up before, so a month with no fill-up has its
 *    share. The first fill-up's cost is in no month: its fuel was burnt before the record began.
 * With a `currency`, spendMinor and costMinor count only the fill-ups paid in it; the days a fill-up
 * covers, the fuel and the distance are the same whatever it was paid in.
 */
export function months(input: Fill[], list: Stretch[], currency?: string): Month[] {
  const fills = sortFills(input);
  const paid = (f: Fill) => (currency === undefined || f.currency === currency ? f.amountMinor : 0);
  const by = new Map<string, Month>();
  const at = (m: string) => by.get(m) ?? by.set(m, { month: m, spendMinor: 0, fuelMilli: 0, distanceM: 0, costMinor: 0, fills: 0 }).get(m)!;
  const spread = (from: string, to: string, add: (m: Month, share: number) => void) => {
    const first = dayNumber(from), days = Math.max(1, dayNumber(to) - first);
    for (let i = 0; i < days; i++) add(at(dateOf(first + i).slice(0, 7)), 1 / days);
  };
  fills.forEach((f, i) => {
    const m = at(f.date.slice(0, 7)); m.spendMinor += paid(f); m.fuelMilli += f.quantityMilli; m.fills++;
    if (i) spread(fills[i - 1].date, f.date, (x, share) => { x.costMinor += paid(f) * share; });
  });
  for (const s of list) spread(s.fromDate, s.date, (x, share) => { x.distanceM += s.distanceM * share; });
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({ ...m, distanceM: Math.round(m.distanceM), costMinor: Math.round(m.costMinor) }));
}

/** An average month, in days. */
export const MONTH_DAYS = 365 / 12;

/**
 * What fuel costs per day between the first and last of these fill-ups. The first one's cost is
 * left out: a fill-up pays for the road since the one before.
 */
export function running(input: Fill[]): { perDayMinor: number; since: string } | null {
  const fills = sortFills(input);
  const days = fills.length > 1 ? dayNumber(fills[fills.length - 1].date) - dayNumber(fills[0].date) : 0;
  return days > 0 ? { perDayMinor: fills.slice(1).reduce((n, f) => n + f.amountMinor, 0) / days, since: fills[0].date } : null;
}

const NEXT_GAPS = 3;
/** The day the next fill-up is likely: the last one plus the average of the last three gaps. Null before two gaps. */
export function nextFill(input: Fill[]): string | null {
  const fills = sortFills(input).slice(-(NEXT_GAPS + 1));
  if (fills.length < 3) return null;
  const first = dayNumber(fills[0].date), last = dayNumber(fills[fills.length - 1].date);
  return dateOf(last + Math.round((last - first) / (fills.length - 1)));
}

const LOW_BASE_MIN = 3;
export type LowTank = { drop: number; latest: Stretch; base: Rate };
/**
 * The newest tank, when it is exact and 10% or more below the up-to-five before it. One low tank
 * shows months before `dip` can for a rider who fills up rarely. An estimate is too rough to judge alone.
 */
export function lowTank(list: Stretch[]): LowTank | null {
  const latest = list[list.length - 1];
  const before = list.slice(-1 - HEADLINE_STRETCHES, -1);
  if (!latest?.exact || before.length < LOW_BASE_MIN) return null;
  const base = total(before)!;
  const drop = 1 - kmPerUnit(latest) / kmPerUnit(base);
  return drop >= DIP_AT ? { drop, latest, base } : null;
}

const PRICE_MOVED = 0.005;
const priced = (f?: Fill): f is Fill => !!f && f.quantityMilli > 0 && f.amountMinor > 0;
const priceOf = (f: Fill) => f.amountMinor / (f.quantityMilli / 1000);
/**
 * Whether a fill-up's litres are the ones a read of its photos saw, and not the rider's: the read kept what it saw as text
 * (`read.printed`: an AI read the litres, under `quantity`; a device read the thousandths, under `quantityMilli`), and the
 * rider has typed no other figure over it, before saving or since. A device read may have worked its litres out from the
 * amount and the printed price instead: those fix the price more closely still.
 */
export const litresPrinted = (f: { quantityMilli?: number; read?: { printed: Record<string, string> } }): boolean => {
  const saw = f.read?.printed;
  return !!f.quantityMilli && !!saw && (Number(saw.quantityMilli) === f.quantityMilli || Math.round(Number(saw.quantity) * 1000) === f.quantityMilli);
};
/**
 * The lowest and the highest price a fill-up's figures allow. A bill fixes its price only as closely as its figures are
 * written: the amount to the currency's smallest unit, the litres to their last decimal. A pump prints two, so ₹100 for
 * 0.97 L is anything from ₹102.04 to ₹103.63 a litre.
 *
 * A figure of litres is a longer one rounded, or one with its end cut off: a pump can show 0.4899 L as 0.48, and a rider
 * types the pump's 3.18 as 3.1. So the litres are from half of the last decimal under the figure to a whole one over it,
 * 0.97 for 0.965 to 0.98. Taken as rounded only, a cut figure read "Fuel is 2% dearer" at one price.
 *
 * What is stored is a number, and 12.4 is what is kept of a pump's "12.40" and of a rider's short "12.4" alike. Each
 * bill is read by its own digits, the careful way: 12.4 is 12.35 to 12.5, and 2 is 1.5 to 3. So a rider is never told of
 * a change their own shortening made, and one typed bill in ten (a printed figure that ends in a zero) is read ten times
 * too loosely. Litres a read saw printed (`printed`) are nobody's shortening: 1.9 is then a pump's 1.90, 1.895 to 1.91.
 */
function priceSpan(f: Fill): [low: number, high: number] {
  const q = f.quantityMilli, half = (q % 10 ? 1 : q % 100 || f.printed ? 10 : q % 1000 ? 100 : 1000) / 2;
  return [(f.amountMinor - 0.5) / ((q + 2 * half) / 1000), (f.amountMinor + 0.5) / ((q - half) / 1000)];
}
/**
 * How far the price moved from one fill-up to a later one, 0.019 for 1.9% dearer, when the two bills prove a change: the
 * prices their figures allow (`priceSpan`) are still 0.5% or more apart. 0 when they do not.
 *
 * Amount over litres alone made a change of the rounding: ₹100 for 0.97 L and ₹200 for 1.93 L are both printed at
 * ₹103.50 a litre and stand 0.52% apart, and the rider was told "Fuel is 1% dearer". The other side of it: a small bill
 * cannot show a small change (₹100 for 0.97 L, then for 0.96 L, can be one price, ₹103.09 to ₹103.63, or a rise of up
 * to 2.6%).
 */
function priceMove(from: Fill, to: Fill): number {
  const [low, high] = priceSpan(from), [toLow, toHigh] = priceSpan(to);
  return toLow / high - 1 >= PRICE_MOVED || toHigh / low - 1 <= -PRICE_MOVED ? priceOf(to) / priceOf(from) - 1 : 0;
}
/**
 * The latest change of price: back from the newest fill-up to the first whose bill proves another price (`priceMove`).
 * `since` is the first fill-up that cannot be told from today's price; perUnitMinor is the change per litre.
 */
export function priceChange(input: Fill[]): { since: string; move: number; perUnitMinor: number } | null {
  const bills = sortFills(input).filter(priced);
  const now = bills[bills.length - 1];
  for (let i = bills.length - 2; i >= 0; i--) {
    const move = priceMove(bills[i], now);
    if (move) return { since: bills[i + 1].date, move, perUnitMinor: priceOf(now) - priceOf(bills[i]) };
  }
  return null;
}

export type Facts = {
  spendMinor: number;
  fuelMilli: number;
  distanceM: number;
  fills: number;
  best: Stretch | null;
  worst: Stretch | null;
  avgDistanceM: number | null;
  avgDays: number | null;
  avgFillMinor: number | null;
  /** How far the price moved from the fill-up before the newest to the newest, when both were paid in one currency and their bills prove a change (`priceMove`): 0.019 is 1.9% dearer, 0 is nothing to tell. */
  priceMove: number;
};

/** With a `currency`, spendMinor and avgFillMinor count only the fill-ups paid in it. */
export function facts(input: Fill[], list: Stretch[], currency?: string): Facts {
  const fills = sortFills(input);
  const paid = currency === undefined ? fills : fills.filter((f) => f.currency === currency);
  const byRate = [...list].sort((a, b) => kmPerUnit(a) - kmPerUnit(b));
  const n = fills.length;
  const spendMinor = paid.reduce((s, f) => s + f.amountMinor, 0);
  return {
    spendMinor,
    fuelMilli: fills.reduce((s, f) => s + f.quantityMilli, 0),
    distanceM: list.reduce((s, x) => s + x.distanceM, 0),
    fills: n,
    best: byRate[byRate.length - 1] ?? null,
    worst: byRate[0] ?? null,
    avgDistanceM: list.length ? list.reduce((s, x) => s + x.distanceM, 0) / list.length : null,
    avgDays: n > 1 ? (dayNumber(fills[n - 1].date) - dayNumber(fills[0].date)) / (n - 1) : null,
    avgFillMinor: paid.length ? spendMinor / paid.length : null,
    priceMove: priced(fills[n - 2]) && priced(fills[n - 1]) && fills[n - 2].currency === fills[n - 1].currency ? priceMove(fills[n - 2], fills[n - 1]) : 0,
  };
}

/** kg of CO₂ from burning a litre (a kg, for CNG): rounded published factors, good for "about". */
export const CO2_KG_PER_UNIT = { petrol: 2.31, diesel: 2.68, cng: 2.75 } as const;

/** How many days a stretch ran. */
export const stretchDays = (s: Stretch) => dayNumber(s.date) - dayNumber(s.fromDate);

export type Year = { year: string; distanceM: number; costMinor: number; rate: Rate | null };
/**
 * Each calendar year, oldest first: distance and fuel cost as `months` spreads them, and the
 * mileage of the stretches that ended in it. The first and last year are part years.
 */
export function years(fills: Fill[], list: Stretch[], currency?: string): Year[] {
  const by = new Map<string, Year>();
  for (const m of months(fills, list, currency)) {
    const year = m.month.slice(0, 4);
    const y = by.get(year) ?? by.set(year, { year, distanceM: 0, costMinor: 0, rate: null }).get(year)!;
    y.distanceM += m.distanceM; y.costMinor += m.costMinor;
  }
  return [...by.values()].map((y) => ({ ...y, rate: total(list.filter((s) => s.date.startsWith(y.year))) }));
}

/** The odometer figures worth a mention: every 5,000 km. */
const MILESTONE_M = 5_000_000;
/** The reading at the fill-up the newest stretch ended at. */
const lastReading = (fills: Fill[], list: Stretch[]) => fills.find((f) => f.id === list[list.length - 1]?.id)?.odometerM;

/**
 * The day the odometer reaches a reading, at the pace of the last five stretches (their distance
 * over the days they ran, so a gap between stretches does not slow it). A reading already passed
 * gives the day of the last fill-up. Null without a stretch to take the pace from.
 */
export function reaches(fills: Fill[], list: Stretch[], odometerM: number): string | null {
  const now = lastReading(fills, list);
  const recent = list.slice(-HEADLINE_STRETCHES);
  const days = recent.reduce((n, s) => n + stretchDays(s), 0);
  if (now === undefined || days <= 0) return null;
  const perDay = total(recent)!.distanceM / days;
  return dateOf(dayNumber(list[list.length - 1].date) + Math.max(0, Math.ceil((odometerM - now) / perDay)));
}

/** The next round figure on the odometer, and the day it comes up. */
export function milestone(fills: Fill[], list: Stretch[]): { odometerM: number; date: string } | null {
  const now = lastReading(fills, list);
  if (now === undefined) return null;
  const odometerM = (Math.floor(now / MILESTONE_M) + 1) * MILESTONE_M;
  const date = reaches(fills, list, odometerM);
  return date ? { odometerM, date } : null;
}

const RESERVE_MIN_FILLS = 3;
/**
 * What is still in the tank when the rider refuels: the tank's size less the average full-tank
 * fill-up. Null before three full tanks, or when they average more than the tank (a wrong size).
 */
export function reserve(fills: Fill[], tankMilli: number): number | null {
  const full = fills.filter((f) => f.fullTank && f.quantityMilli > 0);
  if (full.length < RESERVE_MIN_FILLS) return null;
  const left = tankMilli - full.reduce((n, f) => n + f.quantityMilli, 0) / full.length;
  return left >= 0 ? left : null;
}

export type StationFigure = { stationId: string; visits: number; pricePerUnit: number | null; rate: Rate | null; versus: number | null };
export type BrandFigure = Omit<StationFigure, "stationId"> & { brand: string };
/** Shown from this many fill-ups at a station: fewer says nothing. */
export const STATION_MIN_FILLS = 3;

/**
 * Per station: visits, average price, and the mileage of the stretches that began there against
 * the vehicle's overall figure (0.04 is 4% better). A hint only: a tank mixes fuel from several stations.
 * With a `currency`, the price is that of the fill-ups paid in it; the visits and the mileage count them all.
 */
export const stationFigures = (fills: Fill[], list: Stretch[], currency?: string): StationFigure[] =>
  figuresBy(fills, list, (id) => id, currency).map(({ key, ...x }) => ({ stationId: key, ...x }));

/** The same by oil company, which gathers enough fill-ups sooner. `brandOf` names a station's, or nothing when it is not known. */
export const brandFigures = (fills: Fill[], list: Stretch[], brandOf: (stationId: string) => string | undefined, currency?: string): BrandFigure[] =>
  figuresBy(fills, list, brandOf, currency).map(({ key, ...x }) => ({ brand: key, ...x }));

const BEST_BY = 0.005;
/**
 * The station whose tanks ran furthest, when there are two or more to compare and it is above the vehicle's
 * average by a figure that shows (half a percent rounds to 1%). One station alone is the best of nothing.
 */
export function bestStation(figures: StationFigure[]): StationFigure | null {
  const known = figures.filter((x) => x.versus !== null).sort((a, b) => b.versus! - a.versus!);
  return known.length > 1 && known[0].versus! >= BEST_BY ? known[0] : null;
}

function figuresBy(fills: Fill[], list: Stretch[], keyOf: (stationId: string) => string | undefined, currency?: string) {
  const overall = total(list);
  const key = (stationId?: string) => (stationId ? keyOf(stationId) : undefined);
  const keys = [...new Set(fills.map((f) => key(f.stationId)).filter((x): x is string => !!x))];
  return keys.map((k) => {
    const here = fills.filter((f) => key(f.stationId) === k);
    const paid = currency === undefined ? here : here.filter((f) => f.currency === currency);
    const fuel = paid.reduce((s, f) => s + f.quantityMilli, 0);
    const rate = total(list.filter((s) => key(s.stationId) === k));
    const enough = here.length >= STATION_MIN_FILLS;
    return {
      key: k,
      visits: here.length,
      pricePerUnit: fuel > 0 ? paid.reduce((s, f) => s + f.amountMinor, 0) / (fuel / 1000) : null,
      rate: enough ? rate : null,
      versus: enough && rate && overall && kmPerUnit(overall) > 0 ? kmPerUnit(rate) / kmPerUnit(overall) - 1 : null,
    };
  });
}
