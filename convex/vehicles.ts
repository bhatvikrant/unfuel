import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { own, requireUserId } from "./lib/access";
import { idempotent } from "./lib/idempotency";
import { CURRENCY_CODES } from "./lib/currencies";
import { MOST } from "./lib/restate";
import { BODIES, cleanPlate, isHexColor, MAX_VEHICLES } from "./lib/vehicles";
import { fuelType, vehicleBody, vehicleKind } from "./schema";
import { ensureSettings } from "./settings";
import { dropPhotos } from "./files";
import { MAX_UPKEEP } from "./upkeep";

const cleanName = (name: string) => {
  const n = name.replace(/\s+/g, " ").trim().slice(0, 40);
  if (!n) throw new ConvexError("Give the vehicle a name");
  return n;
};
const cleanTank = (tankMilli: number | undefined | null) => {
  if (tankMilli === undefined || tankMilli === null) return undefined;
  if (!Number.isInteger(tankMilli) || tankMilli <= 0 || tankMilli > 1_000_000) throw new ConvexError("That tank size does not look right");
  return tankMilli;
};
const cleanBudget = (budgetMinor: number | undefined | null) => {
  if (budgetMinor === undefined || budgetMinor === null) return undefined;
  if (!Number.isInteger(budgetMinor) || budgetMinor <= 0 || budgetMinor > MOST.budget) throw new ConvexError("That budget does not look right");
  return budgetMinor;
};
const whole = (n: number | undefined | null, min: number, max: number, what: string) => {
  if (n === undefined || n === null) return undefined;
  if (!Number.isInteger(n) || n < min || n > max) throw new ConvexError(`That ${what} does not look right`);
  return n;
};
/** The optional details of a vehicle, cleaned. `null` clears one (update); a key left out is left alone. */
const details = { color: v.optional(v.union(v.string(), v.null())), seatColor: v.optional(v.union(v.string(), v.null())), plate: v.optional(v.union(v.string(), v.null())), engineCc: v.optional(v.union(v.number(), v.null())), year: v.optional(v.union(v.number(), v.null())) };
function cleanDetails(a: { color?: string | null; seatColor?: string | null; plate?: string | null; engineCc?: number | null; year?: number | null }) {
  if ((a.color && !isHexColor(a.color)) || (a.seatColor && !isHexColor(a.seatColor))) throw new ConvexError("That colour does not look right");
  return {
    ...(a.color !== undefined ? { color: a.color?.toLowerCase() || undefined } : {}),
    ...(a.seatColor !== undefined ? { seatColor: a.seatColor?.toLowerCase() || undefined } : {}),
    ...(a.plate !== undefined ? { plate: (a.plate && cleanPlate(a.plate)) || undefined } : {}),
    ...(a.engineCc !== undefined ? { engineCc: whole(a.engineCc, 1, 20_000, "engine size") } : {}),
    ...(a.year !== undefined ? { year: whole(a.year, 1900, 2100, "year") } : {}),
  };
}

/**
 * The vehicle a new fill-up goes to: the one named, else the current one, else the first, else a
 * new "My vehicle". The app asks for a vehicle before anything else (AppShell.tsx), so the last is
 * only for a fill-up that arrives without one: an older copy of the app, or one queued offline.
 */
export async function vehicleFor(ctx: MutationCtx, userId: Id<"users">, vehicleId?: Id<"vehicles">): Promise<Id<"vehicles">> {
  if (vehicleId) return (await own(ctx, userId, vehicleId))._id;
  const settings = await ensureSettings(ctx, userId);
  const current = settings.currentVehicleId && (await ctx.db.get(settings.currentVehicleId));
  if (current && !current.deletedAt) return current._id;
  const first = (await ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_VEHICLES)).find((x) => !x.deletedAt);
  const id = first?._id ?? (await ctx.db.insert("vehicles", { userId, name: "My vehicle", kind: "bike", fuelType: "petrol", order: 0 }));
  await ctx.db.patch("settings", settings._id, { currentVehicleId: id });
  return id;
}

/** Every vehicle of the user, archived ones included (they still own fill-ups), in their order. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const rows = await ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_VEHICLES);
    return rows.sort((a, b) => a.order - b.order || a._creationTime - b._creationTime);
  },
});

export const create = mutation({
  args: { name: v.string(), kind: vehicleKind, fuelType, tankMilli: v.optional(v.number()), body: v.optional(vehicleBody), ...details, clientKey: v.optional(v.string()) },
  handler: async (ctx, { clientKey, ...args }) => {
    const userId = await requireUserId(ctx);
    return await idempotent(ctx, userId, clientKey, async () => {
      const rows = await ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_VEHICLES);
      if (rows.length >= MAX_VEHICLES) throw new ConvexError("That is the most vehicles an account can have");
      const id = await ctx.db.insert("vehicles", {
        userId, name: cleanName(args.name), kind: args.body ? BODIES[args.body].kind : args.kind, fuelType: args.fuelType, tankMilli: cleanTank(args.tankMilli),
        body: args.body, ...cleanDetails(args), order: rows.length,
      });
      const settings = await ensureSettings(ctx, userId);
      await ctx.db.patch("settings", settings._id, { currentVehicleId: id });
      return id;
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("vehicles"),
    name: v.optional(v.string()),
    kind: v.optional(vehicleKind),
    fuelType: v.optional(fuelType),
    tankMilli: v.optional(v.union(v.number(), v.null())),
    budgetMinor: v.optional(v.union(v.number(), v.null())),
    /** The currency `budgetMinor` was typed in. A copy of the app that does not say means the account's. */
    budgetCurrency: v.optional(v.string()),
    body: v.optional(vehicleBody),
    ...details,
    clientKey: v.optional(v.string()),
  },
  handler: async (ctx, { id, clientKey: _clientKey, name, tankMilli, budgetMinor, budgetCurrency, color, seatColor, plate, engineCc, year, ...rest }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, id);
    if (budgetCurrency !== undefined && !CURRENCY_CODES.has(budgetCurrency)) throw new ConvexError("Unknown currency");
    await ctx.db.patch("vehicles", id, {
      ...rest,
      ...(rest.body ? { kind: BODIES[rest.body].kind } : {}),
      ...(name !== undefined ? { name: cleanName(name) } : {}),
      ...(tankMilli !== undefined ? { tankMilli: cleanTank(tankMilli) } : {}),
      // a budget is kept with its currency, and cleared with it
      ...(budgetMinor !== undefined ? { budgetMinor: cleanBudget(budgetMinor), budgetCurrency: budgetMinor === null ? undefined : budgetCurrency ?? (await ensureSettings(ctx, userId)).currency } : {}),
      ...cleanDetails({ color, seatColor, plate, engineCc, year }),
    });
    return null;
  },
});

/**
 * Archive (its fill-ups stay) or bring back. Any vehicle can be archived, the last one too. When the
 * current one is, no other is named in its place: the app shows the first one left, and asks for a
 * vehicle (or to bring one back) when none is.
 */
export const setArchived = mutation({
  args: { id: v.id("vehicles"), archived: v.boolean(), clientKey: v.optional(v.string()) },
  handler: async (ctx, { id, archived }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, id);
    await ctx.db.patch("vehicles", id, { deletedAt: archived ? Date.now() : undefined });
    const settings = await ensureSettings(ctx, userId);
    if (archived && settings.currentVehicleId === id) await ctx.db.patch("settings", settings._id, { currentVehicleId: undefined });
    return null;
  },
});

const DROP_BATCH = 200;

/**
 * Mark a deleted vehicle's fill-ups deleted, a batch at a time. The nightly purge (fillUps.purgeDeleted)
 * then removes them with their photos, as it does any deleted fill-up.
 */
async function dropFillUps(ctx: MutationCtx, userId: Id<"users">, vehicleId: Id<"vehicles">, cursor: string | null) {
  const { page, isDone, continueCursor } = await ctx.db
    .query("fillUps")
    .withIndex("by_userId_and_vehicleId_and_date", (q) => q.eq("userId", userId).eq("vehicleId", vehicleId))
    .paginate({ numItems: DROP_BATCH, cursor });
  const now = Date.now();
  for (const f of page) if (!f.deletedAt) await ctx.db.patch("fillUps", f._id, { deletedAt: now });
  if (!isDone) await ctx.scheduler.runAfter(0, internal.vehicles.dropMoreFillUps, { userId, vehicleId, cursor: continueCursor });
}

export const dropMoreFillUps = internalMutation({
  args: { userId: v.id("users"), vehicleId: v.id("vehicles"), cursor: v.string() },
  handler: async (ctx, { userId, vehicleId, cursor }) => {
    await dropFillUps(ctx, userId, vehicleId, cursor);
    return null;
  },
});

/**
 * Delete a vehicle for good, with its fill-ups and upkeep entries (archiving keeps them). No other vehicle is made
 * current in its place here: the app shows the first one left, and asks for a vehicle when none is.
 */
export const remove = mutation({
  args: { id: v.id("vehicles"), clientKey: v.optional(v.string()) },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    await own(ctx, userId, id);
    await ctx.db.delete("vehicles", id);
    const settings = await ensureSettings(ctx, userId);
    if (settings.currentVehicleId === id) await ctx.db.patch("settings", settings._id, { currentVehicleId: undefined });
    await dropFillUps(ctx, userId, id, null);
    for (const u of await ctx.db.query("upkeep").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_UPKEEP)) {
      if (u.vehicleId !== id) continue;
      await dropPhotos(ctx, userId, u.photoIds ?? []);
      await ctx.db.delete("upkeep", u._id);
    }
    return null;
  },
});
