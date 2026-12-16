/**
 * One-off data migrations. Run on a deployment with e.g. `bunx convex run migrations:unMoneyNames`
 * (`--prod` for production). Each is safe to run more than once.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";

const BATCH = 200;

/**
 * settings.unmoney, fillUps.unmoneySentAt and fillUps.unmoneyError were renamed unMoney,
 * unMoneySentAt and unMoneyError. Moves each value to its new name and clears the old one: settings
 * first, then fill-ups, a batch at a time, rescheduling itself until both are done. Until it has run,
 * a link saved under the old name reads as not connected and a sent fill-up as not sent. Nothing is
 * lost or sent twice (UnMoney takes each fill-up once). A value already under the new name, from a
 * link pasted again in between, wins.
 */
export const unMoneyNames = internalMutation({
  args: { fills: v.optional(v.boolean()), cursor: v.optional(v.union(v.string(), v.null())), moved: v.optional(v.number()) },
  handler: async (ctx, { fills = false, cursor = null, moved = 0 }): Promise<number> => {
    const at = { cursor, numItems: BATCH };
    let next: { isDone: boolean; continueCursor: string };
    if (!fills) {
      const page = (next = await ctx.db.query("settings").paginate(at)).page;
      for (const s of page) {
        if (s.unmoney === undefined) continue;
        await ctx.db.patch("settings", s._id, { unMoney: s.unMoney ?? s.unmoney, unmoney: undefined });
        moved++;
      }
    } else {
      const page = (next = await ctx.db.query("fillUps").paginate(at)).page;
      for (const f of page) {
        if (f.unmoneySentAt === undefined && f.unmoneyError === undefined) continue;
        const sentAt = f.unMoneySentAt ?? f.unmoneySentAt;
        await ctx.db.patch("fillUps", f._id, { unMoneySentAt: sentAt, unMoneyError: sentAt ? undefined : f.unMoneyError ?? f.unmoneyError, unmoneySentAt: undefined, unmoneyError: undefined });
        moved++;
      }
    }
    if (!next.isDone) await ctx.scheduler.runAfter(0, internal.migrations.unMoneyNames, { fills, cursor: next.continueCursor, moved });
    else if (!fills) await ctx.scheduler.runAfter(0, internal.migrations.unMoneyNames, { fills: true, moved });
    else console.log(`migrations:unMoneyNames done, ${moved} documents updated`);
    return moved;
  },
});

/**
 * Fill-ups and upkeep entries sent to UnMoney before UnMoney said where each expense is: each is sent
 * again with `relink`, which UnMoney answers with the address and nothing added (it takes a `ref` once).
 * Run after UnMoney's side is deployed; before it, the answers carry no address and nothing changes.
 * Spread out a second apart, so a rider with many does not hit UnMoney all at once.
 */
export const unMoneyUrls = internalMutation({
  args: { fills: v.optional(v.boolean()), cursor: v.optional(v.union(v.string(), v.null())), queued: v.optional(v.number()) },
  handler: async (ctx, { fills, cursor, queued = 0 }) => {
    const next = await ctx.db.query(fills ? "fillUps" : "upkeep").paginate({ cursor: cursor ?? null, numItems: BATCH });
    for (const r of next.page) {
      if (!r.unMoneySentAt || r.unMoneyUrl) continue;
      await ctx.scheduler.runAfter(queued++ * 1000, internal.unMoney.send, { ...(fills ? { fillUpId: r._id as Id<"fillUps"> } : { upkeepId: r._id as Id<"upkeep"> }), relink: true, attempt: 0 });
    }
    if (!next.isDone) await ctx.scheduler.runAfter(0, internal.migrations.unMoneyUrls, { fills, cursor: next.continueCursor, queued });
    else if (!fills) await ctx.scheduler.runAfter(0, internal.migrations.unMoneyUrls, { fills: true, queued });
    else console.log(`migrations:unMoneyUrls done, ${queued} sent again`);
    return null;
  },
});
