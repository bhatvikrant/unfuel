/**
 * What a fuel bill says, from the text OCR read off it on the device: amount, quantity, price per
 * litre, date and time, the station's name and address, the fuel, and the vehicle number when one
 * was entered. Pure. Like receiptAmount.ts, every rule errs towards giving
 * up: a wrong number filled in quietly is worse than an empty field. The three numbers are held to
 * the same sum as an AI read (convex/lib/fuelRead.ts reconcile): numbers read less surely count
 * only when they agree with each other.
 */
import { billDate, odometerFits, reconcile, spaced, type FuelType } from "@convex/lib/fuelRead";
import { currencyDecimals } from "@convex/lib/money";
import { BRANDS, brandOf } from "@convex/lib/stations";
import { BACKED_UP_CONFIDENCE, MIN_WORD_CONFIDENCE, parseAmount, pickAmount, type OcrLine, type OcrWord } from "./receiptAmount";

/** A number read less surely than BACKED_UP_CONFIDENCE, though at least this, counts only in a sum that comes out to the paisa. */
const WEAK_CONFIDENCE = 30;

const text = (l: OcrLine) => l.words.map((w) => w.text).join(" ");

// OCR reads the letter O for a zero and l or I for a one inside numbers
const digits = (s: string) => s.replace(/[Oo]/g, "0").replace(/[lI|]/g, "1");

/** A quantity or a rate as printed: "9.43", "9.430", "102,86", "Rs.102.86/L". Plain decimals only; not a date, a time or a bill number. */
export function parseDecimal(word: string): number | null {
  const s = digits(word).replace(/^(rs\.?|inr|₹|[:=(])+/i, "").replace(/(\/-|\/?(ltrs?|l|kg)\.?|[:;)])+$/i, "");
  if (!/^\d{1,5}([.,]\d{1,3})?$/.test(s) || /^0\d/.test(s)) return null;
  const n = Number(s.replace(",", "."));
  return n > 0 ? n : null;
}

const QUANTITY = /\b(vol(ume)?|qty|quantity|lit(re|er)s?|ltrs?|kgs?)\b/i;
const RATE = /\b(rate|price|ppu|unit\s*price)\b|(rs|₹)\.?\s*\/\s*(l|ltr|kg)\b/i;
const AMOUNT = /\b(amount|amt|sale|total|net)\b/i;
/** Lines that carry a number but are none of the three. */
const NOISE = /\b(bill|invoice|receipt|txn|trans|nozzle|pump|tin|gst|gstin|vat|mob|ph|tel|vehicle|veh|density|preset|token|slip|id)\b/i;

type Found = { value: number; sure: boolean; weak: boolean };

/** Thermal print splits a decimal at its point ("94," "87"): the two halves are one number, as sure as the less sure half. */
function joined(words: OcrWord[]): OcrWord[] {
  const out: OcrWord[] = [];
  for (const w of words.map((x) => ({ ...x, text: x.text.trim() }))) {
    const prev = out[out.length - 1];
    if (prev && /\d[.,]$/.test(prev.text) && /^\d{1,3}$/.test(w.text)) out[out.length - 1] = { text: `${prev.text.slice(0, -1)}.${w.text}`, confidence: Math.min(prev.confidence, w.confidence) };
    else out.push(w);
  }
  return out;
}

/** The number a labelled line gives: its last one, or the first on the next line when the label stands alone. One read fairly surely is taken before a weak one. */
function labelled(lines: OcrLine[], label: RegExp, not: RegExp[], parse: (w: string) => number | null): Found | null {
  for (let i = 0; i < lines.length; i++) {
    const t = text(lines[i]);
    if (!label.test(t) || not.some((n) => n.test(t))) continue;
    const on = (l: OcrLine | undefined): Found[] => joined(l?.words ?? []).filter((w) => w.confidence >= WEAK_CONFIDENCE).flatMap((w) => {
      const value = parse(w.text);
      return value === null ? [] : [{ value, sure: w.confidence >= MIN_WORD_CONFIDENCE, weak: w.confidence < BACKED_UP_CONFIDENCE }];
    });
    const here = on(lines[i]);
    const next = lines[i + 1];
    const below = next && ![QUANTITY, RATE, AMOUNT, NOISE].some((r) => r.test(text(next))) ? on(next) : [];
    const found = here.findLast((f) => !f.weak) ?? below.find((f) => !f.weak) ?? here[here.length - 1] ?? below[0];
    if (found) return found;
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The date and time printed on a bill. An all-number date is read day first, except where the
 * currency's country writes the month first; a date that is not real, is in the future or is over
 * ten years old is no date. `today` is the rider's own day.
 */
export function findDate(lines: OcrLine[], today: string, currency: string): { date?: string; time?: string } {
  const all = lines.map(text).join("\n");
  const ok = (y: number, m: number, d: number) => billDate(`${y < 100 ? 2000 + y : y}-${pad(m)}-${pad(d)}`, today);
  let date: string | undefined;
  for (const m of all.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g)) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    date = currency === "USD" ? ok(y, a, b) ?? ok(y, b, a) : ok(y, b, a) ?? ok(y, a, b);
    if (date) break;
  }
  if (!date) for (const m of all.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) { date = ok(+m[1], +m[2], +m[3]); if (date) break; }
  if (!date) for (const m of all.matchAll(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s,-]+(\d{4}|\d{2})\b/g)) {
    const month = MONTHS.indexOf(m[2].toLowerCase());
    date = month < 0 ? undefined : ok(+m[3], month + 1, +m[1]);
    if (date) break;
  }
  if (!date) return {};
  // the colon after the label is often read as a 1 ("Time 112:42:59"): no hour has three digits
  const t = /\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*([AaPp][Mm])?\b/.exec(all.replace(/(\btime\b\W*)1(\d{2}:\d{2})/gi, "$1$2"));
  if (!t) return { date };
  let h = +t[1];
  if (t[3]) h = (h % 12) + (/p/i.test(t[3]) ? 12 : 0);
  return { date, time: `${pad(h)}:${t[2]}` };
}

/** Lines that open the body of a bill: everything above the first of them is the header. */
const BODY = /\b(bill|invoice\s*no|receipt\s*no|txn|trans|date|dt|time|nozzle|pump|product|prod|rate|volume|qty|amount|vehicle|preset)\b/i;
const TITLE = /\b(tax\s*invoice|original|duplicate|welcome|cash\s*memo|customer\s*copy|thank|visit)\b/i;
const STATION_WORD = /\b(fuel|fuels|filling|service\s*station|petroleum|petro|auto|automobiles|motors|enterprises|agenc(y|ies)|traders|brothers|bros|sons|highway|centre|center)\b/i;
/** Header lines that are a phone or a tax number, not part of the address. */
const CONTACT = /\b(gst|gstin|tin|cin|pan|ph|phone|tel|mob|mobile|email|www)\b/i;
const HEADER_LINES = 8;

// words of one or two letters are left as printed: "MG Road", "NH 48", "SK Fuels"
const titleCase = (s: string) => s.replace(/[A-Za-z]{3,}/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());

/**
 * The station as the top of a bill names it: the oil company from a list of known ones, the
 * dealer's name from the first clearly read header line that is not a brand, a title or a number,
 * and the address from the clearly read lines under the name. A line with a station word ("Fuel
 * Station", "Motors") beats an earlier one without. There is no sum to check a name against, so an
 * unclear header gives no name.
 */
export function stationFromHeader(lines: OcrLine[]): { name?: string; brand?: string; address?: string } {
  const end = lines.findIndex((l) => BODY.test(text(l)));
  const header = lines.slice(0, Math.min(end < 0 ? HEADER_LINES : end, HEADER_LINES));
  const fix = (t: string) => t.replace(/0/g, "O").replace(/1/g, "I");
  let brand: string | undefined;
  const names: { name: string; marked: boolean; at: number }[] = [];
  const places: { text: string; at: number }[] = [];
  header.forEach((line, at) => {
    const t = text(line).replace(/\s+/g, " ").trim();
    const b = brandOf(t) ?? brandOf(fix(t));
    brand ??= b;
    // what is left of the line once the oil company's name is taken out of it
    let rest = t;
    for (const x of BRANDS) rest = rest.replace(new RegExp(x.forms.source, "gi"), " ");
    rest = spaced(rest.replace(/\b(corporation|corp|ltd|limited|dealers?|dealer\s*of)\b\.?/gi, " ").replace(/[^A-Za-z&.' -]/g, " ")).replace(/\s+/g, " ").trim();
    const words = rest.split(" ").filter((w) => /^[A-Za-z&.']{2,}$/.test(w));
    const letters = t.replace(/[^A-Za-z]/g, "").length, numbers = t.replace(/\D/g, "").length;
    const read = line.words.filter((w) => /[A-Za-z]{2}/.test(w.text));
    if (TITLE.test(t) || !words.length || !read.length || read.reduce((n, w) => n + w.confidence, 0) / read.length < MIN_WORD_CONFIDENCE) return;
    if (words.length >= 2 && numbers <= letters / 2) names.push({ name: titleCase(words.join(" ")).slice(0, 60), marked: STATION_WORD.test(rest), at });
    // an address line may carry a sector or a pin code; a phone or a tax number is mostly digits or says what it is, and a line with a colon is a field of the bill
    if (numbers < letters && !CONTACT.test(t) && !t.includes(":")) places.push({ text: spaced(titleCase(t.replace(/[^A-Za-z0-9&.,'/ -]/g, " "))).replace(/\s+/g, " ").trim(), at });
  });
  const pick = names.find((n) => n.marked) ?? names[0];
  // the address is the unbroken run of lines right under the name
  const under: string[] = [];
  for (let at = (pick?.at ?? header.length) + 1; places.some((p) => p.at === at); at++) under.push(places.find((p) => p.at === at)!.text);
  const address = under.join(", ").slice(0, 160);
  return { ...(pick ? { name: pick.name } : {}), ...(brand ? { brand } : {}), ...(address ? { address } : {}) };
}

const FUELS: [FuelType, RegExp][] = [["petrol", /\b(petrol|xp\s?9[15]|xp\s?100)\b/i], ["diesel", /\b(diesel|hsd)\b/i], ["cng", /\bcng\b/i]];
/** The fuel the bill is for. A line naming the place ("HP Petrol Pump") does not count, and a bill naming two fuels is no answer. */
export function findFuel(lines: OcrLine[]): FuelType | undefined {
  const body = lines.map(text).filter((t) => !/\b(pump|station|bunk|petroleum)\b/i.test(t));
  const found = FUELS.filter(([, word]) => body.some((t) => word.test(t)));
  return found.length === 1 ? found[0][0] : undefined;
}

/** The vehicle number a bill prints when the attendant entered one ("Vehi.No:MH12AB1234"); "NotEntered" has no digits and is none. */
export function findVehicleNo(lines: OcrLine[]): string | undefined {
  for (const l of lines) {
    const m = /\bveh(i|icle)?\b\.?\s*(no|num|number)?\b\.?\s*[:=-]?\s*(.+)$/i.exec(text(l));
    const plate = m?.[3].toUpperCase().replace(/[^A-Z0-9]/g, "") ?? "";
    if (plate.length >= 6 && plate.length <= 11 && /[A-Z]/.test(plate) && /\d/.test(plate)) return plate;
  }
  return undefined;
}

export type BillRead = { amountMinor?: number; quantityMilli?: number; date?: string; time?: string; stationName?: string; stationBrand?: string; stationAddress?: string; fuel?: FuelType; vehicleNo?: string };

/** Whether what was read off a photo is a bill's: a photo of anything else is not asked for a station, and is where an odometer may be. */
export const isBill = (r: BillRead) => !!(r.amountMinor || r.quantityMilli || r.date || r.fuel);

/**
 * A fuel bill's fields from its text. Amount, quantity and rate come from their labelled lines; the
 * amount also from UnMoney's stricter rules for totals. Two of the three read with confidence give
 * the third; all three count even when read less surely, as long as they agree, and even when read
 * weakly, when amount = quantity × rate holds as exactly as their printed decimals allow.
 * Otherwise only an amount found by the strict rules is kept.
 */
export function readBill(lines: OcrLine[], today: string, currency: string): BillRead {
  const one = 10 ** currencyDecimals(currency);
  const strict = pickAmount(lines);
  let quantity = labelled(lines, QUANTITY, [RATE, NOISE], parseDecimal);
  let rate = labelled(lines, RATE, [NOISE], parseDecimal);
  let amount: Found | null = strict !== null ? { value: strict, sure: true, weak: false } : labelled(lines, AMOUNT, [RATE, QUANTITY, NOISE], parseAmount);
  // each printed number is rounded to its last place: the sum can be off by half of that from each, and no more
  const exact = !!(amount && quantity && rate) && Math.abs(quantity.value * rate.value - amount.value) <= 0.005 * (quantity.value + rate.value) + 0.01;
  if (!exact) [amount, quantity, rate] = [amount, quantity, rate].map((f) => (f?.weak ? null : f));
  const out: BillRead = { ...findDate(lines, today, currency) };

  const minor = (f: Found | null) => (f ? Math.round(f.value * one) : undefined);
  const all = reconcile({ amountMinor: minor(amount), quantityMilli: quantity ? Math.round(quantity.value * 1000) : undefined, unitPriceMinor: rate ? rate.value * one : undefined }, currency);
  const three = !!(amount && quantity && rate);
  // three numbers that agree vouch for each other; two must each be read with confidence
  const trusted = three ? !all.issue : [amount, quantity, rate].filter((f) => f?.sure).length >= 2 && [amount, quantity, rate].filter(Boolean).every((f) => f!.sure);
  if (trusted && all.amountMinor && all.quantityMilli) { out.amountMinor = all.amountMinor; out.quantityMilli = all.quantityMilli; }
  else if (strict !== null && !three) out.amountMinor = Math.round(strict * one);

  const station = stationFromHeader(lines);
  if (station.name) out.stationName = station.name;
  if (station.brand) out.stationBrand = station.brand;
  if (station.address) out.stationAddress = station.address;
  const fuel = findFuel(lines), vehicleNo = findVehicleNo(lines);
  if (fuel) out.fuel = fuel;
  if (vehicleNo) out.vehicleNo = vehicleNo;
  return out;
}

/**
 * The odometer among the runs of digits read off a dashboard, in metres: the longest number of
 * three to seven digits (and a tenths digit after a point, when one was read) that sits after the
 * last fill-up's reading by a believable distance. With no earlier reading there is nothing to
 * check against, so it must be read with confidence.
 */
export function pickOdometer(words: OcrWord[], ctx: { prevOdometerM?: number; nextOdometerM?: number }): number | null {
  const checked = ctx.prevOdometerM !== undefined;
  const fits = words.flatMap((w) => {
    // "12,410" is grouped; "12345.6" has tenths of a kilometre; "880.39" is money, and "18:04" the clock
    const [, s, tenth] = /^(\d{3,7})(?:[.,](\d))?$/.exec(digits(w.text).replace(/^(\d{1,3})[.,](\d{3})\b/, "$1$2")) ?? [];
    if (!s || w.confidence < (checked ? BACKED_UP_CONFIDENCE : MIN_WORD_CONFIDENCE)) return [];
    const m = Number(s) * 1000 + Number(tenth ?? 0) * 100;
    return Number(s) > 0 && odometerFits(m, ctx) ? [{ m, len: s.length, confidence: w.confidence }] : [];
  });
  if (!fits.length) return null;
  fits.sort((a, b) => b.len - a.len || b.confidence - a.confidence);
  // two different readings as likely as each other: no answer
  if (fits.length > 1 && fits[1].len === fits[0].len && fits[1].m !== fits[0].m && checked === false) return null;
  return fits[0].m;
}
