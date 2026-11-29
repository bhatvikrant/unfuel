/**
 * The rider's fuel stations. Each is tied to a Google place where one was found (convex/places.ts);
 * the place ID is kept for good, Google's name only as a copy that is refetched (Places policy),
 * and what the bill itself said as the rider's own record. Stations are private to the account.
 */
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { own, requireUserId } from "./lib/access";
import { idempotent } from "./lib/idempotency";
import { locatedThen } from "./lib/stations";

/** Far more than a rider refuels at. */
const MAX_STATIONS = 500;

const cut = (s: string | undefined, max: number) => s?.replace(/\s+/g, " ").trim().slice(0, max) || undefined;
/** A fill-up's location as a station's position: only one fixed when the fuel was bought says where the station is. */
const fixOf = (f: Doc<"fillUps"> | null): { lat?: number; lng?: number } => (f && locatedThen(f) ? { lat: f.lat, lng: f.lng } : {});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const rows = await ctx.db.query("stations").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_STATIONS);
    return rows.filter((s) => !s.deletedAt);
  },
});

/** The rider's own name for a station; empty goes back to Google's or the bill's. */
export const rename = mutation({
  args: { id: v.id("stations"), name: v.string(), clientKey: v.optional(v.string()) },
  handler: async (ctx, { id, name }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, id);
    await ctx.db.patch("stations", id, { customName: cut(name, 80) });
    return null;
  },
});

/** Two rows that are one station: every fill-up of `from` moves to `into`. */
export const merge = mutation({
  args: { from: v.id("stations"), into: v.id("stations") },
  handler: async (ctx, { from, into }) => {
    const userId = await requireUserId(ctx);
    if (from === into) return null;
    await own(ctx, userId, from);
    await own(ctx, userId, into);
    for await (const f of ctx.db.query("fillUps").withIndex("by_stationId", (q) => q.eq("stationId", from))) {
      await ctx.db.patch("fillUps", f._id, { stationId: into });
    }
    await ctx.db.patch("stations", from, { deletedAt: Date.now() });
    return null;
  },
});

/**
 * Delete a station. Its fill-ups stay, with no station: marked as the rider's choice, so detection
 * does not put one back. Picking the same Google place again later brings the station back.
 */
export const remove = mutation({
  args: { id: v.id("stations") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, id);
    for await (const f of ctx.db.query("fillUps").withIndex("by_stationId", (q) => q.eq("stationId", id))) {
      await ctx.db.patch("fillUps", f._id, { stationId: undefined, stationSetBy: "user" });
    }
    await ctx.db.patch("stations", id, { deletedAt: Date.now() });
    return null;
  },
});

/** A station Google does not have, by the name the rider typed, set on a fill-up. */
export const chooseCustom = mutation({
  args: { fillUpId: v.optional(v.id("fillUps")), name: v.string(), clientKey: v.optional(v.string()) },
  handler: async (ctx, { fillUpId, name, clientKey }) => {
    const userId = await requireUserId(ctx);
    return await idempotent(ctx, userId, clientKey, async () => {
      const customName = cut(name, 80);
      if (!customName) throw new ConvexError("Type the station’s name");
      const fill = fillUpId ? await own(ctx, userId, fillUpId) : null;
      const id = await ctx.db.insert("stations", { userId, customName, ...fixOf(fill) });
      if (fill) await ctx.db.patch("fillUps", fill._id, { stationId: id, stationSetBy: "user" });
      return id;
    });
  },
});

// ---- for convex/places.ts ----

export const forDetect = internalQuery({
  args: { fillUpId: v.id("fillUps") },
  handler: async (ctx, { fillUpId }) => {
    const f = await ctx.db.get(fillUpId);
    if (!f || f.deletedAt || f.stationId || f.stationSetBy === "user") return null;
    const at = fixOf(f);
    // nowhere to look around and no name to look for: the fill-up is left without a station
    if (at.lat === undefined && !f.billStation?.name) return null;
    const stations = (await ctx.db.query("stations").withIndex("by_userId", (q) => q.eq("userId", f.userId)).take(MAX_STATIONS)).filter((s) => !s.deletedAt);
    return {
      userId: f.userId, ...at, accuracyM: f.accuracyM, bill: f.billStation ?? {},
      stations: stations.map((s) => ({ id: s._id, lat: s.lat, lng: s.lng, billName: s.billName, billBrand: s.billBrand, billAddress: s.billAddress, googleName: s.googleName })),
    };
  },
});

/** A Google place as it is handed over: its coordinates are never stored (Places policy), only the rider's own fix is. */
export const place = v.object({ placeId: v.string(), name: v.string(), address: v.optional(v.string()) });

/** The rider's station for a Google place: the one they have, or a new one. Its coordinates are the rider's own fix when there is one. */
async function stationForPlace(ctx: MutationCtx, userId: Id<"users">, p: { placeId: string; name: string; address?: string }, at: { lat?: number; lng?: number }, bill: { name?: string; brand?: string; address?: string }) {
  const have = await ctx.db.query("stations").withIndex("by_userId_and_placeId", (q) => q.eq("userId", userId).eq("placeId", p.placeId)).first();
  const google = { googleName: cut(p.name, 120), googleAddress: cut(p.address, 200), googleFetchedAt: Date.now() };
  if (have) {
    await ctx.db.patch("stations", have._id, { ...google, deletedAt: undefined, lat: have.lat ?? at.lat, lng: have.lng ?? at.lng, billName: have.billName ?? bill.name, billBrand: have.billBrand ?? bill.brand, billAddress: have.billAddress ?? bill.address });
    return have._id;
  }
  return await ctx.db.insert("stations", { userId, placeId: p.placeId, lat: at.lat, lng: at.lng, billName: bill.name, billBrand: bill.brand, billAddress: bill.address, ...google });
}

/**
 * Set a fill-up's station: one of the rider's own, a Google place, or (when Google had nothing but
 * the bill gave a name) a station by the bill's name. Detection (`by: "auto"`) never replaces a
 * station the rider chose.
 */
export const attach = internalMutation({
  args: {
    userId: v.id("users"),
    fillUpId: v.optional(v.id("fillUps")),
    by: v.union(v.literal("auto"), v.literal("user")),
    stationId: v.optional(v.id("stations")),
    place: v.optional(place),
    /** The fill-up's location is not the place's (the place was found by the bill's text, elsewhere): it is not kept as the station's position. */
    away: v.optional(v.boolean()),
  },
  handler: async (ctx, { userId, fillUpId, by, stationId, place: p, away }): Promise<Id<"stations"> | null> => {
    const fill = fillUpId ? await ctx.db.get(fillUpId) : null;
    if (fillUpId && (!fill || fill.userId !== userId || fill.deletedAt)) return null;
    if (fill && by === "auto" && (fill.stationId || fill.stationSetBy === "user")) return null;
    const bill = fill?.billStation ?? {};
    let id = stationId ?? null;
    if (id) {
      const s = await ctx.db.get(id);
      if (!s || s.userId !== userId) return null;
      // a station with no position yet takes the fill-up's, and one no bill has named yet takes this bill's name: the next bill is checked against it, with no call to Google
      const fix = fixOf(fill);
      await ctx.db.patch("stations", id, { lat: s.lat ?? fix.lat, lng: s.lng ?? fix.lng, ...(!s.billName && bill.name ? { billName: bill.name, billBrand: s.billBrand ?? bill.brand, billAddress: s.billAddress ?? bill.address } : {}) });
    } else if (p) {
      id = await stationForPlace(ctx, userId, p, away ? {} : fixOf(fill), bill);
    } else if (bill.name || bill.brand) {
      id = await ctx.db.insert("stations", { userId, ...fixOf(fill), billName: bill.name, billBrand: bill.brand, billAddress: bill.address });
    }
    if (id && fill) await ctx.db.patch("fillUps", fill._id, { stationId: id, stationSetBy: by });
    return id;
  },
});

export const forRefresh = internalQuery({
  args: { userId: v.id("users"), id: v.id("stations") },
  handler: async (ctx, { userId, id }) => {
    const s = await ctx.db.get(id);
    return s && s.userId === userId && s.placeId ? { placeId: s.placeId, googleFetchedAt: s.googleFetchedAt ?? 0 } : null;
  },
});

/** Google's current name for a station, or the news that the place is gone (its copy is dropped, the bill's name stays). */
export const saveRefresh = internalMutation({
  args: { id: v.id("stations"), name: v.optional(v.string()), address: v.optional(v.string()) },
  handler: async (ctx, { id, name, address }) => {
    if (!(await ctx.db.get(id))) return null;
    await ctx.db.patch("stations", id, { googleName: cut(name, 120), googleAddress: cut(address, 200), googleFetchedAt: Date.now() });
    return null;
  },
});
