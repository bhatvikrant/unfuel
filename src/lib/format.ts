/** How numbers, money and dates are written everywhere in the app. One place, so a screen never rolls its own. */
import { currencyDecimals, formatMoney } from "@convex/lib/money";
import { costPerKm, kmPerUnit, per100km, type Rate } from "@convex/lib/mileage";
import type { RestatePlan } from "@convex/lib/restate";

/** Indian grouping (1,00,000) for rupees, the browser's own otherwise. */
const localeFor = (currency: string) => (currency === "INR" ? "en-IN" : undefined);
const number = (n: number, digits = 0, locale?: string) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const money = (minor: number, currency: string) => formatMoney(Math.round(minor), currency, { locale: localeFor(currency) ?? navigator.language });
/**
 * A currency as the amounts beside a label write it, for the label itself: "Amount (₹)", "Cost (MOP)". It is read off
 * the formatter the amounts use, so a label and its amounts cannot differ, whatever the browser's language. The app
 * keeps no symbols of its own: a list of them said "MOP$" and "kr" beside amounts the browser wrote "MOP" and "SEK".
 */
export function currencySymbol(currency: string): string {
  let symbol = "";
  try {
    symbol = new Intl.NumberFormat(localeFor(currency) ?? navigator.language, { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? "";
  } catch {
    // not a code Intl takes: formatMoney writes such an amount with the code as well
  }
  // nothing to see: in Portuguese the Cape Verdean escudo's symbol is a zero-width space (its "$" is the decimal mark)
  if (!/[^\p{Cf}\p{Z}]/u.test(symbol)) return currency;
  // A symbol in a right-to-left script (a phone set to Arabic, Persian or Dhivehi) stands here in left-to-right text,
  // so it is handed out as a right-to-left isolate (U+2067, U+2069). Bare, the dot most of them end with is taken for
  // the text around it and drawn at the wrong end.
  return /[\p{Script=Arabic}\p{Script=Thaana}]/u.test(symbol) ? `\u2067${symbol}\u2069` : symbol;
}
/** Money with no decimals when they are zero: a tile reads "₹1,000", a bill reads "₹1,000.50". */
export function moneyShort(minor: number, currency: string): string {
  const d = currencyDecimals(currency);
  if (d === 0 || Math.round(minor) % 10 ** d !== 0) return money(minor, currency);
  return new Intl.NumberFormat(localeFor(currency) ?? navigator.language, { style: "currency", currency, maximumFractionDigits: 0 }).format(Math.round(minor) / 10 ** d);
}

/** Money to the whole unit, for averages and estimates: "₹574". */
export function moneyWhole(minor: number, currency: string): string {
  const one = 10 ** currencyDecimals(currency);
  return moneyShort(Math.round(minor / one) * one, currency);
}

/** A total of amounts that may be in more than one currency: a figure for each, "₹1,800 · ¥5,000", never yen added to rupees. */
export function moneyTotals(rows: { amountMinor?: number; currency: string }[]): string {
  const by = new Map<string, number>();
  for (const r of rows) if (r.amountMinor) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amountMinor);
  return [...by].map(([currency, minor]) => moneyShort(minor, currency)).join(" · ");
}

/** A currency as amounts in it are written here: "₹", "¥", "KWD". */
export function currencySign(currency: string): string {
  try {
    return new Intl.NumberFormat(localeFor(currency) ?? navigator.language, { style: "currency", currency }).formatToParts(0).find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency; // not a code Intl takes
  }
}

/**
 * What the cost figures could not count: the fill-ups, and the upkeep entries, paid in a currency other
 * than the rider's. A rate or an average cannot be in two currencies, so those are left out of it, and
 * the screen says so: "2 fill-ups in ¥ are not in the cost figures." Empty when nothing is left out.
 */
export function leftOutText(currency: string, fills: { currency: string }[], entries: { currency: string }[] = []): string {
  const f = fills.filter((x) => x.currency !== currency), e = entries.filter((x) => x.currency !== currency);
  if (!f.length && !e.length) return "";
  const codes = [...new Set([...f, ...e].map((x) => x.currency))];
  const what = [f.length ? `${f.length} ${f.length === 1 ? "fill-up" : "fill-ups"}` : "", e.length ? `${e.length} upkeep ${e.length === 1 ? "entry" : "entries"}` : ""].filter(Boolean).join(" and ");
  return `${what} in ${codes.length === 1 ? currencySign(codes[0]) : "other currencies"} ${f.length + e.length === 1 ? "is" : "are"} not in the cost figures.`;
}

/** "a", "a and b", "a, b and c". */
const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "");

/**
 * What a change of currency asks about the amounts the account holds in the old one (convex/lib/restate.ts): the question's
 * title, its lines, and the words on its buttons. Nothing when the account holds none: a row with no amount yet shows nothing
 * in the old currency, so it is not asked about. `alternative` is the keeping. With none, the new currency can hold no figure
 * of theirs, so nothing can be changed and the rider is told that they stay.
 */
export function restateAsk(from: string, to: string, plan: RestatePlan<{ amountMinor?: number; currency: string; unmoneySentAt?: number }>): { title: string; lines: string[]; action: string; alternative?: string } | null {
  const old = currencySign(from), next = currencySign(to);
  const parts = [plan.fills, plan.upkeep, plan.budgets];
  const changing = parts.map((p) => p.change.filter((c) => c.minor !== undefined));
  const [fills, entries, budgets] = parts.map((p, i) => changing[i].length + p.stay.length);
  const change = changing.flat(), stay = parts.flatMap((p) => p.stay);
  const total = change.length + stay.length;
  if (!total) return null;
  const one = total === 1, them = one ? "it" : "them";
  const what = listed([fills ? `${fills} ${fills === 1 ? "fill-up" : "fill-ups"}` : "", entries ? `${entries} upkeep ${entries === 1 ? "entry" : "entries"}` : "", budgets === 1 ? "your budget" : budgets ? `${budgets} budgets` : ""].filter(Boolean));
  const lines = [`${what[0].toUpperCase()}${what.slice(1)} ${one ? "is" : "are"} in ${old}.`];
  const odd = stay[0] && moneyShort(stay[0].amountMinor!, from);
  if (!change.length) {
    lines.push(one ? `${odd} cannot be written in ${next}, so it stays in ${old}.` : `None of them can be written in ${next}, so they stay in ${old}.`);
    return { title: `Earlier amounts stay in ${old}`, lines, action: "Change currency" };
  }
  lines.push(`${one ? "Was it" : "Were they"} ${next} all along? Then change ${them}, and ${moneyShort(change[0].row.amountMinor!, from)} becomes ${moneyShort(change[0].minor!, to)}. If ${one ? "it really is" : "they really are"} ${old}, keep ${them}.`);
  if (stay.length) lines.push(stay.length === 1 ? `${odd} cannot be written in ${next}, so it stays in ${old}.` : `${stay.length} of them cannot be written in ${next}, so they stay in ${old}. ${odd} is one.`);
  const sent = plan.fills.change.filter((c) => c.minor !== undefined && c.row.unmoneySentAt).length;
  if (sent) lines.push(`${one ? "It is" : `${sent} ${sent === 1 ? "is" : "are"}`} already in UnMoney, and ${sent === 1 ? "stays" : "stay"} in ${old} there.`);
  return { title: `Change earlier amounts to ${next} too?`, lines, action: `Change ${them} to ${next}`, alternative: `Keep ${them} in ${old}` };
}

export const km = (m: number) => `${number(Math.round(m / 1000), 0, "en-IN")} km`;
export const UNIT = { petrol: "L", diesel: "L", cng: "kg" } as const;
export const FUEL_NAMES = { petrol: "Petrol", diesel: "Diesel", cng: "CNG" } as const;
export type Fuel = keyof typeof UNIT;
export const quantity = (milli: number, fuel: Fuel = "petrol") => `${number(milli / 1000, 2)} ${UNIT[fuel]}`;

export type EfficiencyUnit = "km/l" | "l/100km";
/** "43.5 km/l", or "2.3 L/100 km" for riders who think that way round. CNG is per kg. */
export function mileage(r: Rate, unit: EfficiencyUnit, fuel: Fuel = "petrol"): string {
  if (unit === "l/100km") return `${number(per100km(r), 1)} ${UNIT[fuel]}/100 km`;
  return `${number(kmPerUnit(r), 1)} km/${UNIT[fuel].toLowerCase()}`;
}
/** The bare number of a mileage, for charts and tiles that label the unit themselves. */
export const mileageValue = (r: { distanceM: number; fuelMilli: number }, unit: EfficiencyUnit) => (unit === "l/100km" ? per100km(r) : kmPerUnit(r));
export const mileageUnit = (unit: EfficiencyUnit, fuel: Fuel = "petrol") => (unit === "l/100km" ? `${UNIT[fuel]}/100 km` : `km/${UNIT[fuel].toLowerCase()}`);
export const perKm = (r: Rate, currency: string) => `${money(costPerKm(r), currency)}/km`;
/** Price per litre from an amount and a quantity. */
export const pricePerUnit = (amountMinor: number, quantityMilli: number, currency: string, fuel: Fuel = "petrol") =>
  `${money(amountMinor / (quantityMilli / 1000), currency)}/${UNIT[fuel]}`;
export const percent = (x: number) => `${Math.round(Math.abs(x) * 100)}%`;

const pad = (n: number) => String(n).padStart(2, "0");
/** Today as the rider's own calendar day, "YYYY-MM-DD". */
export function todayISO(at = new Date()): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
export const timeHHmm = (at = new Date()) => `${pad(at.getHours())}:${pad(at.getMinutes())}`;

/** The rider's calendar day this many days from today. */
export function daysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

const asDate = (iso: string) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) || 1);
/** "10 Jan" this year, "10 Jan 2025" otherwise. */
export function day(iso: string): string {
  const d = asDate(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}
export const dayLong = (iso: string) => asDate(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
/** "January 2026" from "2026-01". */
export const monthName = (month: string) => asDate(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
/** "Dec 2025" from a day or a month. */
export const monthYear = (iso: string) => asDate(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
/** "30 Mar", whatever the year. */
export const dayMonth = (iso: string) => asDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const monthShort = (month: string) => asDate(`${month}-01`).toLocaleDateString("en-GB", { month: "short" });

/**
 * Since when an average has run, in words short enough for a third of a small phone. A month's name
 * places a start within the past year ("since Mar"), a whole year is said as one ("past year": the
 * month it began in comes round again), and a record that began before that gives its year ("since 2024").
 */
export function sinceText(since: string, yearAgo: string): string {
  if (since < yearAgo) return `since ${since.slice(0, 4)}`;
  return since.slice(0, 7) === yearAgo.slice(0, 7) ? "past year" : `since ${monthShort(since.slice(0, 7))}`;
}

/** When an upkeep reminder falls (convex/lib/upkeep.ts): "due 12 Jan 2027", "due around 5 Sep, at 10,360 km", or "was due …" once it has passed. */
export function dueText(d: { date: string; by: "date" | "distance"; entry: { nextOdometerM?: number } }, today = todayISO()): string {
  const late = d.date < today;
  if (d.by === "distance" && d.entry.nextOdometerM !== undefined) return late ? `was due at ${km(d.entry.nextOdometerM)}` : `due around ${day(d.date)}, at ${km(d.entry.nextOdometerM)}`;
  return `${late ? "was due" : "due"} ${day(d.date)}`;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** What a thrown error should say in a toast: the server's own sentence when it sent one. */
export function errorText(e: unknown): string {
  const data = (e as { data?: unknown } | null)?.data;
  if (typeof data === "string") return data;
  if (e instanceof Error) {
    const m = e.message.match(/Uncaught (?:ConvexError|Error): ([^\n]+)/);
    if (m) return m[1];
    return e.message.length > 200 ? "Something went wrong" : e.message;
  }
  return "Something went wrong";
}
