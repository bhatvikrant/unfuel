/**
 * Fuel stations: how near is near, which Google result is the one, and which name to show. Pure,
 * shared by the detection on the server (convex/places.ts) and the lists in the app.
 */

/** Two fill-ups this close are at the same station. */
export const SAME_STATION_M = 150;
/** With no bill name to go by, the nearest result is taken only this close, and only if the next is twice as far. */
const SURE_WITHIN_M = 60;
/** A copy of Google's name is refetched when older than this (Places policy). */
export const GOOGLE_NAME_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type LatLng = { lat: number; lng: number };

export function haversineM(a: LatLng, b: LatLng): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A rider is taken to be still at the pump this long after the bill was printed. */
const STILL_THERE_MS = 30 * 60_000;

/**
 * Whether a fill-up's location was fixed when the fuel was bought, so that it says where the
 * station is. `locatedOn` is when it was fixed, "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" on the rider's
 * clock. With both times known: within half an hour of the fill-up's. With only the days: the same
 * day, give or take one. A fill-up with no time is a bill that prints none, dated another day than
 * its photo: the day after it counts only in its first hours (a bill photographed past midnight).
 * A bill photographed or added later is somewhere else.
 */
export function locatedThen(f: { date: string; time?: string; locatedOn?: string }): boolean {
  if (!f.locatedOn) return true;
  const [day, clock] = f.locatedOn.split("T");
  if (clock && f.time) return Math.abs(Date.parse(`${f.date}T${f.time}Z`) - Date.parse(`${day}T${clock}Z`)) <= STILL_THERE_MS;
  const daysAfter = Math.round((Date.parse(day) - Date.parse(f.date)) / 86_400_000);
  if (daysAfter === 1 && clock) return clock < "03:00";
  return Math.abs(daysAfter) <= 1;
}

/**
 * Where a station is, for the map: its own position, else that of a fill-up the rider set it on by hand, which the station is not
 * given when it is picked on Add. Not of one it was found for by itself: the server left the position out there because the bill's
 * words named a place somewhere else (convex/stations.ts, attach: away).
 */
export function stationAt(s: { _id: string; lat?: number; lng?: number }, fills: { stationId?: string; stationSetBy?: string; date: string; time?: string; lat?: number; lng?: number; locatedOn?: string }[]): LatLng | null {
  if (s.lat !== undefined && s.lng !== undefined) return { lat: s.lat, lng: s.lng };
  for (const f of fills) if (f.stationId === s._id && f.stationSetBy === "user" && f.lat !== undefined && f.lng !== undefined && locatedThen(f)) return { lat: f.lat, lng: f.lng };
  return null;
}

/** The nearest of the rider's own stations within reach, by their own GPS fixes. */
export function nearestOwn<T extends { lat?: number; lng?: number }>(stations: T[], at: LatLng, within = SAME_STATION_M): T | null {
  let best: T | null = null, bestM = within;
  for (const s of stations) {
    if (s.lat === undefined || s.lng === undefined) continue;
    const m = haversineM(at, { lat: s.lat, lng: s.lng });
    if (m <= bestM) { best = s; bestM = m; }
  }
  return best;
}

/** Oil companies as bills and Google write them, each with the forms OCR and people use. */
export const BRANDS: { name: string; forms: RegExp }[] = [
  { name: "Indian Oil", forms: /\b(indian\s*oil|indianoil|iocl|ioc)\b/i },
  { name: "Bharat Petroleum", forms: /\b(bharat\s*petroleum|bpcl|bharat\s*petro)\b/i },
  { name: "HP", forms: /\b(hindustan\s*petroleum|hpcl|hp)\b/i },
  { name: "Shell", forms: /\bshell\b/i },
  { name: "Nayara", forms: /\b(nayara|essar)\b/i },
  { name: "Jio-bp", forms: /\b(jio\s*-?\s*bp|reliance)\b/i },
];
export const brandOf = (text: string): string | undefined => BRANDS.find((b) => b.forms.test(text))?.name;
/** A station's oil company: from its bill first, then from Google's name for it. */
export const stationBrand = (s: { billName?: string; billBrand?: string; googleName?: string }): string | undefined =>
  brandOf(`${s.billBrand ?? ""} ${s.billName ?? ""}`) ?? brandOf(s.googleName ?? "");

const GENERIC = new Set(["fuel", "fuels", "filling", "station", "service", "petrol", "pump", "petroleum", "auto", "the", "and", "of", "co", "pvt", "ltd", "limited", "corporation"]);
/** The words that tell one station from another: lower case, no brand, no "fuel station". */
export function nameWords(text: string): string[] {
  let t = text.toLowerCase();
  for (const b of BRANDS) t = t.replace(new RegExp(b.forms.source, "gi"), " ");
  return t.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !GENERIC.has(w));
}

export type Candidate = { placeId: string; name: string; address?: string; distanceM?: number };
export type BillStation = { name?: string; brand?: string; address?: string };

/** An address's words and numbers, with the short forms bills print spelled out ("Sec.41" is "Sector 41"). No pin code: Google's short address has none. */
function addressWords(text: string): Set<string> {
  const full: Record<string, string> = { sec: "sector", rd: "road" };
  return new Set((text.toLowerCase().match(/[a-z]{2,}|\d+/g) ?? []).filter((w) => w.length < 6 || !/\d/.test(w)).map((w) => full[w] ?? w));
}

/** Whether a result sits where the bill says it is: every number of the bill's address ("41" of "Sec. 41"), and at least two of its words. */
function sameLocality(c: Candidate, bill: BillStation): boolean {
  const theirs = addressWords(c.address ?? "");
  const words = [...addressWords(bill.address ?? "")];
  return words.filter((w) => theirs.has(w)).length >= 2 && words.every((w) => !/\d/.test(w) || theirs.has(w));
}

/** How well a Google result matches what the bill says: the brand counts, each shared word counts more. */
function matchScore(c: Candidate, bill: BillStation): number {
  const brand = bill.brand ? brandOf(bill.brand) ?? bill.brand : bill.name ? brandOf(bill.name) : undefined;
  const words = new Set(nameWords(bill.name ?? ""));
  const theirs = nameWords(c.name);
  return (brand && brandOf(c.name) === brandOf(brand) ? 1 : 0) + theirs.filter((w) => words.has(w)).length * 2;
}

/** Whether a result is plainly another oil company's than the bill's. */
function otherBrand(c: Candidate, bill: BillStation): boolean {
  const theirs = brandOf(c.name), ours = brandOf(`${bill.brand ?? ""} ${bill.name ?? ""}`);
  return !!theirs && !!ours && theirs !== ours;
}

/** Whether the bill itself says a result is its station, by a word of the name or by the address. Without that a result is only the likeliest one nearby. */
export function billConfirms(c: Candidate, bill: BillStation): boolean {
  return matchScore(c, bill) >= 2 || sameLocality(c, bill);
}

/**
 * The station a fill-up was at, from Google's results nearest first, or null when it is not clear.
 * One result is it, unless it is another oil company's than the bill's. Several with a bill name: the best match, the nearer on a tie, and no match at
 * all is no answer. Several with no bill name: the nearest, only when it is very near and the next
 * is at least twice as far. A wrong station chosen quietly is worse than an empty field.
 */
export function pickStation(candidates: Candidate[], bill: BillStation = {}): Candidate | null {
  if (!candidates.length) return null;
  if (candidates.length === 1) return otherBrand(candidates[0], bill) ? null : candidates[0];
  if (bill.name || bill.brand) {
    const scored = candidates.map((c) => ({ c, score: matchScore(c, bill) })).filter((x) => x.score > 0);
    if (!scored.length) return null;
    scored.sort((a, b) => b.score - a.score || (a.c.distanceM ?? Infinity) - (b.c.distanceM ?? Infinity));
    // two stations of the same brand side by side, and nothing else to tell them apart
    if (scored.length > 1 && scored[0].score === scored[1].score && scored[0].c.distanceM === scored[1].c.distanceM) return null;
    return scored[0].c;
  }
  const [first, second] = candidates;
  if (first.distanceM === undefined || first.distanceM > SURE_WITHIN_M) return null;
  return second.distanceM === undefined || second.distanceM >= first.distanceM * 2 ? first : null;
}

/**
 * A text search result is taken only when the brand and at least one other word match the bill.
 * Failing that, when the brand or a word matches and it sits at the bill's address: Google lists
 * many stations under the oil company's name alone ("Hindustan Petroleum Corporation Limited").
 */
export function pickByText(candidates: Candidate[], bill: BillStation): Candidate | null {
  const named = candidates.filter((c) => matchScore(c, bill) >= 3);
  const hits = named.length ? named : candidates.filter((c) => matchScore(c, bill) > 0 && sameLocality(c, bill));
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Whether a bill plainly names another station than one of the rider's own: another oil company,
 * or a dealer's name that shares no word with the one an earlier bill gave the station. Google's
 * name is not held against it: it is often not the dealer's.
 */
export function billDenies(s: { billName?: string; billBrand?: string; googleName?: string }, bill: BillStation): boolean {
  const theirs = brandOf(`${s.billBrand ?? ""} ${s.billName ?? ""}`) ?? brandOf(s.googleName ?? ""), ours = brandOf(`${bill.brand ?? ""} ${bill.name ?? ""}`);
  if (theirs && ours && theirs !== ours) return true;
  const was = new Set(nameWords(s.billName ?? "")), now = nameWords(bill.name ?? "");
  return was.size > 0 && now.length > 0 && !now.some((w) => was.has(w));
}

/**
 * The rider's own station that an earlier bill named as this one does: the same words in the name
 * and not another oil company; among several, one at the bill's address first. For a fill-up with
 * no location to go by, so that the same bill does not make the same station twice.
 */
export function ownByBill<T extends { billName?: string; billBrand?: string; billAddress?: string; googleName?: string }>(stations: T[], bill: BillStation): T | null {
  const words = (name?: string) => nameWords(name ?? "").sort().join(" ");
  const named = words(bill.name);
  if (!named) return null;
  const same = stations.filter((s) => words(s.billName) === named && !billDenies(s, bill));
  return same.find((s) => sameLocality({ placeId: "", name: "", address: s.billAddress }, bill)) ?? same[0] ?? null;
}

export type StationNames = { customName?: string; googleName?: string; billName?: string; billBrand?: string; googleAddress?: string; billAddress?: string };

/**
 * The name shown: the rider's own, else Google's, else the bill's, else a plain fallback. Where
 * Google's name is the oil company's alone, the bill's says which station it is, so it goes first.
 */
export function stationName(s: StationNames): string {
  if (s.customName) return s.customName;
  if (s.googleName && (!s.billName || nameWords(s.googleName).length)) return s.googleName;
  if (s.billName) return s.billBrand && !brandOf(s.billName) ? `${s.billBrand} · ${s.billName}` : s.billName;
  return s.billBrand ? `${s.billBrand} station` : "Fuel station";
}
/** The name with nothing of Google's in it, for a screen with a map that is not theirs: Places content may not be shown with one. */
export const stationOwnName = (s: StationNames): string => stationName({ ...s, googleName: undefined });
export const stationAddress = (s: StationNames): string | undefined => s.googleAddress ?? s.billAddress;

/**
 * Where a station search looks around, best guess first: where the fill-up was made; failing that,
 * where the rider is now; failing that, where they last filled up. Only the first two are "here":
 * a list of stations nearby, and distances, mean something from those and nothing from the third.
 */
export function searchOrigin(fill: LatLng | null, device: LatLng | null, last: LatLng | null): { at: LatLng; here: boolean } | null {
  const here = fill ?? device;
  return here ? { at: here, here: true } : last ? { at: last, here: false } : null;
}

/**
 * Where the rider last filled up: the latest fill-up that says where. Its own place counts first
 * (where the photos were taken); a station picked by hand has none, one found by detection does.
 */
export function lastPlace(fills: { date: string; time?: string; lat?: number; lng?: number; stationId?: string }[], placeOf: (stationId: string) => LatLng | null): LatLng | null {
  const latest = [...fills].sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? ""));
  for (const f of latest) {
    const at = f.lat !== undefined && f.lng !== undefined ? { lat: f.lat, lng: f.lng } : f.stationId ? placeOf(f.stationId) : null;
    if (at) return at;
  }
  return null;
}
