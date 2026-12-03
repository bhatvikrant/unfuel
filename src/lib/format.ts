/** How numbers, money and dates are written everywhere in the app. One place, so a screen never rolls its own. */
import { currencyDecimals, formatMoney } from "@convex/lib/money";
import { costPerKm, kmPerUnit, per100km, type Rate } from "@convex/lib/mileage";
import type { RestatePlan } from "@convex/lib/restate";

/** Scripts written from right to left (ISO 15924): Arabic, Hebrew, Thaana, Syriac, N'Ko, Adlam, Hanifi Rohingya. */
const RIGHT_TO_LEFT = new Set(["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg"]);
const english = new Map<string, string | undefined>();
/**
 * The language a number is written in: `tag`, or with none the browser's own. Not where that language writes numbers in digits
 * of its own (Arabic in Kuwait, Persian, Bangla, Marathi) or is written from right to left (Arabic in the Emirates, Hebrew):
 * the app's words, dates and boxes are English, so there its numbers are English too, as the rider's country writes them
 * ("en-IN") or, where the browser has no English for that country, as plain English does. Left in the language, a dinar
 * amount stood in Arabic-Indic digits beside "30 Nov" and over a box that takes "1.200"; Home's tiles, which look for a
 * Latin digit to set a unit apart, were cut; and a right-to-left sign reordered the line it stood in, so that
 * "1.200 dinars · 360 km" was drawn with the 360 on the far side of the amount and read "1.200 km".
 */
function numbersIn(tag?: string): string | undefined {
  const key = tag ?? "";
  // asked of the browser once for each language: every amount on a screen comes through here
  if (!english.has(key)) {
    let to: string | undefined;
    try {
      const { locale, numberingSystem } = new Intl.NumberFormat(tag).resolvedOptions();
      const { script, region } = new Intl.Locale(tag ?? locale).maximize();
      if (numberingSystem !== "latn" || RIGHT_TO_LEFT.has(script ?? "")) to = region ? `en-${region}` : "en";
    } catch {
      // not a tag Intl takes: left to the formatters, as before
    }
    english.set(key, to);
  }
  return english.get(key) ?? tag;
}
/** Indian grouping (1,00,000) for rupees, the browser's language otherwise (`numbersIn`). */
const localeFor = (currency: string) => (currency === "INR" ? "en-IN" : numbersIn(navigator.language));
const number = (n: number, digits = 0, locale = numbersIn()) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const money = (minor: number, currency: string) => formatMoney(Math.round(minor), currency, { locale: localeFor(currency) });
/**
 * A currency as the amounts write it, for a label beside them ("Amount (₹)", "Cost (MOP)") and for a sentence that
 * names it ("2 fill-ups in ¥ are not in the cost figures."): the one place a currency's sign comes from. It is read off
 * the formatter the amounts use, so a label and its amounts cannot differ, whatever the browser's language. The app
 * keeps no symbols of its own: a list of them said "MOP$" and "kr" beside amounts the browser wrote "MOP" and "SEK".
 * None is in a right-to-left script: a language that writes one gets its numbers in English (`numbersIn`).
 */
export function currencySymbol(currency: string): string {
  return signOf(currency, "symbol");
}
/**
 * That sign with nothing that only tells it from another currency's: "$" where dollars are written "US$", and still
 * "R$" for reais. The currency's code in a browser that has no narrow signs (Safari before 14.1).
 */
export const narrowSymbol = (currency: string) => signOf(currency, "narrowSymbol");
function signOf(currency: string, currencyDisplay: "symbol" | "narrowSymbol"): string {
  let symbol = "";
  try {
    symbol = new Intl.NumberFormat(localeFor(currency), { style: "currency", currency, currencyDisplay }).formatToParts(0).find((p) => p.type === "currency")?.value ?? "";
  } catch {
    // not a code Intl takes: formatMoney writes such an amount with the code as well
  }
  // nothing to see: in Portuguese the Cape Verdean escudo's symbol is a zero-width space (its "$" is the decimal mark)
  return /[^\p{Cf}\p{Z}]/u.test(symbol) ? symbol : currency;
}
/** Money with no decimals when they are zero: a tile reads "₹1,000", a bill reads "₹1,000.50". */
export function moneyShort(minor: number, currency: string): string {
  const d = currencyDecimals(currency);
  if (d === 0 || Math.round(minor) % 10 ** d !== 0) return money(minor, currency);
  return new Intl.NumberFormat(localeFor(currency), { style: "currency", currency, maximumFractionDigits: 0 }).format(Math.round(minor) / 10 ** d);
}

/**
 * Money for an average or an estimate, where the small change is noise: to the whole unit, "₹574". Except where the
 * whole unit is too coarse to say anything:
 *  - A currency of three decimals has a unit worth much (a Kuwaiti dinar is some 270 rupees), so under a hundred of it
 *    the fils stay: "KWD 1.276" a month, which whole dinars wrote "KWD 1". From a hundred it is whole again, as rupees
 *    are: "IQD 10,127".
 *  - Under one unit the decimals stay in any currency: "about $0.06 more", which read "about $0 more".
 */
export function moneyWhole(minor: number, currency: string): string {
  const d = currencyDecimals(currency), one = 10 ** d;
  if (Math.abs(minor) < (d === 3 ? 100 : 1) * one) return moneyShort(minor, currency);
  return moneyShort(Math.round(minor / one) * one, currency);
}
/**
 * A monthly budget beside an average. It is a figure the rider typed, so in a currency of three decimals it reads as
 * typed, "KWD 122.500", whatever its size. Elsewhere it is written as the average beside it, as it always was.
 */
export const budgetMoney = (minor: number, currency: string) => (currencyDecimals(currency) === 3 ? moneyShort(minor, currency) : moneyWhole(minor, currency));

/**
 * The text that stays whole and the unit after it: "43.5", " km/l"; "₹2.59", "/km". A sign whose symbol stands straight
 * behind its number stays with it, "0,053 €", "/km" in German: with the unit they were one piece, too long for a tile,
 * and read "0,053 €…". So do the letters after such a symbol, "0,026 $US" in French and "0,026 $ US" in Canadian French:
 * after it only what follows a "/" is a unit. A sign that begins with letters there ("0,026 US$/km" in Spanish) is a
 * unit whole, as a currency written as a word is.
 */
function unitApart(text: string): string[] {
  const [, whole, unit] = /^(.*?\d\s\p{Sc}[^/]*)(\/.*)$/u.exec(text) ?? /^(.*?\d)(\s\p{L}.*|\/.*)$/u.exec(text) ?? [];
  return unit ? [whole, unit] : [text];
}
/**
 * An amount whose currency is written as a word ("KWD", where rupees have "₹"), with the word behind its number as the
 * first of its units: "KWD 0.003/km" is "0.003", " KWD", "/km", and "at KWD 0.085/L" is "at 0.085", " KWD", "/L".
 * Nothing for a text that holds no such amount: a currency with a sign, a note in words.
 */
export function wordBehind(text: string, currency: string): string[] | null {
  const word = currencySymbol(currency);
  const at = /^[\p{L}.\s]+$/u.test(word) ? text.indexOf(word) : -1;
  const rest = at < 0 ? "" : text.slice(at + word.length);
  if (!/^\s\d/.test(rest)) return null;
  const [whole, ...units] = unitApart(text.slice(0, at) + rest.slice(1));
  return [whole, ` ${word}`, ...units];
}
/**
 * A figure of one of Home's tiles as what stays whole and the units after it. The tile sets the units small and, where
 * its line has no room, lets them wrap out of sight one by one, the last first. A currency written as a word is a unit
 * too: in front of its number it took half the line, and a dinar's cost per km read "KWD 0.…" on every phone.
 */
export const figureParts = (text: string, currency?: string): string[] => (currency ? wordBehind(text, currency) : null) ?? unitApart(text);
/**
 * What stays whole of a figure in `currency`, where its sign has letters beside the symbol that only tell it from
 * another currency's ("US$", "CA$", "CN¥"; "$US" in French, "$ US" in Canadian French), as the letters in front, the
 * rest and the letters behind: "US", "$0.026", ""; "", "0,026 $", "US". The tile lets the letters give way where its
 * line has no room for them, as a unit does, so the symbol and the number stay: with a cost per km's tenth of the
 * smallest unit "US$0.026" read "US$0.0…" on a phone. Nothing for any other figure. And nothing where the letters are
 * the sign's own: "R$" is the real's sign and "C$" the córdoba's in every language, and without them a month read
 * "$ 1.244". The browser tells the two kinds apart, which a pattern cannot ("C$" is the Canadian dollar in Dutch): its
 * narrow sign for a currency keeps the letters that are its own, so the ones that give way are what the sign has
 * before or after that.
 */
export function lettersApart(whole: string, currency: string): [front: string, rest: string, behind: string] | null {
  const sign = currencySymbol(currency), narrow = narrowSymbol(currency), at = sign.indexOf(narrow);
  if (at < 0) return null;
  const front = sign.slice(0, at), behind = sign.slice(at + narrow.length);
  if (!/^[\p{L}\p{Z}]+$/u.test(front + behind)) return null;
  if (front && whole.startsWith(sign)) return [front, whole.slice(front.length), ""];
  return behind && whole.endsWith(sign) ? ["", whole.slice(0, -behind.length), behind] : null;
}
/**
 * A figure's number without its sign: "289,914" of "₩289,914", "1.215" of "R$ 1.215", "321.113" of "321.113 ₫" and
 * "3,998" of "HK$3,998". The tile shows it where its line has no room for the sign: a month of six figures read
 * "₩289,…" on a phone. The sign goes whole, never a part of it: "$ 1.215" would be another currency's. Nothing for a
 * figure with no sign at either end of it: a currency written as a word is a unit already (figureParts).
 */
export function numberAlone(whole: string, currency: string): string | null {
  const sign = currencySymbol(currency);
  const number = whole.startsWith(sign) ? whole.slice(sign.length).trimStart() : whole.endsWith(sign) ? whole.slice(0, -sign.length).trimEnd() : "";
  return /^\d(.*\d)?$/u.test(number) ? number : null;
}
/**
 * The note under one of Home's figures, where it holds an amount, as what stays whole and what follows it:
 * "at HK$23.00", "/L"; "of ₩300,000". What follows gives way where the tile's line has no room, the last first, as in
 * the figure. A currency written as a word is one of those wherever it stands: in front of its number it is moved
 * behind (wordBehind), and behind it, as French writes francs, it is set apart, "at 990", " F CFA", "/L". With all of
 * it one piece the note read "at HK$23.00…" and "at 990 F CFA/…" on a phone. Nothing for a note in words ("since Nov").
 */
export function noteParts(text: string, currency: string): string[] | null {
  const word = wordBehind(text, currency);
  if (word || !text.includes(currencySymbol(currency))) return word;
  const [whole, ...units] = unitApart(text);
  // the "/L" apart from a word before it
  return [whole, ...units.flatMap((unit) => unit.split(/(?=\/[^/]*$)/))];
}
/**
 * The word a note begins with, apart from its amount: "at ", "HK$23.00"; "of ", "₩300,000". The tile lets it give way
 * where the amount has no room and nothing else to give, so a budget of six figures reads "₩300,000" where it read
 * "of ₩300,00…". No word where the text does not begin with one ("$13"), nor where the amount is seven characters or
 * fewer ("at ₹85.14", "of US$60"): that much has room beside the word on any phone, and the note stays one piece of
 * text, as a copy and a screen reader had it.
 * shortcut: seven is counted, not measured (every currency in two engines, in the tiles' 12 px type from 320 px
 * wide); narrower tiles or larger type need it counted again.
 */
export function leadApart(note: string): [lead: string, amount: string] {
  const [, lead, amount] = /^(\p{L}+\s)(.+)$/u.exec(note) ?? [];
  return lead && [...amount].length > 7 ? [lead, amount] : ["", note];
}

/**
 * A label of a chart's axis: the value its gridline stands at, "0.0026", "2.25", "1.5k". Rounded to one decimal, the
 * five gridlines of a cost per km in dinars or in dollars all read "0", and a rupee's "2.4" stood at 2.45.
 */
export function axisLabel(n: number): string {
  // six figures: more than a gridline has, and few enough to drop what binary arithmetic adds (0.1 + 0.2)
  const plain = (x: number) => x.toLocaleString("en-US", { maximumSignificantDigits: 6, useGrouping: false });
  return Math.abs(n) >= 1000 ? `${plain(n / 1000)}k` : plain(n);
}

/** A total of amounts that may be in more than one currency: a figure for each, "₹1,800 · ¥5,000", never yen added to rupees. */
export function moneyTotals(rows: { amountMinor?: number; currency: string }[]): string {
  const by = new Map<string, number>();
  for (const r of rows) if (r.amountMinor) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amountMinor);
  return [...by].map(([currency, minor]) => moneyShort(minor, currency)).join(" · ");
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
  return `${what} in ${codes.length === 1 ? currencySymbol(codes[0]) : "other currencies"} ${f.length + e.length === 1 ? "is" : "are"} not in the cost figures.`;
}

/** "a", "a and b", "a, b and c". */
const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "");

/**
 * What a change of currency asks about the amounts the account holds in the old one (convex/lib/restate.ts): the question's
 * title, its lines, and the words on its buttons. Nothing when the account holds none: a row with no amount yet shows nothing
 * in the old currency, so it is not asked about. `alternative` is the keeping. With none, the new currency can hold no figure
 * of theirs, so nothing can be changed and the rider is told that they stay.
 */
export function restateAsk(from: string, to: string, plan: RestatePlan<{ amountMinor?: number; currency: string; unMoneySentAt?: number }>): { title: string; lines: string[]; action: string; alternative?: string } | null {
  const old = currencySymbol(from), next = currencySymbol(to);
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
  const sent = plan.fills.change.filter((c) => c.minor !== undefined && c.row.unMoneySentAt).length;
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
/**
 * A cost per km, "₹2.59/km": of a stretch, or one already worked out (the currency's smallest units per km). It is
 * written to that unit, as money is, except where that leaves it one figure: a kilometre that costs less than ten of
 * the unit is written to a tenth of it, "KWD 0.0026/km" for 2.6 fils, "$0.026/km", "¥5.2/km". To the fils, the cent
 * and the yen those read "KWD 0.003/km", "$0.03/km" and "¥5/km", the same for a tank that cost 2.5 as for one that cost
 * 3.4, and Stats' chart said "0.002" and "0.003" of points its axis drew at 0.0024 and 0.0028.
 */
export function perKm(cost: Rate | number, currency: string): string {
  const minor = typeof cost === "number" ? cost : costPerKm(cost);
  // rounded before it is asked how large it is: 9.96 fils is ten, and is written as ten is
  const tenths = Math.round(minor * 10);
  if (tenths <= 0 || tenths >= 100) return `${money(minor, currency)}/km`;
  const digits = currencyDecimals(currency) + 1;
  return `${new Intl.NumberFormat(localeFor(currency), { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(tenths / 10 ** digits)}/km`;
}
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
