/**
 * Reading photos with Claude: a fill-up's (readFillUp) and a vehicle's papers (readVehicleDoc, at the end).
 * A fill-up's read is scheduled by fillUps.createFromPhotos, so the read happens
 * on the server whether or not the app is still open. The rules (prompt, answer shape, checks) are
 * in convex/lib/fuelRead.ts; this file only fetches the photos, makes the call and counts it, and
 * fillUps.applyAnswer checks the answer and writes it. Only for accounts the superadmin turned AI on for, at most READ_MONTHLY_CAP
 * reads a month each.
 */
import Anthropic from "@anthropic-ai/sdk";
import { ConvexError, v } from "convex/values";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, env, internalAction } from "./_generated/server";
import { AI_MODEL, ISSUES, PHOTO_MAX_BYTES, PHOTO_MAX_COUNT, READ_MONTHLY_CAP, isPhotoMediaType, isRealDate, parseAnswer, readRequest, type PhotoMediaType } from "./lib/fuelRead";
import { upkeepRequest, validateUpkeep, type UpkeepFields } from "./lib/upkeepRead";
import { DOC_MONTHLY_CAP, DOC_PDF_MAX_BYTES, DOC_PDF_MAX_TOKENS, DOC_PDF_TYPE, docRequest, isPdf, validateDoc, type VehicleFields } from "./lib/vehicleRead";

/** A failed call is tried again after these waits, then the fill-up is left to be typed. */
const RETRY_AFTER_MS = [60_000, 600_000, 3_600_000];

function toB64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const NO_TOKENS = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
const tokensOf = (res?: Anthropic.Message) => (res ? { input: res.usage.input_tokens, output: res.usage.output_tokens, cacheWrite: res.usage.cache_creation_input_tokens ?? 0, cacheRead: res.usage.cache_read_input_tokens ?? 0 } : NO_TOKENS);

export const readFillUp = internalAction({
  args: { fillUpId: v.id("fillUps") },
  handler: async (ctx, { fillUpId }): Promise<null> => {
    const today = new Date().toISOString().slice(0, 10);
    const job = await ctx.runQuery(internal.fillUps.readContext, { fillUpId, today });
    if (!job) return null;
    const fail = (issue: string) => ctx.runMutation(internal.fillUps.applyRead, { fillUpId, fields: {}, kinds: {}, printed: {}, issues: [issue] });
    const key = env.ANTHROPIC_API_KEY;
    if (!job.allowed || !key) { await fail("aiOff"); return null; }
    const model = env.ANTHROPIC_MODEL ?? AI_MODEL;
    const readId: Id<"aiReads"> | null = await ctx.runMutation(internal.usage.claimAi, { userId: job.userId, fillUpId, model, cap: READ_MONTHLY_CAP });
    if (!readId) { await fail("capReached"); return null; }
    const record = (outcome: "saved" | "review" | "unreadable" | "error" | "refused", more: { issues?: string[]; kinds?: Record<string, number>; res?: Anthropic.Message; latencyMs?: number } = {}) =>
      ctx.runMutation(internal.usage.recordAi, {
        readId, model: more.res?.model ?? model, outcome, issues: more.issues ?? [], kinds: more.kinds ?? {}, latencyMs: more.latencyMs ?? 0,
        tokens: tokensOf(more.res),
      });

    const photos: { mediaType: PhotoMediaType; base64: string }[] = [];
    for (const id of job.photoIds) {
      const blob = await ctx.storage.get(id);
      if (blob && isPhotoMediaType(blob.type)) photos.push({ mediaType: blob.type, base64: toB64(new Uint8Array(await blob.arrayBuffer())) });
    }
    if (!photos.length) { await record("unreadable", { issues: ["unreadable"] }); await fail("unreadable"); return null; }

    const started = Date.now();
    let res: Anthropic.Message;
    try {
      res = await new Anthropic({ apiKey: key }).messages.create(readRequest(model, job.context, photos));
    } catch (e) {
      // a request the API will never accept (bad key, bad request) is not tried again; anything else is
      const final = e instanceof Anthropic.APIError && e.status !== undefined && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 409 && e.status !== 429;
      console.error("read-ai failed", e instanceof Error ? e.message : e);
      await record("error", { issues: ["error"], latencyMs: Date.now() - started });
      const wait = RETRY_AFTER_MS[job.attempts];
      if (final || wait === undefined) { await fail("error"); return null; }
      await ctx.runMutation(internal.fillUps.bumpAttempts, { fillUpId });
      await ctx.scheduler.runAfter(wait, internal.ai.readFillUp, { fillUpId });
      return null;
    }
    const latencyMs = Date.now() - started;
    console.log("read-ai", { userId: job.userId, stop: res.stop_reason, input: res.usage.input_tokens, output: res.usage.output_tokens, ms: latencyMs });

    // a refused or cut-off answer is billed too, so it is recorded before it is checked
    if (res.stop_reason === "refusal") { await record("refused", { issues: ["refused"], res, latencyMs }); await fail("refused"); return null; }
    // a cut-off answer is not JSON: it is checked as no answer at all
    const text = res.stop_reason === "max_tokens" ? undefined : res.content.find((b) => b.type === "text");
    const read: { status: "done" | "review"; issues: string[]; kinds: Record<string, number> } | null = await ctx.runMutation(internal.fillUps.applyAnswer, { fillUpId, model: res.model, today, answer: text?.text ?? "" });
    await record(read?.issues.includes("unreadable") ? "unreadable" : read?.status === "done" ? "saved" : "review", { issues: read?.issues, kinds: read?.kinds, res, latencyMs });
    return null;
  },
});

/**
 * Reading a vehicle's papers for the add-a-vehicle form (src/pages/VehicleFlow.tsx). The photo or PDF
 * comes with the call and is never stored, and the answer only fills in the form: nothing is saved
 * here. For every account, AI reading on or not: one with it on counts these against its fill-ups' monthly
 * cap, one without gets DOC_MONTHLY_CAP a month.
 */
export const readVehicleDoc = action({
  args: { photo: v.bytes(), mediaType: v.string() },
  handler: async (ctx, { photo, mediaType }): Promise<VehicleFields> => {
    const me: { id: Id<"users">; ai: boolean; docs: boolean } | null = await ctx.runQuery(api.users.me, {});
    if (!me) throw new ConvexError("You need to be signed in");
    const key = env.ANTHROPIC_API_KEY;
    if (!me.docs || !key) throw new ConvexError(ISSUES.aiOff);
    // the app shrinks every photo first (src/lib/image.ts) and sends a PDF as it is; anything else did not come from it
    const bytes = new Uint8Array(photo);
    const type = mediaType === DOC_PDF_TYPE ? DOC_PDF_TYPE : isPhotoMediaType(mediaType) ? mediaType : null;
    if (!type || !bytes.length || bytes.length > (type === DOC_PDF_TYPE ? DOC_PDF_MAX_BYTES : PHOTO_MAX_BYTES) || (type === DOC_PDF_TYPE && !isPdf(bytes))) throw new ConvexError("That file cannot be read: it must be an image of at most 2 MB or a PDF of at most 4 MB");
    const model = env.ANTHROPIC_MODEL ?? AI_MODEL;
    const readId: Id<"aiReads"> | null = await ctx.runMutation(internal.usage.claimAi, { userId: me.id, model, cap: me.ai ? READ_MONTHLY_CAP : DOC_MONTHLY_CAP });
    if (!readId) throw new ConvexError(ISSUES.capReached);
    const record = (outcome: "saved" | "unreadable" | "error" | "refused", latencyMs: number, res?: Anthropic.Message) =>
      ctx.runMutation(internal.usage.recordAi, { readId, model: res?.model ?? model, outcome, issues: outcome === "saved" ? [] : [outcome], kinds: {}, latencyMs, tokens: tokensOf(res) });

    const started = Date.now();
    const client = new Anthropic({ apiKey: key });
    const request = docRequest(model, { mediaType: type, base64: toB64(bytes) });
    let res: Anthropic.Message | undefined;
    try {
      // a PDF is counted first (the count is free) and one too long is not sent: its size says nothing of its pages
      const long = type === DOC_PDF_TYPE && (await client.messages.countTokens({ model, system: request.system, messages: request.messages })).input_tokens > DOC_PDF_MAX_TOKENS;
      if (!long) res = await client.messages.create(request);
    } catch (e) {
      console.error("read-doc failed", e instanceof Error ? e.message : e);
      await record("error", Date.now() - started);
      // a PDF the API will not take is one it cannot open: locked with a password, or damaged
      throw new ConvexError(type === DOC_PDF_TYPE && e instanceof Anthropic.BadRequestError ? "That PDF could not be opened. One with a password cannot be read: try a photo of it instead." : ISSUES.error);
    }
    if (!res) { await record("unreadable", Date.now() - started); throw new ConvexError("That PDF is too long to read. Try a photo of the page with the vehicle's details instead."); }
    const latencyMs = Date.now() - started;
    console.log("read-doc", { userId: me.id, stop: res.stop_reason, input: res.usage.input_tokens, output: res.usage.output_tokens, ms: latencyMs });
    if (res.stop_reason === "refusal") { await record("refused", latencyMs, res); throw new ConvexError(ISSUES.refused); }
    // a cut-off answer is not JSON: it is checked as no answer at all
    const text = res.stop_reason === "max_tokens" ? undefined : res.content.find((b) => b.type === "text");
    const fields = validateDoc(parseAnswer(text?.text ?? ""), new Date().getUTCFullYear() + 1);
    const found = Object.keys(fields).length > 0;
    await record(found ? "saved" : "unreadable", latencyMs, res);
    if (!found) throw new ConvexError("Nothing about a vehicle could be read from that photo");
    return fields;
  },
});

/**
 * Reading an upkeep entry off photos of its bill and service summary, for its dialog (src/pages/Upkeep.tsx).
 * As readVehicleDoc: the photos come with the call and are never stored, nothing is saved here, and it
 * counts against the same monthly cap. `currency`: the entry's, which the amount is read in.
 */
export const readUpkeep = action({
  args: { photos: v.array(v.object({ photo: v.bytes(), mediaType: v.string() })), currency: v.string(), today: v.string() },
  handler: async (ctx, { photos, currency, today }): Promise<UpkeepFields> => {
    const me: { id: Id<"users">; ai: boolean; docs: boolean } | null = await ctx.runQuery(api.users.me, {});
    if (!me) throw new ConvexError("You need to be signed in");
    const key = env.ANTHROPIC_API_KEY;
    if (!me.docs || !key) throw new ConvexError(ISSUES.aiOff);
    if (!photos.length || photos.length > PHOTO_MAX_COUNT) throw new ConvexError(`Pick one to ${PHOTO_MAX_COUNT} photos`);
    // the app shrinks every photo first (src/lib/image.ts): anything else did not come from it
    const images = photos.map(({ photo, mediaType }) => {
      const bytes = new Uint8Array(photo);
      if (!isPhotoMediaType(mediaType) || !bytes.length || bytes.length > PHOTO_MAX_BYTES) throw new ConvexError("That photo cannot be read: it must be an image of at most 2 MB");
      return { mediaType, base64: toB64(bytes) };
    });
    // the rider's day, as the dialog has it; one that is not a day is the server's
    const day = isRealDate(today) ? today : new Date().toISOString().slice(0, 10);
    const model = env.ANTHROPIC_MODEL ?? AI_MODEL;
    const readId: Id<"aiReads"> | null = await ctx.runMutation(internal.usage.claimAi, { userId: me.id, model, cap: me.ai ? READ_MONTHLY_CAP : DOC_MONTHLY_CAP });
    if (!readId) throw new ConvexError(ISSUES.capReached);
    const record = (outcome: "saved" | "unreadable" | "error" | "refused", latencyMs: number, res?: Anthropic.Message) =>
      ctx.runMutation(internal.usage.recordAi, { readId, model: res?.model ?? model, outcome, issues: outcome === "saved" ? [] : [outcome], kinds: {}, latencyMs, tokens: tokensOf(res) });

    const started = Date.now();
    let res: Anthropic.Message;
    try {
      res = await new Anthropic({ apiKey: key }).messages.create(upkeepRequest(model, { today: day, currency }, images));
    } catch (e) {
      console.error("read-upkeep failed", e instanceof Error ? e.message : e);
      await record("error", Date.now() - started);
      throw new ConvexError(ISSUES.error);
    }
    const latencyMs = Date.now() - started;
    console.log("read-upkeep", { userId: me.id, stop: res.stop_reason, input: res.usage.input_tokens, output: res.usage.output_tokens, ms: latencyMs });
    if (res.stop_reason === "refusal") { await record("refused", latencyMs, res); throw new ConvexError(ISSUES.refused); }
    const text = res.stop_reason === "max_tokens" ? undefined : res.content.find((b) => b.type === "text");
    const fields = validateUpkeep(parseAnswer(text?.text ?? ""), { today: day, currency });
    const found = Object.keys(fields).length > 0;
    await record(found ? "saved" : "unreadable", latencyMs, res);
    if (!found) throw new ConvexError("Nothing about upkeep could be read from those photos");
    return fields;
  },
});
