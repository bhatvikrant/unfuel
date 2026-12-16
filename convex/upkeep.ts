/**
 * Costs other than fuel, and what they bring due: a service, insurance, the pollution check, tyres,
 * a repair. One entry is one thing done or paid on a day. It may say when its kind is next due, by
 * day, by odometer reading, or both; the newest entry of a kind is the one whose reminder stands
 * (convex/lib/upkeep.ts). Not queued offline (src/offline/specs.ts): saving one needs a connection.
 */
import { ConvexError, v, type ObjectType } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { checkPhotos } from "./fillUps";
import { dropPhotos } from "./files";
import { own, requireUserId } from "./lib/access";
import { CURRENCY_CODES } from "./lib/currencies";
import { isRealDate } from "./lib/fuelRead";
import { MOST, restated } from "./lib/restate";
import { cleanSummary } from "./lib/upkeepRead";
import { upkeepKind } from "./schema";
import { ensureSettings, settingsOf } from "./settings";

/** Far more than a vehicle gathers in its life: keeps every read of an account's entries bounded. */
export const MAX_UPKEEP = 1000;

const fields = {
  kind: upkeepKind,
  title: v.optional(v.string()),
  date: v.string(),
  amountMinor: v.optional(v.number()),
  odometerM: v.optional(v.number()),
  nextDate: v.optional(v.string()),
  nextOdometerM: v.optional(v.number()),
  note: v.optional(v.string()),
  summary: v.optional(v.string()),
};
type Fields = ObjectType<typeof fields>;

const cut = (s: string | undefined, max: number) => s?.replace(/\s+/g, " ").trim().slice(0, max) || undefined;
function whole(n: number | undefined, max: number, what: string): number | undefined {
  if (n === undefined) return undefined;
  if (!Number.isInteger(n) || n <= 0 || n > max) throw new ConvexError(`That ${what} does not look right`);
  return n;
}

/** An entry as it is stored. Every field is given: one left out is cleared (the form sends them all). */
function clean(a: Fields) {
  if (!isRealDate(a.date)) throw new ConvexError("That date does not look right");
  if (a.nextDate !== undefined && !isRealDate(a.nextDate)) throw new ConvexError("That due date does not look right");
  return {
    kind: a.kind, title: cut(a.title, 60), date: a.date,
    amountMinor: whole(a.amountMinor, MOST.upkeep, "amount"),
    odometerM: whole(a.odometerM, 10_000_000_000, "odometer reading"),
    nextDate: a.nextDate,
    nextOdometerM: whole(a.nextOdometerM, 10_000_000_000, "odometer reading"),
    note: cut(a.note, 500),
    summary: cleanSummary(a.summary) || undefined,
  };
}

/** Every entry of the user, for every vehicle: the app shows the current vehicle's. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    return await ctx.db.query("upkeep").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_UPKEEP);
  },
});

export const create = mutation({
  args: {
    vehicleId: v.id("vehicles"),
    /** The currency the cost was typed in. A copy of the app that does not say means the account's. */
    currency: v.optional(v.string()),
    /** Uploaded and claimed (convex/files.ts), kept with the entry. */
    photoIds: v.optional(v.array(v.id("_storage"))),
    ...fields,
  },
  handler: async (ctx, { vehicleId, currency, photoIds = [], ...args }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, vehicleId);
    const rows = await ctx.db.query("upkeep").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_UPKEEP);
    if (rows.length >= MAX_UPKEEP) throw new ConvexError("That is the most entries an account can keep");
    const settings = await ensureSettings(ctx, userId);
    // The entry is in the currency its dialog asked the cost in, as a typed fill-up is (`typedIn` in convex/fillUps.ts). The account's can be another
    // when this runs: changed on another device a moment before, or on this one, where the change still waits behind earlier writes (src/offline/sync.ts).
    if (currency !== undefined && currency !== settings.currency && !CURRENCY_CODES.has(currency)) throw new ConvexError("Unknown currency");
    await checkPhotos(ctx, userId, photoIds, "An entry");
    return await ctx.db.insert("upkeep", { userId, vehicleId, currency: currency ?? settings.currency, ...clean(args), photoIds });
  },
});

export const update = mutation({
  args: {
    id: v.id("upkeep"),
    /** The currency the cost was typed in. A copy of the app that does not say means the entry's own. */
    currency: v.optional(v.string()),
    /** Photos added with this save, after the ones it has. A saved photo stays: it is the record of the bill. */
    addPhotoIds: v.optional(v.array(v.id("_storage"))),
    ...fields,
  },
  handler: async (ctx, { id, currency, addPhotoIds = [], ...args }) => {
    const userId = await requireUserId(ctx);
    const before = await own(ctx, userId, id);
    const entry = clean(args);
    // The cost is in the currency it was typed in. An entry's own changes in one way only, a change of currency that took the amounts with it
    // (convex/currency.ts: they were in the new one all along), so a cost typed under the old one, in a dialog left open on another device,
    // is that figure in the entry's own. One the entry's currency cannot hold is refused.
    const amountMinor = entry.amountMinor === undefined ? undefined : restated(entry.amountMinor, currency ?? before.currency, before.currency, MOST.upkeep);
    if (amountMinor === null) throw new ConvexError("This entry is in another currency now. Open it again to edit it.");
    // the same photo sent twice (a save retried) is kept once
    const photoIds = [...new Set([...(before.photoIds ?? []), ...addPhotoIds])];
    await checkPhotos(ctx, userId, photoIds, "An entry");
    await ctx.db.patch("upkeep", id, { ...entry, amountMinor, photoIds });
    return null;
  },
});

/** The "Send to UnMoney" button of an entry: its cost, as saved, as an expense there (convex/unMoney.ts). */
export const sendToUnMoney = mutation({
  args: { id: v.id("upkeep") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const u = await own(ctx, userId, id);
    if (u.unMoneySentAt) throw new ConvexError("This entry is already in UnMoney");
    if (!u.amountMinor) throw new ConvexError("Save a cost for this entry first");
    if (!(await settingsOf(ctx, userId))?.unMoney) throw new ConvexError("Connect UnMoney first, under More");
    await ctx.db.patch("upkeep", id, { unMoneyError: undefined });
    await ctx.scheduler.runAfter(0, internal.unMoney.send, { upkeepId: id, attempt: 0 });
    return null;
  },
});

/** The addresses of an entry's photos, in order, or null when it is not the caller's. */
export const photos = query({
  args: { id: v.id("upkeep") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const u = await ctx.db.get(id);
    if (!u || u.userId !== userId) return null;
    return await Promise.all((u.photoIds ?? []).map((p) => ctx.storage.getUrl(p)));
  },
});

export const remove = mutation({
  args: { id: v.id("upkeep") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const u = await own(ctx, userId, id);
    await dropPhotos(ctx, userId, u.photoIds ?? []);
    await ctx.db.delete("upkeep", id);
    return null;
  },
});
