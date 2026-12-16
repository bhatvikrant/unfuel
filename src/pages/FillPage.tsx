/** One fill-up: its photos, every field to edit, what its stretch came to, and what can be done with it. */
import { CloudOff, ExternalLink, Loader2, Send, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { currencySymbol } from "@/lib/format";
import { ISSUES } from "@convex/lib/fuelRead";
import { useConfirm } from "@/components/ConfirmDialog";
import { FillFields, formOf, readForm, useFillForm, withRead } from "@/components/fill/FillForm";
import { PhotoStrip, useLocalPhotos } from "@/components/fill/Photos";
import { Card, Empty, Page, PageHeader, useGoBack, useStillHere } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { isTempId, useMutation, useOfflineStatus, useQuery } from "@/lib/convex";
import { filledOf, marksOf, odometersAround, readOnDevice, vehicleByPlate } from "@/lib/deviceRead";
import { focusAgain } from "@/lib/focus";
import { day, errorText, km, mileage, perKm, quantity, todayISO } from "@/lib/format";
import { useFuel, type Fill, type Fuel } from "@/lib/fuel";

export default function FillPage() {
  const { id = "" } = useParams();
  const fuel = useFuel();
  const fill = fuel.allFills.find((f) => f._id === id);
  if (fuel.loading) return <PageHeader title="Fill-up" back="/history" />;
  if (!fill) return <><PageHeader title="Fill-up" back="/history" /><Empty title="This fill-up is not here">It may have been deleted, or belongs to another account.</Empty></>;
  // a fresh form when the fill-up changes under it (an AI read arriving, a sync giving it its real id, its amount given another
  // currency from another device: the box would keep "1000.00" under a label that now says ¥)
  return <Detail key={`${fill._id}:${fill.status}:${fill.currency}`} fill={fill} fuel={fuel} />;
}

function Detail({ fill, fuel }: { fill: Fill; fuel: Fuel }) {
  const nav = useNavigate();
  const goBack = useGoBack();
  const stillHere = useStillHere();
  const confirm = useConfirm();
  const { connected } = useOfflineStatus();
  const local = isTempId(fill._id);
  const server = useQuery(api.fillUps.get, local ? "skip" : { id: fill._id });
  const localUrls = useLocalPhotos(fill.localPhotos);
  const urls = local ? localUrls : (server?.photoUrls ?? []).filter((u): u is string => !!u);
  const update = useMutation(api.fillUps.update);
  const remove = useMutation(api.fillUps.remove);
  const restore = useMutation(api.fillUps.restore);
  const retry = useMutation(api.fillUps.retryRead);
  const send = useMutation(api.fillUps.sendToUnMoney);
  const form = useFillForm(formOf(fill), fill.currency);
  // the station is found a moment after the read: a Station field the rider has not touched follows it
  const found = useRef(fill.stationId ?? null);
  const { setForm } = form;
  useEffect(() => {
    const was = found.current, now = fill.stationId ?? null;
    found.current = now;
    if (now !== was) setForm((s) => (s.stationId === was ? { ...s, stationId: now } : s));
  }, [fill.stationId, setForm]);
  const [filled, setFilled] = useState<string[]>([]);
  const [busy, setBusy] = useState<"save" | "read" | "ai" | null>(null);
  // the delete waits for this device to keep it (the outbox's write can hang for 2.5 s, src/offline/db.ts) and the button is still here: it asks nothing more. A ref, so nothing is drawn from it
  const deleting = useRef(false);

  const vehicle = fuel.vehicles.find((v) => v._id === fill.vehicleId);
  const fuelType = vehicle?.fuelType ?? "petrol";
  const stretch = fuel.stretchOf.get(fill._id);
  const issues = fill.read?.issues ?? [];
  const waiting = fill.status === "reading";

  async function save() {
    const parsed = readForm(form.form, fill.currency);
    if ("error" in parsed) { toast.error(parsed.error); return; }
    const by = document.activeElement;
    setBusy("save");
    try {
      const v = parsed.values;
      await update({
        id: fill._id, vehicleId: v.vehicleId as Id<"vehicles">, date: v.date, time: v.time ?? null, odometerM: v.odometerM ?? null,
        amountMinor: v.amountMinor, currency: v.currency, quantityMilli: v.quantityMilli, fullTank: v.fullTank, missedBefore: v.missedBefore, note: v.note ?? null,
        // only sent when the rider changed it: an untouched station stays the server's to detect
        ...(v.stationId !== (fill.stationId ?? null) ? { stationId: v.stationId as Id<"stations"> | null } : {}),
      });
      toast.success(connected ? "Saved" : "Saved on this device. It syncs when you are back online.");
      if (stillHere()) goBack("/history");
    } catch (e) {
      toast.error(errorText(e));
      focusAgain(by);
    } finally {
      setBusy(null);
    }
  }

  async function del() {
    if (deleting.current || !(await confirm({ title: "Delete this fill-up?", description: "Its photos go with it. You can undo this for a moment." }))) return;
    deleting.current = true;
    try {
      await remove({ id: fill._id });
      if (stillHere()) nav("/history", { replace: true });
      toast("Fill-up deleted", { duration: 6000, action: { label: "Undo", onClick: () => void restore({ id: fill._id, prev: fill } as never).catch((e) => toast.error(errorText(e))) } });
    } catch (e) {
      deleting.current = false; // only when it fails: once the outbox has it, the fill-up is off this page
      toast.error(errorText(e));
    }
  }

  /** Read the stored photos on this device: when AI will not (off, the cap, a failed read). */
  async function readHere() {
    setBusy("read");
    try {
      const blobs = await Promise.all(urls.map(async (u) => {
        const res = await fetch(u);
        if (!res.ok) throw new Error(`photo ${res.status}`); // an error page is not a photo to read
        return res.blob();
      }));
      const r = await readOnDevice(blobs, {
        today: todayISO(), currency: fill.currency,
        around: (bill) => odometersAround(fuel.allFills, vehicleByPlate(fuel.vehicles, bill.vehicleNo)?._id ?? form.form.vehicleId, bill.date ?? form.form.date, fill._id),
      });
      form.setForm((s) => withRead(s, r, fill.currency, fuel.vehicles));
      setFilled(marksOf(r, fuel.vehicles));
      toast.message(filledOf(r).length ? "Filled in what could be read. Check it, then save." : "Nothing could be read from the photos.");
    } catch {
      toast.error("The photos could not be read on this device");
    } finally {
      setBusy(null);
    }
  }

  const act = (run: () => Promise<unknown>, ok: string) => () => void run().then(() => toast.success(ok)).catch((e) => toast.error(errorText(e)));

  return (
    <>
      <PageHeader title={day(fill.date)} back="/history" right={<Button variant="ghost" size="icon" aria-label="Delete fill-up" onClick={() => void del()}><Trash2 className="size-4" /></Button>} />
      <Page className="space-y-4">
        {waiting ? (
          <Card className="flex items-center gap-3 text-sm">
            {local ? <CloudOff className="size-5 shrink-0 text-muted-foreground" /> : <Loader2 className="size-5 shrink-0 animate-spin text-muted-foreground" />}
            <div className="min-w-0">
              <div className="font-medium">{local ? "Waiting for a connection" : "Reading your photos…"}</div>
              <p className="text-muted-foreground">{local ? "The photos are kept on this device and are read once you are back online." : "This takes a few seconds. You can leave this screen, or type the numbers yourself."}</p>
            </div>
          </Card>
        ) : null}
        {fill.status === "review" ? (
          <Card className="space-y-2 border border-warn/40 text-sm">
            <div className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4 shrink-0 text-warn" />Needs a look</div>
            <ul className="list-disc pl-5 text-muted-foreground">{(issues.length ? issues : ["amount"]).map((i) => <li key={i}>{ISSUES[i] ?? i}</li>)}</ul>
            <p className="text-muted-foreground">{fill.amountMinor && fill.quantityMilli ? "It is not in your figures until you have looked it over. Check it and save." : "It is not in your figures until it has an amount and a quantity. Fill in what is missing and save."}</p>
            {/* side by side or wrapped, the two are 8px apart: on touch each gives up the sides that can face the other and takes as much on its free one, so both stay 44px tall */}
            <div className="flex flex-wrap gap-2 pt-1">
              {urls.length ? <Button size="sm" variant="outline" className="pointer-coarse:not-last:after:-top-[13px] pointer-coarse:not-last:after:-right-[5px] pointer-coarse:not-last:after:-bottom-[5px]" disabled={busy !== null} onClick={() => void readHere()}>
                {/* both labels in one cell: the button keeps the width of the longer, and the one beside it stays put */}
                <span className="grid justify-items-center *:col-start-1 *:row-start-1"><span className={busy === "read" ? "invisible" : undefined}>Try reading on this device</span><span className={busy === "read" ? undefined : "invisible"}>Reading…</span></span>
              </Button> : null}
              {fuel.me?.ai && fill.photoIds.length && connected && !issues.includes("capReached") ? <Button size="sm" variant="outline" className="pointer-coarse:not-first:after:-top-[4px] pointer-coarse:not-first:after:-bottom-[14px] pointer-coarse:not-first:after:-left-[4px]" disabled={busy !== null} onClick={() => { setBusy("ai"); void retry({ id: fill._id as Id<"fillUps"> }).then(() => toast.success("Reading again…")).catch((e) => toast.error(errorText(e))).finally(() => setBusy(null)); }}><Sparkles />Read with AI again</Button> : null}
            </div>
          </Card>
        ) : null}

        {stretch ? (
          <Card className="text-sm">
            <div className="text-xs text-muted-foreground">{stretch.exact ? "This tank, full to full" : "This stretch, an estimate"}</div>
            {/* the cost is in the currency its fuel was paid in, which is the fill-up before's for an estimate; fuel paid for in two currencies has no cost to give */}
            <div className="mt-1 text-lg font-semibold tabular">{stretch.exact ? "" : "≈ "}{mileage(stretch, fuel.unit, fuelType)}{stretch.currency ? ` · ${perKm(stretch, stretch.currency)}` : ""}</div>
            <div className="text-muted-foreground tabular">{km(stretch.distanceM)} on {quantity(stretch.fuelMilli, fuelType)}</div>
          </Card>
        ) : null}

        <Card>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (busy === null) void save(); }}>
          {/* each photo's box is held while the addresses load, so the form does not drop under a finger */}
          <PhotoStrip urls={urls} downloadName={`fill-up-${fill.date}`} count={local ? fill.localPhotos?.length : server === undefined ? fill.photoIds.length : urls.length} />
          <FillFields api={form} currencySymbol={currencySymbol(fill.currency)} fuel={fuelType} vehicles={fuel.vehicles} filled={filled}
            at={fill.lat !== undefined && fill.lng !== undefined ? { lat: fill.lat, lng: fill.lng } : null} />
          <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy !== null}>{busy === "save" ? "Saving…" : fill.status === "done" ? "Save changes" : "Save fill-up"}</Button>
          </form>
        </Card>

        {fill.status === "done" && fuel.settings?.unMoney ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium">{fill.unMoneySentAt ? "Sent to UnMoney" : fill.unMoneyError ? "Not sent to UnMoney yet" : "UnMoney"}</div>
              <p className="text-muted-foreground">{fill.unMoneySentAt ? "Editing it here does not change it there." : fill.unMoneyError ?? (fuel.settings.unMoney.auto ? "It is sent on its own in a moment." : "Log this fill-up there as an expense.")}</p>
            </div>
            {fill.unMoneySentAt && fill.unMoneyUrl ? <Button variant="outline" asChild><a href={fill.unMoneyUrl} target="_blank" rel="noreferrer"><ExternalLink />Open in UnMoney</a></Button> : null}
            {!fill.unMoneySentAt && !local ? <Button variant="outline" onClick={act(() => send({ id: fill._id as Id<"fillUps"> }), "Sending to UnMoney…")}><Send />{fill.unMoneyError ? "Try again" : "Send to UnMoney"}</Button> : null}
          </Card>
        ) : null}
      </Page>
    </>
  );
}
