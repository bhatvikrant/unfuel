/**
 * Costs other than fuel for the current vehicle, and what they bring due: a service, insurance, the
 * pollution check. An entry may say when its kind is next due; the newest of a kind is the one that
 * counts (convex/lib/upkeep.ts). Saving needs a connection (convex/upkeep.ts).
 */
import { CalendarClock, Download, ExternalLink, Loader2, Plus, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { currencySymbol } from "@/lib/format";
import { decimalsError, minorToDecimalString, normalizeDecimal, parseMoney } from "@convex/lib/money";
import { entryName, KIND_NAMES, KINDS, type Kind } from "@convex/lib/upkeep";
import { SUMMARY_MAX, type UpkeepFields } from "@convex/lib/upkeepRead";
import { PHOTO_MAX_COUNT } from "@convex/lib/fuelRead";
import { useConfirm } from "@/components/ConfirmDialog";
import { Field } from "@/components/fill/FillForm";
import { downloadPhotos, PhotoButtons, PhotoStrip } from "@/components/fill/Photos";
import { Card, Chip, Empty, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction, useMutation, useQuery } from "@/lib/convex";
import { optimisePhoto } from "@/lib/image";
import { day, dueText, errorText, km, moneyShort, moneyTotals, todayISO } from "@/lib/format";
import { useFuel, type Fuel } from "@/lib/fuel";
import { focusAgain } from "@/lib/focus";
import { cn } from "@/lib/utils";

type Entry = Fuel["upkeep"][number];
/** `id` and `currency` are an existing entry's: its cost is typed in the currency it was saved in, a new entry's in the rider's. */
type Draft = { id?: Entry["_id"]; currency?: string; kind: Kind; title: string; date: string; amount: string; odometer: string; nextDate: string; nextKm: string; note: string; summary: string };

const EXAMPLES: Record<Kind, string> = { service: "Second free service", insurance: "Third-party, one year", emission: "PUC certificate", tyres: "Rear tyre", repair: "Clutch cable", other: "Road tax" };
const inKm = (m: number | undefined) => (m === undefined ? "" : String(m / 1000));
const blank = (): Draft => ({ kind: "service", title: "", date: todayISO(), amount: "", odometer: "", nextDate: "", nextKm: "", note: "", summary: "" });
const draftOf = (u: Entry): Draft => ({
  id: u._id, currency: u.currency, kind: u.kind, title: u.title ?? "", date: u.date, amount: u.amountMinor ? minorToDecimalString(u.amountMinor, u.currency) : "",
  odometer: inKm(u.odometerM), nextDate: u.nextDate ?? "", nextKm: inKm(u.nextOdometerM), note: u.note ?? "", summary: u.summary ?? "",
});
/** Kilometres as typed, in metres: nothing for an empty box, NaN for one that is not a distance. */
function metres(text: string): number | undefined {
  if (!text.trim()) return undefined;
  const n = Number(normalizeDecimal(text).replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : NaN;
}

/** What a read can fill in, by the name the toast gives it. */
const READ_NAMES: Partial<Record<keyof Draft, string>> = { kind: "kind", title: "name", date: "date", amount: "cost", odometer: "odometer", nextDate: "due date", nextKm: "due reading", summary: "summary" };

/** A photo picked in the dialog: shrunk on the device (src/lib/image.ts), sent with a read, and kept with the entry when it is saved. */
type Picked = { blob: Blob; url: string };

// A delete in flight: as `busy` is for a save, but nothing is drawn from it. Kept outside the page, which can be left and opened again before the answer lands
const deleting = { current: false };

export default function UpkeepPage() {
  const f = useFuel();
  const create = useMutation(api.upkeep.create);
  const update = useMutation(api.upkeep.update);
  const remove = useMutation(api.upkeep.remove);
  const sendToUnMoney = useMutation(api.upkeep.sendToUnMoney);
  const uploadUrl = useMutation(api.files.generateUploadUrl);
  const claim = useMutation(api.files.claim);
  const [sending, setSending] = useState(false);
  const readUpkeep = useAction(api.ai.readUpkeep);
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [reading, setReading] = useState(false);
  const confirm = useConfirm();
  const [d, setD] = useState<Draft | null>(null);
  // the draft stays while the dialog fades out, so its title and form do not change on the way
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // "Delete this entry?" is up over the dialog
  const [asking, setAsking] = useState(false);
  // where focus goes when the dialog closes, the page staying where it is: what opened it, else a row that was beside it, else the + in the header
  const from = useRef<HTMLElement[]>([]);
  const add = useRef<HTMLButtonElement>(null);
  // counts the openings: a save or a delete that lands after its dialog was closed leaves the one open by then alone
  const turn = useRef(0);
  // but one whose entry is gone closes: deleted on another device, or by a delete asked before this dialog was opened. In the same draw, so no press on it is sent in between.
  // Gone from every vehicle's entries: one whose vehicle is no longer the current one is still there, and can be saved.
  // Not while its own save is in flight or its question is up, which would outlive it: it closes once that is answered
  if (open && d?.id && !busy && !asking && f.upkeepReady && !f.allUpkeep.some((u) => u._id === d.id)) setOpen(false);
  const edit = (draft: Draft, by: Element) => {
    from.current = [by, by.nextElementSibling, by.previousElementSibling].filter((x) => x instanceof HTMLElement);
    turn.current++;
    setD(draft);
    setPhotos((ps) => { ps.forEach((p) => URL.revokeObjectURL(p.url)); return []; });
    setOpen(true);
  };
  const set = (patch: Partial<Draft>) => setD((x) => x && { ...x, ...patch });
  // the draft as it is now: a read lands after the rider may have typed more
  const latest = useRef(d);
  useEffect(() => { latest.current = d; });
  const today = todayISO();
  const spent = moneyTotals(f.upkeep);
  const decimal = { inputMode: "decimal" as const, autoComplete: "off", className: "tabular" };
  // an edit keeps the entry's currency (convex/upkeep.ts), whatever the rider's is by now. A new entry is in the rider's as this device has it:
  // the label, the cost read from the box and the save all name this one, so the server never gives the cost another
  const currency = d?.currency ?? f.currency;
  // the entry as saved: what Send to UnMoney sends, so not while the dialog holds changes to it
  const saved = d?.id ? f.allUpkeep.find((u) => u._id === d.id) : undefined;
  const edited = !!saved && !!d && (photos.length > 0 || JSON.stringify(draftOf(saved)) !== JSON.stringify(d));
  const savedCount = saved?.photoIds?.length ?? 0;
  const savedUrls = (useQuery(api.upkeep.photos, open && saved && savedCount ? { id: saved._id } : "skip") ?? []).filter((u): u is string => !!u);
  const photoName = d ? `upkeep-${d.date}` : "upkeep";

  async function addPhotos(files: File[]) {
    try {
      const room = PHOTO_MAX_COUNT - savedCount;
      const blobs = await Promise.all(files.slice(0, room - photos.length).map((file) => optimisePhoto(file)));
      setPhotos((ps) => [...ps, ...blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))].slice(0, room));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  /** Fill the dialog in from the photos. Only what is still empty, or as a new entry starts out, is filled: nothing the rider typed is written over. */
  async function read() {
    if (!d || !photos.length || reading) return;
    const mine = turn.current, start = blank();
    setReading(true);
    try {
      const r: UpkeepFields = await readUpkeep({ photos: await Promise.all(photos.map(async (p) => ({ photo: await p.blob.arrayBuffer(), mediaType: p.blob.type }))), currency, today: todayISO() });
      const now = latest.current;
      if (turn.current !== mine || !now) return;
      const found: Partial<Draft> = {
        kind: r.kind, title: r.title, date: r.date, summary: r.summary, nextDate: r.nextDate,
        amount: r.amountMinor ? minorToDecimalString(r.amountMinor, currency) : undefined,
        odometer: r.odometerM ? inKm(r.odometerM) : undefined, nextKm: r.nextOdometerM ? inKm(r.nextOdometerM) : undefined,
      };
      const keys = (Object.keys(READ_NAMES) as (keyof Draft)[]).filter((k) => found[k] !== undefined && (!now[k] || (!now.id && now[k] === start[k])) && now[k] !== found[k]);
      if (!keys.length) return void toast.message("Everything it could read is already filled in");
      set(Object.fromEntries(keys.map((k) => [k, found[k]])));
      toast.success(`Filled in its ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(keys.map((k) => READ_NAMES[k]!))}. Check it, then save.`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setReading(false);
    }
  }

  /** Upload the photos picked in the dialog and claim them (convex/files.ts), for the save to keep. */
  async function upload(): Promise<Id<"_storage">[]> {
    const ids: Id<"_storage">[] = [];
    for (const p of photos) {
      const res = await fetch(await uploadUrl({}), { method: "POST", headers: { "Content-Type": p.blob.type }, body: p.blob });
      if (!res.ok) throw new Error("A photo could not be uploaded");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      if ((await claim({ storageId })) !== "ok") throw new Error("A photo was not accepted: photos must be images of at most 2 MB");
      ids.push(storageId);
    }
    return ids;
  }

  async function save() {
    if (!d || !open || !f.vehicle || busy || reading || deleting.current) return; // not open: a second tap that lands while it fades out
    const amountMinor = d.amount.trim() ? parseMoney(d.amount, currency) : undefined;
    const odometerM = metres(d.odometer), nextOdometerM = metres(d.nextKm);
    if (amountMinor === null) return void toast.error(decimalsError(d.amount, currency) ?? "That amount does not look right");
    if (Number.isNaN(odometerM) || Number.isNaN(nextOdometerM)) return void toast.error("That odometer reading does not look right");
    const fields = {
      kind: d.kind, title: d.title.trim() || undefined, date: d.date, amountMinor: amountMinor || undefined, odometerM,
      nextDate: d.nextDate || undefined, nextOdometerM, note: d.note.trim() || undefined, summary: d.summary.trim() || undefined,
    };
    const mine = turn.current, by = document.activeElement;
    setBusy(true);
    try {
      const photoIds = await upload();
      if (d.id) await update({ id: d.id, currency, addPhotoIds: photoIds, ...fields });
      else await create({ vehicleId: f.vehicle._id, currency, photoIds, ...fields });
      if (turn.current === mine) setOpen(false);
    } catch (e) {
      toast.error(errorText(e));
      focusAgain(by);
    } finally {
      setBusy(false);
    }
  }

  /** The entry's cost, as saved, to UnMoney as an expense (convex/unMoney.ts): it lands in a category for services there. */
  async function send(id: Entry["_id"]) {
    setSending(true);
    try {
      await sendToUnMoney({ id });
      toast.success("Sending to UnMoney…");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSending(false);
    }
  }

  async function del() {
    // not while a save or a delete is in flight: its confirm would outlive the dialog (on touch, Chromium hands Delete a tap on the edge of the disabled Save)
    if (!d?.id || !open || busy || deleting.current) return;
    setAsking(true);
    const yes = await confirm({ title: "Delete this entry?", description: "Its cost leaves your figures, and its reminder and photos go with it.", action: "Delete" });
    setAsking(false);
    if (!yes) return;
    const mine = turn.current;
    deleting.current = true;
    try {
      await remove({ id: d.id });
      if (turn.current === mine) setOpen(false);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      deleting.current = false;
    }
  }

  return (
    <>
      <PageHeader title="Upkeep" back="/more" right={<Button ref={add} variant="ghost" size="icon" aria-label="Add entry" onClick={(e) => edit(blank(), e.currentTarget)}><Plus className="size-5" /></Button>} />
      <Page className="space-y-4">
        {!f.loading && f.upkeepReady && !f.upkeep.length ? (
          <Empty title="Nothing logged yet" action={<Button onClick={(e) => edit(blank(), e.currentTarget)}>Add entry</Button>}>
            Log a service, insurance, or any cost other than fuel. Say when it is next due, by date or by odometer, and it shows on Home as the day comes near.
          </Empty>
        ) : null}

        {f.dues.length ? (
          <Card className="p-0">
            <h2 className="px-4 pt-3 text-sm font-medium">Coming up</h2>
            <div className="divide-y">
              {f.dues.map((x) => (
                <button key={x.entry._id} type="button" onClick={(e) => edit(draftOf(x.entry), e.currentTarget)} className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors duration-150 last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
                  <Chip icon={CalendarClock} tone={x.date < today ? "bad" : undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium break-words">{entryName(x.entry)}</span>
                    <span className={cn("block truncate text-xs", x.date < today ? "text-destructive" : "text-muted-foreground")}>{dueText(x, today)}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>
        ) : null}

        {f.upkeep.length ? (
          <>
            <Card className="p-0">
              <div className="flex items-baseline justify-between gap-3 px-4 pt-3">
                <h2 className="text-sm font-medium">Log</h2>
                {spent ? <span className="text-right text-xs tabular text-muted-foreground">{spent}</span> : null}
              </div>
              <div className="divide-y">
                {f.upkeep.map((u) => (
                  <button key={u._id} type="button" onClick={(e) => edit(draftOf(u), e.currentTarget)} className="flex w-full min-w-0 items-baseline justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium break-words">{entryName(u)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{u.title ? `${KIND_NAMES[u.kind]} · ` : ""}{day(u.date)}{u.odometerM !== undefined ? ` · ${km(u.odometerM)}` : ""}</span>
                    </span>
                    <span className="shrink-0 text-sm font-medium tabular">{u.amountMinor ? moneyShort(u.amountMinor, u.currency) : ""}</span>
                  </button>
                ))}
              </div>
            </Card>
            <p className="px-1 text-xs text-muted-foreground">For {f.vehicle?.name ?? "the current vehicle"}. A reminder stands until a later entry of the same kind is logged.</p>
          </>
        ) : null}
      </Page>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={(e) => { e.preventDefault(); (from.current.find((x) => x.isConnected) ?? add.current)?.focus({ preventScroll: true }); }}>
          <DialogHeader>
            <DialogTitle>{d?.id ? "Edit entry" : "Add entry"}</DialogTitle>
            <DialogDescription>Something done or paid for {f.vehicle?.name ?? "this vehicle"}, other than fuel.</DialogDescription>
          </DialogHeader>
          {d ? (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
              <div className="space-y-3 rounded-lg border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">Photos</div>
                    {/* the read is for every account, while the deployment has Claude to read with (convex/users.ts me) */}
                    <div className="text-xs text-muted-foreground">{f.me?.docs ? "The bill and the service summary fill in what they show, and a summary of the work. They are kept with the entry." : "The bill and the service summary, kept with the entry."}</div>
                  </div>
                  {savedUrls.length ? <Button type="button" variant="ghost" size="sm" onClick={() => void downloadPhotos(savedUrls, photoName)}><Download />Download</Button> : null}
                </div>
                <PhotoStrip urls={savedUrls} count={savedCount} downloadName={photoName} />
                <PhotoStrip urls={photos.map((p) => p.url)} downloadName={photoName} onRemove={(i) => setPhotos((ps) => { URL.revokeObjectURL(ps[i].url); return ps.filter((_, j) => j !== i); })} />
                <PhotoButtons quiet count={savedCount + photos.length} disabled={reading || busy} onFiles={(files) => void addPhotos(files)} />
                {f.me?.docs && photos.length ? (
                  <Button type="button" variant="outline" className="h-11 w-full gap-2" disabled={reading} aria-busy={reading} onClick={() => void read()}>
                    {reading ? <><Loader2 aria-hidden className="size-4 animate-spin" />Reading…</> : <><Sparkles aria-hidden className="size-4" />Fill in from {photos.length === 1 ? "the photo" : `${photos.length} photos`}</>}
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="What">
                  <Select value={d.kind} onValueChange={(v) => set({ kind: v as Kind })}>
                    <SelectTrigger className="w-full *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate" aria-label="What"><SelectValue /></SelectTrigger>
                    <SelectContent>{KINDS.map((k) => <SelectItem key={k} value={k}>{KIND_NAMES[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Date"><Input type="date" required value={d.date} onChange={(e) => set({ date: e.target.value })} aria-label="Date" /></Field>
              </div>
              <Field label="Name" hint="optional"><Input value={d.title} maxLength={60} autoComplete="off" placeholder={EXAMPLES[d.kind]} onChange={(e) => set({ title: e.target.value })} aria-label="Name" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={`Cost (${currencySymbol(currency)})`} hint="optional"><Input {...decimal} value={d.amount} placeholder="1800" onChange={(e) => set({ amount: e.target.value })} aria-label="Cost" /></Field>
                <Field label="Odometer" hint="optional"><Input {...decimal} value={d.odometer} placeholder="5360" onChange={(e) => set({ odometer: e.target.value })} aria-label="Odometer in km" /></Field>
              </div>
              <div className="space-y-3 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">Next due</div>
                  <div className="text-xs text-muted-foreground">A date, a reading, or both: whichever comes first. Leave empty for no reminder.</div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="On"><Input type="date" value={d.nextDate} onChange={(e) => set({ nextDate: e.target.value })} aria-label="Next due on" /></Field>
                  <Field label="At (km)"><Input {...decimal} value={d.nextKm} placeholder="10360" onChange={(e) => set({ nextKm: e.target.value })} aria-label="Next due at km" /></Field>
                </div>
              </div>
              <Field label="Summary" hint="optional"><Textarea value={d.summary} rows={4} maxLength={SUMMARY_MAX} placeholder={"- Engine oil changed\n- Chain cleaned and lubed"} onChange={(e) => set({ summary: e.target.value })} aria-label="Summary" /></Field>
              <Field label="Note" hint="optional"><Textarea value={d.note} rows={2} maxLength={500} onChange={(e) => set({ note: e.target.value })} aria-label="Note" /></Field>
              {saved && saved.amountMinor && f.settings?.unMoney ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{saved.unMoneySentAt ? "Sent to UnMoney" : saved.unMoneyError ? "Not sent to UnMoney yet" : "UnMoney"}</div>
                    <div className="text-xs text-muted-foreground">{saved.unMoneySentAt ? "Editing it here does not change it there." : saved.unMoneyError ?? (edited ? "Save your changes first, then send it." : "Log its cost there as an expense.")}</div>
                  </div>
                  {saved.unMoneySentAt && saved.unMoneyUrl ? <Button type="button" variant="outline" asChild><a href={saved.unMoneyUrl} target="_blank" rel="noreferrer"><ExternalLink />Open in UnMoney</a></Button> : null}
                  {!saved.unMoneySentAt ? <Button type="button" variant="outline" disabled={sending || edited || busy} onClick={() => void send(saved._id)}><Send />{saved.unMoneyError ? "Try again" : "Send to UnMoney"}</Button> : null}
                </div>
              ) : null}
              <DialogFooter>
                {d.id ? <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" onClick={() => void del()}>Delete</Button> : null}
                <Button type="submit" disabled={busy || reading}>{d.id ? "Save changes" : "Save entry"}</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
