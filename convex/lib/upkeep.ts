/**
 * What the upkeep entries bring due (convex/upkeep.ts). Pure, so the app works it out on the device
 * from the entries it already has.
 */
export type Kind = "service" | "insurance" | "emission" | "tyres" | "repair" | "other";
export const KIND_NAMES: Record<Kind, string> = { service: "Service", insurance: "Insurance", emission: "Pollution check", tyres: "Tyres", repair: "Repair", other: "Other" };
export const KINDS = Object.keys(KIND_NAMES) as Kind[];

export type Reminder = { kind: Kind; title?: string; date: string; nextDate?: string; nextOdometerM?: number };
/** `by` says whether the day is the one written down, or worked out from an odometer reading. */
export type Due<T> = { entry: T; date: string; by: "date" | "distance" };

/** What an entry is called: the rider's own words for it, else its kind. */
export const entryName = (e: { kind: Kind; title?: string }) => e.title ?? KIND_NAMES[e.kind];

/** Entries of a kind follow one another: a later service answers the reminder of the one before. "Other" is many things, told apart by their titles. */
const thread = (e: Reminder) => (e.kind === "other" ? `other:${(e.title ?? "").toLowerCase()}` : e.kind);

/**
 * What is due, soonest first: for each kind, the reminder of its newest entry. A reading is turned
 * into a day by `reaches` (the day the odometer gets there at the rider's pace, or null when that
 * cannot be told). With both a day and a reading, the earlier counts.
 */
export function dues<T extends Reminder>(entries: T[], reaches: (odometerM: number) => string | null): Due<T>[] {
  const newest = new Map<string, T>();
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) newest.set(thread(e), e);
  const out: Due<T>[] = [];
  for (const entry of newest.values()) {
    const byReading = entry.nextOdometerM !== undefined ? reaches(entry.nextOdometerM) : null;
    if (byReading && (!entry.nextDate || byReading < entry.nextDate)) out.push({ entry, date: byReading, by: "distance" });
    else if (entry.nextDate) out.push({ entry, date: entry.nextDate, by: "date" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
