/**
 * A change of currency that takes the account's earlier amounts with it. An account can hold amounts under a currency that was
 * never the rider's: one from before the app asked was handed rupees, and what a new one is offered is a guess from its device
 * (src/lib/firstCurrency.ts). The app asks at the change whether to keep them (settings.update, as for a rider who moved
 * country) or to change them, which is this (src/pages/More.tsx). Not queued offline (src/offline/specs.ts): it needs a connection.
 */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { requireUserId } from "./lib/access";
import { CURRENCY_CODES } from "./lib/currencies";
import { restatePlan } from "./lib/restate";
import { MAX_VEHICLES } from "./lib/vehicles";
import { changeCurrency, ensureSettings } from "./settings";
import { MAX_UPKEEP } from "./upkeep";

/**
 * Fill-ups changed in one transaction. An account may keep any number of them, and a transaction may not touch more than a few
 * thousand rows, so a long log is changed a batch at a time, as a deleted vehicle's fill-ups are dropped (vehicles.ts).
 */
const BATCH = 500;

/**
 * One batch of the account's fill-ups, from `cursor` on: those in `from` get the same figure in `to` (lib/restate.ts says which,
 * and which stay as they are). The rest follow in a mutation of their own.
 *
 * shortcut: nothing marks an account whose batches are still running, so a second change of currency in the second or two a log
 * of thousands takes can leave it with amounts in both. No figure is lost, and the question puts it right. Mark the account, and
 * refuse a change meanwhile, if that ever shows.
 */
async function restateFills(ctx: MutationCtx, userId: Id<"users">, from: string, to: string, cursor: string | null) {
  const { page, isDone, continueCursor } = await ctx.db.query("fillUps").withIndex("by_userId", (q) => q.eq("userId", userId)).paginate({ numItems: BATCH, cursor });
  for (const { row, minor } of restatePlan(from, to, page, [], []).fills.change) await ctx.db.patch("fillUps", row._id, { currency: to, amountMinor: minor });
  if (!isDone) await ctx.scheduler.runAfter(0, internal.currency.restateMore, { userId, from, to, cursor: continueCursor });
}

export const restateMore = internalMutation({
  args: { userId: v.id("users"), from: v.string(), to: v.string(), cursor: v.string() },
  handler: async (ctx, { userId, from, to, cursor }) => {
    await restateFills(ctx, userId, from, to, cursor);
    return null;
  },
});

/**
 * Move the account to `to`, and give what it holds in `from` the same figures in `to`: the fill-ups of every vehicle, whatever
 * their state, the upkeep entries, and each vehicle's budget. A fill-up already sent to UnMoney changes here only: UnMoney takes
 * a fill-up once (convex/unmoney.ts). The account, its budgets, its upkeep entries and its first BATCH fill-ups change together;
 * a longer log's other fill-ups follow within moments.
 */
export const restate = mutation({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    const userId = await requireUserId(ctx);
    if (!CURRENCY_CODES.has(to)) throw new ConvexError("Unknown currency");
    if (from === to) return null;
    const settings = await ensureSettings(ctx, userId);
    // The rider was asked about the amounts in `from`, on an account that was in it. One that has moved elsewhere since (on another
    // device) is asked again. One already in `to` still has its `from` amounts changed: a second tap finds none, and the other device kept them.
    if (settings.currency !== from && settings.currency !== to) throw new ConvexError("Your currency has changed since. Look again.");
    const upkeep = await ctx.db.query("upkeep").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_UPKEEP);
    const vehicles = await ctx.db.query("vehicles").withIndex("by_userId", (q) => q.eq("userId", userId)).take(MAX_VEHICLES);
    // a budget with no currency is one of the account's as it is now (convex/schema.ts)
    const budgets = vehicles.filter((x) => x.budgetMinor).map((x) => ({ _id: x._id, amountMinor: x.budgetMinor, currency: x.budgetCurrency ?? settings.currency }));
    const plan = restatePlan(from, to, [], upkeep, budgets);
    for (const { row, minor } of plan.upkeep.change) await ctx.db.patch("upkeep", row._id, { currency: to, amountMinor: minor });
    for (const { row, minor } of plan.budgets.change) await ctx.db.patch("vehicles", row._id, { budgetMinor: minor, budgetCurrency: to });
    await restateFills(ctx, userId, from, to, null);
    // last: it marks a budget that still has no currency (one that stays) as one of the old
    await changeCurrency(ctx, settings, to);
    // a currency picked under More is the rider's own word for it, as in settings.update: the app has nothing left to ask (schema.ts)
    if (!settings.currencyChosen) await ctx.db.patch("settings", settings._id, { currencyChosen: true });
    return null;
  },
});
