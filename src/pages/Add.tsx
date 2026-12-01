/**
 * Adding a fill-up. Photos first: the bill (or the pump's display) and the odometer, in any order.
 * An account whose photos are read by AI saves them as they are and the server reads them. Any
 * other account gets them read on the device, and checks the form that comes back. Typing is
 * always there. The same screen fixes a fill-up the server refused (`?fix=<op id>`).
 */
import { Loader2, MapPin, PencilLine, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { ISSUES, PHOTO_MAX_COUNT, isRealDate, sameBill } from "@convex/lib/fuelRead";
import { currencySymbol } from "@/lib/format";
import { minorToDecimalString } from "@convex/lib/money";
import { FillFields, blankForm, readForm, useFillForm, withRead, type FormState } from "@/components/fill/FillForm";
import { PhotoButtons, PhotoStrip } from "@/components/fill/Photos";
import { Card, Page, PageHeader, useStillHere } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMutation, useOffline, useOfflineStatus } from "@/lib/convex";
import { play } from "@/lib/sound";
import { bump } from "@/lib/counters";
import { filledOf, marksOf, odometersAround, readOnDevice, vehicleByPlate, type DeviceRead } from "@/lib/deviceRead";
import { focusAgain } from "@/lib/focus";
import { errorText, pricePerUnit, timeHHmm, todayISO } from "@/lib/format";
import { useFuel, type Fuel } from "@/lib/fuel";
import { currentPosition } from "@/lib/location";
import { keepStorage, pickPhoto, type Picked } from "@/lib/photos";
import type { FailedOp } from "@/offline/types";

/** A photo taken within this long counts as taken here and now: the phone's position is where the fill-up was. */
const RECENT_MS = 10 * 60_000;
/** `locatedOn` is when the location was fixed ("YYYY-MM-DDTHH:mm", or the day alone): the server does not look for the station around one fixed at another time than the bill's. */
type Place = { lat: number; lng: number; accuracyM?: number; locationSource: "device" | "photo"; locatedOn?: string };

export default function AddPage() {
  const fuel = useFuel();
  const { store } = useOffline();
  const [params] = useSearchParams();
  const fix = params.get("fix");
  const failed = useMemo(() => (fix ? store.failed.find((f) => f.op.id === fix) ?? null : null), [fix, store]);
  if (fuel.loading || !fuel.vehicle) return <><PageHeader title="Add fill-up" back /><Page><Skeleton className="h-40 w-full" /></Page></>;
  return <Add key={fix ?? "new"} fuel={fuel} failed={failed} />;
}

function Add({ fuel, failed }: { fuel: Fuel; failed: FailedOp | null }) {
  const nav = useNavigate();
  const stillHere = useStillHere();
  const { store } = useOffline();
  const { connected } = useOfflineStatus();
  const ai = !!fuel.me?.ai;
  const createFromPhotos = useMutation(api.fillUps.createFromPhotos);
  const createManual = useMutation(api.fillUps.createManual);

  const old = (failed?.op.args ?? {}) as Record<string, never>;
  // a fill-up being fixed is read and saved in the currency it was typed in, which its op kept (src/offline/specs.ts), whatever the rider's is by now
  const currency = (failed?.op.extra?.currency as string | undefined) ?? fuel.currency;
  const initial: FormState = useMemo(() => {
    const blank = blankForm(old.vehicleId ?? fuel.vehicle!._id, old.date ?? todayISO(), old.time ?? timeHHmm(), old.fullTank ?? fuel.settings?.fullTankDefault ?? false);
    if (!failed) return blank;
    return {
      ...blank, missedBefore: !!old.missedBefore, note: old.note ?? "", stationId: old.stationId ?? null,
      odometer: old.odometerM === undefined ? "" : String(old.odometerM / 1000),
      amount: old.amountMinor ? minorToDecimalString(old.amountMinor, currency) : "",
      quantity: old.quantityMilli ? String(old.quantityMilli / 1000) : "",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const form = useFillForm(initial, currency);
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [place, setPlace] = useState<Place | null>(old.lat !== undefined ? { lat: old.lat, lng: old.lng, accuracyM: old.accuracyM, locationSource: "device", locatedOn: old.locatedOn } : null);
  const [step, setStep] = useState<"pick" | "reading" | "form">(failed ? "form" : "pick");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [read, setRead] = useState<DeviceRead | null>(null);
  const located = useRef(false);

  // a fill-up being fixed brings the photos that waited with it
  useEffect(() => {
    const keys = (failed?.op.extra?.blobKeys as string[] | undefined) ?? [];
    let alive = true;
    void Promise.all(keys.map(async (key) => ({ key, blob: await store.getBlob(key) }))).then((list) => {
      if (alive) setPhotos(list.flatMap(({ key, blob }) => (blob ? [{ key, original: blob, blob, url: URL.createObjectURL(blob), meta: {}, takenAt: 0 }] : [])));
    });
    return () => { alive = false; };
  }, [failed, store]);
  // addresses made for thumbnails are released when the screen closes
  const all = useRef<Picked[]>([]);
  useEffect(() => { all.current = photos; }, [photos]);
  useEffect(() => () => all.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  async function onFiles(files: File[]) {
    setAdding(true);
    keepStorage();
    const room = PHOTO_MAX_COUNT - photos.length;
    if (files.length > room) toast.message(`A fill-up takes at most ${PHOTO_MAX_COUNT} photos`);
    const picked: Picked[] = [];
    for (const file of files.slice(0, room)) {
      try {
        picked.push(await pickPhoto(file));
      } catch (e) {
        toast.error(errorText(e));
      }
    }
    setPhotos((p) => [...p, ...picked]);
    setAdding(false);
    if (!picked.length) return;
    play("pop");
    // when: the photo's own date when it has one, so a bill photographed yesterday is yesterday's
    const dated = picked.find((p) => p.meta.date && isRealDate(p.meta.date) && p.meta.date <= todayISO());
    if (dated?.meta.date) { form.set("date", dated.meta.date); if (dated.meta.time) form.set("time", dated.meta.time); }
    // where: the phone's position for a photo taken just now, else what the photo itself recorded
    if (located.current || place) return;
    located.current = true;
    const recent = picked.some((p) => Date.now() - p.takenAt < RECENT_MS);
    const fixNow = recent ? await currentPosition() : null;
    const tagged = picked.find((p) => p.meta.lat !== undefined);
    if (fixNow) setPlace({ ...fixNow, locationSource: "device", locatedOn: `${todayISO()}T${timeHHmm()}` });
    else if (tagged) setPlace({ lat: tagged.meta.lat!, lng: tagged.meta.lng!, locationSource: "photo", locatedOn: tagged.meta.date && `${tagged.meta.date}${tagged.meta.time ? `T${tagged.meta.time}` : ""}` });
  }

  /** The photos go into the device's own store first: from here on they survive a reload or a lost connection. */
  async function keepPhotos(): Promise<string[] | null> {
    for (const p of photos) {
      if (!(await store.putBlob(p.key, p.blob))) {
        toast.error("This device has no room to keep the photos. Free some space, or remove the photos and type the fill-up.");
        return null;
      }
    }
    return photos.map((p) => p.key);
  }
  const placeArgs = place ? { lat: place.lat, lng: place.lng, accuracyM: place.accuracyM, locationSource: place.locationSource, locatedOn: place.locatedOn } : {};
  const finish = async (message: string) => {
    if (failed) await store.unpark(failed.op.id, false);
    play("ding"); // the pump's bell: the fill-up is in
    toast.success(message);
    if (stillHere()) nav("/", { replace: true });
  };

  async function saveForAi() {
    const by = document.activeElement;
    setSaving(true);
    try {
      const photoKeys = await keepPhotos();
      if (!photoKeys) return focusAgain(by);
      await createFromPhotos({ date: form.form.date, time: form.form.time || undefined, fullTank: form.form.fullTank, vehicleId: form.form.vehicleId, photoIds: [], photoKeys, ...placeArgs } as never);
      await finish(connected ? "Saved. Reading your photos…" : "Kept on this device. It is read as soon as you are back online.");
    } catch (e) {
      toast.error(errorText(e));
      focusAgain(by);
    } finally {
      setSaving(false);
    }
  }

  async function readHere() {
    setStep("reading");
    const r = await readOnDevice(photos.map((p) => p.original), {
      today: todayISO(), currency,
      around: (bill) => odometersAround(fuel.allFills, vehicleByPlate(fuel.vehicles, bill.vehicleNo)?._id ?? form.form.vehicleId, bill.date ?? form.form.date),
    });
    setRead(r);
    form.setForm((s) => withRead(s, r, currency, fuel.vehicles));
    setStep("form");
  }

  async function saveTyped() {
    const parsed = readForm(form.form, currency);
    if ("error" in parsed) { toast.error(parsed.error); return; }
    const by = document.activeElement;
    setSaving(true);
    try {
      const photoKeys = await keepPhotos();
      if (!photoKeys) return focusAgain(by);
      const v = parsed.values;
      const printed: Record<string, string> = {};
      if (read) for (const [k, x] of Object.entries(read)) if (x !== undefined) printed[k] = String(x);
      await createManual({
        ...v, stationId: v.stationId ?? undefined, photoIds: [], photoKeys, ...placeArgs,
        source: read && photos.length ? "device" : "manual",
        billStation: read?.stationName || read?.stationBrand ? { name: read.stationName, brand: read.stationBrand, address: read.stationAddress } : undefined,
        printed: read ? printed : undefined,
      } as never);
      // how many of the fields the device filled the rider left as they were (the dashboard's read quality)
      if (read) bump("deviceFieldsKept", [read.amountMinor === v.amountMinor, read.quantityMilli === v.quantityMilli, read.odometerM !== undefined && read.odometerM === v.odometerM, read.date === v.date].filter(Boolean).length);
      await finish(connected ? "Fill-up saved" : "Saved on this device. It syncs when you are back online.");
    } catch (e) {
      toast.error(errorText(e));
      focusAgain(by);
    } finally {
      setSaving(false);
    }
  }

  // what the bill says that the form cannot show in a field: the wrong vehicle's fuel, a bill already added
  const onForm = fuel.vehicles.find((v) => v._id === form.form.vehicleId);
  const warnings = !read ? [] : [
    read.fuel && onForm && read.fuel !== onForm.fuelType ? "fuel" : null,
    fuel.allFills.some((f) => f.status === "done" && f.vehicleId === form.form.vehicleId && sameBill(f, { ...read, date: form.form.date })) ? "duplicate" : null,
  ].filter((w) => w !== null);
  const last = fuel.fills.find((x) => x.status === "done" && x.amountMinor && x.quantityMilli);
  const strip = <PhotoStrip urls={photos.map((p) => p.url)} onRemove={saving ? undefined : (i) => { play("tock"); setPhotos((p) => { URL.revokeObjectURL(p[i].url); return p.filter((_, j) => j !== i); }); }} />;
  const where = place ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" />Location saved, to find the station.</p> : null;

  return (
    <>
      <PageHeader title={failed ? "Fix fill-up" : "Add fill-up"} back />
      <Page className="space-y-4">
        {failed ? <Card className="border border-destructive/30 text-sm"><span className="font-medium">This one could not be saved: </span><span className="text-muted-foreground">{failed.reason}. Correct it and save again.</span></Card> : null}

        {step === "pick" ? (
          <>
            <Card className="space-y-4">
              <div>
                <h2 className="font-medium">Photos of the bill and the odometer</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Any order, up to {PHOTO_MAX_COUNT}. No bill? Photograph the pump’s display. {ai ? "They are read for you." : "This device reads what it can, and you check it."}
                </p>
              </div>
              <PhotoButtons count={photos.length} onFiles={(f) => void onFiles(f)} disabled={adding || saving} />
              {adding ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Preparing the photo…</p> : null}
              {strip}
              {where}
              {photos.length ? (
                <Button size="lg" className="h-12 w-full text-base" disabled={adding || saving} onClick={() => void (ai ? saveForAi() : readHere())}>
                  {saving ? "Saving…" : ai ? "Done, read them" : "Continue"}
                </Button>
              ) : null}
              {!ai ? <p className="text-xs text-muted-foreground">AI reading is not on for this account, so photos are read on this device and sent to nobody to be read.</p> : !connected ? <p className="text-xs text-muted-foreground">You are offline. The photos are kept on this device and read once you are back online.</p> : null}
            </Card>
            <Button variant="ghost" className="w-full gap-2" onClick={() => setStep("form")}><PencilLine className="size-4" />Type it instead</Button>
          </>
        ) : null}

        {step === "reading" ? (
          <Card className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
            <p role="status" className="font-medium">Reading on this device…</p>
            <p className="max-w-xs text-sm text-muted-foreground">The first time takes a little longer while the reader downloads.</p>
          </Card>
        ) : null}

        {step === "form" ? (
          <Card>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!saving && !adding) void saveTyped(); }}>
            {photos.length ? strip : null}
            {read ? (
              <p className="text-sm text-muted-foreground">
                {filledOf(read).length ? "Filled in what could be read. Check the marked fields and type the rest." : "Nothing could be read from the photos. They are kept with the fill-up; type the numbers from them."}
                {read.stationName || read.stationBrand ? ` The bill names ${[[read.stationBrand, read.stationName].filter(Boolean).join(" · "), read.stationAddress].filter(Boolean).join(", ")}; it is matched to the real station when you save.` : ""}
              </p>
            ) : null}
            {warnings.length ? (
              <ul className="space-y-1.5 text-sm text-warn">
                {warnings.map((w) => <li key={w} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{ISSUES[w]}</li>)}
              </ul>
            ) : null}
            <FillFields api={form} currencySymbol={currencySymbol(currency)} fuel={onForm?.fuelType ?? fuel.fuel} vehicles={fuel.vehicles} filled={read ? marksOf(read, fuel.vehicles) : []} at={place}
              prevPrice={last ? pricePerUnit(last.amountMinor!, last.quantityMilli!, last.currency, fuel.fuel) : undefined} />
            {!photos.length ? <PhotoButtons quiet count={0} onFiles={(f) => void onFiles(f)} disabled={adding || saving} /> : null}
            {where}
            <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={saving || adding}>{saving ? "Saving…" : "Save fill-up"}</Button>
            </form>
          </Card>
        ) : null}
      </Page>
    </>
  );
}
