import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { env, mutation, query, type MutationCtx } from "./_generated/server";
import { requireUserId, type Ctx } from "./lib/access";
import { CURRENCY_CODES } from "./lib/currencies";
import { MAX_VEHICLES } from "./lib/vehicles";

export const DEFAULTS = { currency: "INR", efficiencyUnit: "km/l", theme: "system", fullTankDefault: false } as const;
/** The stock look, for a rider who has chosen nothing on the Style page (src/lib/theme.ts). */
const LOOK = { accent: "neutral", tint: "plain", pattern: "none", corners: "soft", trueBlack: false };
/** A style choice is a short key the app looks up; one it does not know draws the stock look. */
const styleKey = (s: string | undefined) => s === undefined || /^[a-z]{1,20}$/.test(s);

export async function settingsOf(ctx: Ctx, userId: Id<"users">): Promise<Doc<"settings"> | null> {
  return await ctx.db.query("settings").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
}

/** The user's settings row, made with the defaults the first time something is written. */
export async function ensureSettings(ctx: MutationCtx, userId: Id<"users">): Promise<Doc<"settings">> {
  const row = await settingsOf(ctx, userId);
  if (row) return row;
  const id = await ctx.db.insert("settings", { userId, ...DEFAULTS });
  return (await ctx.db.get(id))!;
}

/**
 * Move the account to another currency. Every row keeps the currency it was saved in. A budget set
 * before budgets carried a currency (convex/schema.ts) is an amount of the one the account has had
 * till now: it is marked as such first, so that it is never read as an amount of the new one.
 */
export async function changeCurrency(ctx: MutationCtx, row: Doc<"settings">, currency: string) {
  if (currency === row.currency) return;
  for (const v of await ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", row.userId)).take(MAX_VEHICLES)) {
    if (v.budgetMinor && !v.budgetCurrency) await ctx.db.patch("vehicles", v._id, { budgetCurrency: row.currency });
  }
  await ctx.db.patch("settings", row._id, { currency });
}

/** The hosts an UnMoney link may point at: only UnMoney's own, so the server never posts a rider's fill-ups anywhere else. */
const unmoneyHosts = () => (env.UNMONEY_HOSTS ?? "brilliant-cheetah-609.convex.site").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);

/**
 * `https://<an UnMoney host>/unfuel/<token>`, or an error saying what is wrong with it. Plain http is
 * taken only for this machine's own address and only when UNMONEY_HOSTS lists it: that is a local
 * UnMoney beside a local Unfuel, for testing the two together. A cloud deployment never lists one.
 */
export function checkUnmoneyUrl(text: string): string {
  let url: URL;
  try { url = new URL(text.trim()); } catch { throw new ConvexError("That is not a link"); }
  const loopback = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if (!(url.protocol === "https:" || loopback) || !unmoneyHosts().includes(url.host.toLowerCase())) throw new ConvexError("That is not an UnMoney link");
  if (!/^\/unfuel\/[A-Za-z0-9_-]{16,128}$/.test(url.pathname) || url.search || url.hash) throw new ConvexError("That UnMoney link is not complete");
  return url.toString();
}

/** Settings as the app sees them: the UnMoney link is a secret, so only its last four characters come back. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const s = await settingsOf(ctx, userId);
    return {
      currency: s?.currency ?? DEFAULTS.currency,
      currencyChosen: s?.currencyChosen ?? false,
      efficiencyUnit: s?.efficiencyUnit ?? DEFAULTS.efficiencyUnit,
      theme: s?.theme ?? DEFAULTS.theme,
      fullTankDefault: s?.fullTankDefault ?? DEFAULTS.fullTankDefault,
      accent: s?.accent ?? LOOK.accent,
      tint: s?.tint ?? LOOK.tint,
      pattern: s?.pattern ?? LOOK.pattern,
      corners: s?.corners ?? LOOK.corners,
      trueBlack: s?.trueBlack ?? LOOK.trueBlack,
      currentVehicleId: s?.currentVehicleId ?? null,
      unmoney: s?.unmoney ? { tail: s.unmoney.url.slice(-4), auto: s.unmoney.auto } : null,
    };
  },
});

export const update = mutation({
  args: {
    currency: v.optional(v.string()),
    efficiencyUnit: v.optional(v.union(v.literal("km/l"), v.literal("l/100km"))),
    theme: v.optional(v.union(v.literal("system"), v.literal("light"), v.literal("dark"))),
    fullTankDefault: v.optional(v.boolean()),
    accent: v.optional(v.string()),
    tint: v.optional(v.string()),
    pattern: v.optional(v.string()),
    corners: v.optional(v.string()),
    trueBlack: v.optional(v.boolean()),
    currentVehicleId: v.optional(v.id("vehicles")),
    clientKey: v.optional(v.string()),
  },
  handler: async (ctx, { clientKey: _clientKey, ...args }) => {
    const userId = await requireUserId(ctx);
    const row = await ensureSettings(ctx, userId);
    if (args.currency !== undefined && !CURRENCY_CODES.has(args.currency)) throw new ConvexError("Unknown currency");
    // a currency picked under More is the rider's own word for it: the app has nothing left to ask (schema.ts)
    if (args.currency !== undefined && !row.currencyChosen) await ctx.db.patch("settings", row._id, { currencyChosen: true });
    if (![args.accent, args.tint, args.pattern, args.corners].every(styleKey)) throw new ConvexError("Unknown style");
    if (args.currentVehicleId) {
      const vehicle = await ctx.db.get(args.currentVehicleId);
      if (!vehicle || vehicle.userId !== userId || vehicle.deletedAt) throw new ConvexError("Vehicle not found");
    }
    if (args.currency !== undefined) await changeCurrency(ctx, row, args.currency);
    await ctx.db.patch("settings", row._id, args);
    return null;
  },
});

/**
 * Whether the account holds an amount: a fill-up, an upkeep entry or a budget, on any vehicle. The app
 * asks the same of what it has loaded (`currencyOpen` in src/lib/firstCurrency.ts): the two must agree.
 */
async function holdsAmount(ctx: Ctx, userId: Id<"users">): Promise<boolean> {
  for await (const f of ctx.db.query("fillUps").withIndex("by_userId", (q) => q.eq("userId", userId))) if (f.amountMinor && !f.deletedAt) return true;
  for await (const u of ctx.db.query("upkeep").withIndex("by_userId", (q) => q.eq("userId", userId))) if (u.amountMinor) return true;
  for await (const x of ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", userId))) if (x.budgetMinor) return true;
  return false;
}

/**
 * The rider's answer to "Which currency do you pay in?" (src/components/CurrencyAsk.tsx). It counts only
 * while the account is still to be asked: nobody has answered, and it holds no amount. An answer that
 * arrives late, from a device that was offline or had not heard, changes nothing, so no amount typed in
 * the meantime is left behind in another currency. Changing the currency after that is `update`, from More.
 */
export const chooseCurrency = mutation({
  args: { currency: v.string() },
  handler: async (ctx, { currency }) => {
    const userId = await requireUserId(ctx);
    if (!CURRENCY_CODES.has(currency)) throw new ConvexError("Unknown currency");
    const row = await ensureSettings(ctx, userId);
    if (row.currencyChosen || (await holdsAmount(ctx, userId))) return null;
    await ctx.db.patch("settings", row._id, { currency, currencyChosen: true });
    return null;
  },
});

/** Save or clear the UnMoney link and whether every fill-up is sent (convex/unmoney.ts). */
export const setUnmoney = mutation({
  args: { url: v.optional(v.string()), auto: v.optional(v.boolean()), clear: v.optional(v.boolean()) },
  handler: async (ctx, { url, auto, clear }) => {
    const userId = await requireUserId(ctx);
    const row = await ensureSettings(ctx, userId);
    if (clear) { await ctx.db.patch("settings", row._id, { unmoney: undefined }); return null; }
    const link = url !== undefined ? checkUnmoneyUrl(url) : row.unmoney?.url;
    if (!link) throw new ConvexError("Paste your UnMoney link first");
    await ctx.db.patch("settings", row._id, { unmoney: { url: link, auto: auto ?? row.unmoney?.auto ?? false } });
    return null;
  },
});
