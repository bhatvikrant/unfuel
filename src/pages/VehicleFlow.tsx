/**
 * Adding a vehicle, or changing one: a few short steps under its 3D model, which changes with each
 * answer. Only the first two steps ask for anything; the rest can be passed. A new account sees
 * this before anything else (components/shell/AppShell.tsx), since every figure in the app belongs
 * to a vehicle, and ends it on one step more: the currency its amounts will be in, answered for it
 * from where the device is (components/CurrencyAsk.tsx).
 */
import { ChevronLeft, Droplet, Flame, Fuel as Pump, Loader2, Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { latinDigits, normalizeDecimal } from "@convex/lib/money";
import { DOC_PDF_MAX_BYTES, DOC_PDF_TYPE } from "@convex/lib/vehicleRead";
import { BODIES, bodyOf, cleanPlate, PAINT, PAINTS, PLATE_MAX, PRIMER, SEAT, SEATS, type Body } from "@convex/lib/vehicles";
import { useGoBack, useStillHere } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CURRENCY_QUESTION, CurrencyBox } from "@/components/CurrencyAsk";
import { PaintDot } from "@/components/vehicle/VehicleMenu";
import { modelFile } from "@/components/vehicle/models";
import { VehicleStage } from "@/components/vehicle/VehicleStage";
import { useAction, useMutation, useOffline } from "@/lib/convex";
import { focusAgain } from "@/lib/focus";
import { errorText, FUEL_NAMES, UNIT } from "@/lib/format";
import { useFuel, type Vehicle } from "@/lib/fuel";
import { optimisePhoto } from "@/lib/image";
import { useLeave } from "@/lib/leave";
import { deviceCurrency } from "@/lib/firstCurrency";
import { cn } from "@/lib/utils";

const STEPS = ["Type", "Shape", "Name", "Colour", "Plate", "Details"] as const;
const SHAPES = (Object.keys(BODIES) as Body[]);
/** What a read of the vehicle's papers can fill in (convex/lib/vehicleRead.ts): the form's field, what the rider is told it is, and the step it is on. */
const READ_FIELDS = { body: ["shape", 1], name: ["name", 2], color: ["colour", 3], plate: ["number plate", 4], fuelType: ["fuel", 5], cc: ["engine size", 5], year: ["year", 5] } as const;
const HINTS = { 2: "Royal Enfield Meteor 350", 4: "Mercedes-Benz C-Class" } as const;

/** The newest model year a vehicle can have: next year's are sold this year. */
const NEXT_YEAR = new Date().getFullYear() + 1;

type Draft = { body: Body; name: string; color?: string; seat?: string; plate: string; cc: string; fuelType: keyof typeof FUEL_NAMES; tank: string; year: string };

const draftOf = (v?: Vehicle): Draft => ({
  body: v ? bodyOf(v) : "commuter",
  // the placeholder an account used to be given is not a name anyone chose
  name: !v || (v.name === "My vehicle" && !v.body) ? "" : v.name,
  // a vehicle being added starts black; one already added keeps what it has, bare if it was left so
  color: v?.color ?? (v?.body ? undefined : PAINT), seat: v?.seatColor, plate: v?.plate ?? "", cc: v?.engineCc ? String(v.engineCc) : "", fuelType: v?.fuelType ?? "petrol",
  tank: v?.tankMilli ? String(v.tankMilli / 1000) : "", year: v?.year ? String(v.year) : "",
});

const FUEL_ICONS = { petrol: Pump, diesel: Droplet, cng: Flame } as const;

/**
 * A choice among a few: the chosen one is ringed in ink. `busy`: the stage is still waiting for its model, which the pressed choice says with a small pie at its right edge, filling and emptying (.pie-fill, index.css).
 */
function Choice({ pressed, busy, onPick, children, className }: { pressed: boolean; busy?: boolean; onPick: () => void; children: ReactNode; className?: string }) {
  const waiting = pressed && !!busy;
  return (
    <button
      type="button" aria-pressed={pressed} aria-busy={waiting || undefined} onClick={onPick}
      className={cn("relative scroll-my-1.5 rounded-xl bg-card px-4 py-3 text-left text-sm font-medium transition-[box-shadow,scale] duration-150 ease-out-quint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97]", pressed ? "shadow-[0_0_0_2px_var(--foreground)]" : "shadow-card", className)}
    >
      {children}
      {/* held back a moment, so a model the device already has shows no flash of it */}
      <span aria-hidden="true" className={cn("pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground opacity-0 transition-opacity duration-150 ease-out", waiting && "opacity-100 delay-100")}>
        {waiting ? (
          <svg viewBox="0 0 16 16" className="size-3.5 -rotate-90" fill="none" stroke="currentColor">
            {/* a stroke as wide as its circle is a filled wedge; still, it is three-quarters of the pie */}
            <circle className="pie-fill" cx="8" cy="8" r="3.5" strokeWidth="7" pathLength={1} strokeDasharray="1 1" strokeDashoffset={0.25} />
          </svg>
        ) : null}
      </span>
    </button>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">That does not look right</p> : null}
    </div>
  );
}

/**
 * Colours to pick one from, and the device's own picker for any other. `of`: what is being coloured,
 * when it is not the vehicle itself ("seat"), so each button says so. `bare`: where the picker starts
 * while nothing is chosen.
 */
function Swatches({ paints, value, bare, of, onPick }: { paints: readonly (readonly [hex: string, name: string])[]; value?: string; bare: string; of?: string; onPick: (hex: string) => void }) {
  const own = !!value && !paints.some(([hex]) => hex === value);
  const ring = "shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_16%,transparent)] outline-2 outline-offset-2 outline-transparent";
  return (
    <div role="group" aria-label={of ? `Colour of the ${of}` : "Colour"} className="grid max-w-80 grid-cols-6 gap-y-3">
      {paints.map(([hex, name]) => (
        <button key={hex} type="button" aria-label={of ? `${name} ${of}` : name} aria-pressed={value === hex} onClick={() => onPick(hex)} className="group flex size-11 items-center justify-center outline-none">
          <span style={{ background: hex }} className={cn("size-8 rounded-full transition-[outline-color,scale] duration-150 ease-out-quint group-focus-visible:outline-ring group-active:scale-[0.95]", ring, value === hex && "outline-foreground")} />
        </button>
      ))}
      {/* any other colour: the device's own picker */}
      <label className="group relative flex size-11 cursor-pointer items-center justify-center">
        <input type="color" aria-label={of ? `Another ${of} colour` : "Another colour"} className="absolute inset-0 size-full cursor-pointer opacity-0" value={value ?? bare} onChange={(e) => onPick(e.target.value)} />
        <span style={own ? { background: value } : undefined} className={cn("flex size-8 items-center justify-center rounded-full text-muted-foreground group-focus-within:outline-ring", ring, own && "outline-foreground")}>
          {own ? null : <Plus className="size-4" />}
        </span>
      </label>
    </div>
  );
}

/**
 * `vehicle`: the one being changed (none: a new one). `first`: this is the account's first vehicle,
 * so there is no way out but through, and the end is a welcome. `onClose`: the flow is over.
 */
export function VehicleFlow({ vehicle, first, onClose }: { vehicle?: Vehicle; first?: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const leave = useLeave();
  const f = useFuel();
  const setArchived = useMutation(api.vehicles.setArchived);
  /** Vehicles the rider archived: with none left to show, bringing one back is as good an answer as adding one. */
  const shelved = first ? f.vehicles.filter((v) => v.deletedAt && v.body) : [];
  const create = useMutation(api.vehicles.create);
  const update = useMutation(api.vehicles.update);
  const chooseCurrency = useMutation(api.settings.chooseCurrency);
  /**
   * An account nobody has asked yet ends its first vehicle on the currency: the device's guess, or nothing chosen when it has
   * none. Settled when the flow opens: the answer itself closes the question, and the step must not go from under the rider.
   */
  const [asks] = useState(() => !!first && !!f.currencyOpen);
  const steps = asks ? [...STEPS, "Currency"] : STEPS;
  const [guess] = useState(deviceCurrency);
  const [currency, setCurrency] = useState(guess ?? undefined);
  const [d, setD] = useState(() => draftOf(vehicle));
  const [step, setStep] = useState(0);
  const [from, setFrom] = useState(1);
  /** The furthest step reached: the bar lets a rider jump back to any of them. Changing a vehicle, all are open. */
  const [reached, setReached] = useState(vehicle && !first ? STEPS.length - 1 : 0);
  /** The shape last picked on the other side of the two-wheeler / four-wheeler choice, so switching back returns to it. */
  const [other, setOther] = useState<Body>(BODIES[d.body].wheels === 2 ? "hatchback" : "commuter");
  const [busy, setBusy] = useState(false);
  const readDoc = useAction(api.ai.readVehicleDoc);
  const papers = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [checked, setChecked] = useState(false);
  const [turned, setTurned] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [spin, setSpin] = useState(0);
  const [loading, setLoading] = useState(false);
  const editing = !!vehicle && !first;
  // The first vehicle was set up on another of the rider's devices while these steps were open: the account has its vehicle,
  // and they are over. Left up, "Add vehicle" would write their answers over it. What they save themselves is not that:
  // while it is on its way, and once it is saved (the last screen), they stay.
  const elsewhere = !!first && !busy && !done && f.hasVehicle;
  useLayoutEffect(() => { if (elsewhere) onClose(); }, [elsewhere, onClose]);
  // the tab and the screen reader say which screen this is (as PageHeader does for the others)
  const screen = editing && vehicle ? vehicle.name : "Add vehicle";
  useEffect(() => {
    const before = document.title;
    document.title = `${screen} · UnFuel`;
    return () => { document.title = before; };
  }, [screen]);
  const wheels = BODIES[d.body].wheels;
  // The shape step fetches every shape it offers before one is picked, so a pick has no download to wait for. That is up to
  // four more files (some 2 MB over the air for two wheels, 1.3 MB for four), which the device then keeps (vite.config.ts).
  useEffect(() => { if (step === 1) for (const b of SHAPES) if (BODIES[b].wheels === wheels) void modelFile(b); }, [step, wheels]);
  const plate = cleanPlate(d.plate);
  // grey is what a seat is with nothing kept
  const seat = d.seat !== SEAT ? d.seat : undefined;
  const fine = typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  const num = (s: string) => (s.trim() ? Number(latinDigits(s)) : undefined);
  const cc = num(d.cc), tank = num(normalizeDecimal(d.tank, true)), year = num(d.year);
  const bad = {
    cc: cc !== undefined && !(Number.isInteger(cc) && cc >= 1 && cc <= 20_000),
    tank: tank !== undefined && !(tank > 0 && tank <= 1000),
    year: year !== undefined && !(Number.isInteger(year) && year >= 1900 && year <= NEXT_YEAR),
  };

  function go(to: number) {
    setFrom(to > step ? 1 : -1);
    setStep(to);
    setReached((r) => Math.max(r, to));
  }

  /**
   * Fill the form in from a photo of the vehicle's papers. Nothing is saved: the rider still goes through the steps, or
   * presses Save. A vehicle being changed keeps every answer it has: only what is still empty is filled in.
   */
  async function readPapers(file: File) {
    setReading(true);
    try {
      // a PDF goes as it is (some pickers give it no type, only its name); a photo is shrunk first
      const pdf = file.type === DOC_PDF_TYPE || /\.pdf$/i.test(file.name);
      if (pdf && file.size > DOC_PDF_MAX_BYTES) throw new Error("That PDF is over 4 MB. Try a photo of it instead.");
      const photo = pdf ? file : await optimisePhoto(file);
      const { engineCc, year, ...same } = await readDoc({ photo: await photo.arrayBuffer(), mediaType: pdf ? DOC_PDF_TYPE : photo.type });
      const read: Partial<Draft> = { ...same, ...(engineCc ? { cc: String(engineCc) } : {}), ...(year ? { year: String(year) } : {}) };
      const keys = (Object.keys(READ_FIELDS) as (keyof typeof READ_FIELDS)[]).filter((k) => k in read && !(editing && d[k]));
      if (!keys.length) { toast.message("Everything it could read is already filled in"); return; }
      const fill = Object.fromEntries(keys.map((k) => [k, read[k]])) as Partial<Draft>;
      // the shape read may be on the other side of the two-wheeler / four-wheeler choice
      if (fill.body && BODIES[fill.body].wheels !== wheels) setOther(d.body);
      set(fill);
      setReached((r) => Math.max(r, STEPS.length - 1));
      // a new vehicle goes on to its next step; one being changed opens on the first thing filled in
      go(editing ? READ_FIELDS[keys[0]][1] : 1);
      toast.success(`Filled in its ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(keys.map((k) => READ_FIELDS[k][0]))}. ${editing ? "Check it, then save." : "Check each step."}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (busy) return;
    if (bad.cc || bad.tank || bad.year) { setChecked(true); go(STEPS.length - 1); return; }
    if (asks && !currency) { setChecked(true); return; }
    const name = d.name.trim() || `My ${BODIES[d.body].noun}`;
    const fields = { name, kind: BODIES[d.body].kind, fuelType: d.fuelType, body: d.body };
    const tankMilli = tank === undefined ? undefined : Math.round(tank * 1000);
    const by = document.activeElement;
    setBusy(true);
    try {
      // the currency first: should the vehicle then fail, pressing again sets it once more and nothing is half done
      if (asks && currency) await chooseCurrency({ currency });
      if (vehicle) await update({ id: vehicle._id, ...fields, tankMilli: tankMilli ?? null, color: d.color ?? null, seatColor: seat ?? null, plate: plate || null, engineCc: cc ?? null, year: year ?? null });
      else await create({ ...fields, tankMilli, color: d.color, seatColor: seat, plate: plate || undefined, engineCc: cc, year });
      if (editing) return onClose();
      navigator.vibrate?.(12);
      setDone(name);
      setSpin((n) => n + 1);
    } catch (e) {
      toast.error(errorText(e));
      focusAgain(by);
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (step < steps.length - 1) go(step + 1);
    else void save();
  }

  const title = ["What do you want to track?", "Which shape is closest?", "What is it?", "What colour is it?", "What is on its number plate?", "A few details", CURRENCY_QUESTION][step];
  const big = "h-11 text-base md:text-base";

  return (
    <div className="safe-x fixed inset-0 z-50 flex flex-col bg-background md:flex-row">
      <div className="relative h-[45dvh] min-h-48 shrink-0 bg-secondary md:h-auto md:min-h-0 md:flex-1" onPointerDown={() => setTurned(true)}>
        <VehicleStage body={d.body} color={d.color} seat={d.seat} plate={plate} face={step === 4 && !done ? "rear" : "front"} spin={spin} onBusy={setLoading} className="absolute inset-0" />
        <p className={cn("pointer-events-none absolute inset-x-0 bottom-7 text-center text-xs text-muted-foreground transition-opacity duration-300 select-none md:bottom-6", turned && "opacity-0")}>Drag to turn</p>
      </div>

      {/* on a phone the panel is a sheet drawn up over the foot of the stage */}
      <form onSubmit={submit} className="relative -mt-4 flex min-h-0 flex-1 flex-col rounded-t-2xl bg-background md:mt-0 md:w-[27rem] md:flex-none md:justify-center md:rounded-none md:border-l">
        {done ? (
          <>
            <div className="flex flex-1 flex-col justify-center gap-2 overflow-y-auto overscroll-contain px-6 py-8 md:flex-none">
              <h1 className="enter text-3xl font-semibold tracking-tight break-words" style={{ "--i": 4 } as CSSProperties}>{done}</h1>
              <p className="enter text-sm text-muted-foreground tabular" style={{ "--i": 5 } as CSSProperties}>{[BODIES[d.body].label, FUEL_NAMES[d.fuelType], cc ? `${cc} cc` : "", plate].filter(Boolean).join(" · ")}</p>
              {first ? <p className="enter mt-3 max-w-sm text-sm text-muted-foreground" style={{ "--i": 6 } as CSSProperties}>Log a fill-up with its odometer reading, and from the second one on UnFuel works out its mileage and cost per km.</p> : null}
            </div>
            <div className="enter flex flex-col gap-2 px-6 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" style={{ "--i": 7 } as CSSProperties}>
              {first ? (
                <>
                  {/* 44px tall already and 8px apart: on touch they reach 3px up and down, not 7 */}
                  <Button type="button" className="h-11 text-base pointer-coarse:after:-inset-y-1" onClick={() => { void nav("/add"); onClose(); }}>Add your first fill-up</Button>
                  <Button type="button" variant="ghost" className="h-11 text-base pointer-coarse:after:-inset-y-1" onClick={() => { void nav("/"); onClose(); }}>Not now</Button>
                </>
              ) : <Button type="button" className="h-11 text-base" onClick={onClose}>Done</Button>}
            </div>
          </>
        ) : (
          <>
            {/* the step markers start right under this row: on touch its buttons stop 1px short of them, and the two small ones reach further up instead */}
            <div className="flex h-12 shrink-0 items-center justify-between px-2 pt-1 md:absolute md:inset-x-0 md:top-0">
              {step > 0 ? <Button type="button" variant="ghost" size="icon" className="pointer-coarse:after:-bottom-[6px]" aria-label="Back" onClick={() => go(step - 1)}><ChevronLeft className="size-5" /></Button>
                : first ? <span /> : <Button type="button" variant="ghost" size="icon" className="pointer-coarse:after:-bottom-[6px]" aria-label="Close" onClick={onClose}><X className="size-5" /></Button>}
              {first ? <Button type="button" variant="ghost" size="sm" className="text-muted-foreground pointer-coarse:after:-top-[10px] pointer-coarse:after:-bottom-2" onClick={() => void leave()}>Sign out</Button>
                : editing ? <Button type="button" variant="ghost" size="sm" className="pointer-coarse:after:-top-[10px] pointer-coarse:after:-bottom-2" disabled={busy || reading} onClick={() => void save()}>Save</Button> : null}
            </div>
            <nav aria-label="Steps" className="flex shrink-0 gap-1 px-6">
              {steps.map((name, i) => (
                <button key={name} type="button" disabled={i > reached || reading} aria-label={`Step ${i + 1} of ${steps.length}: ${name}`} aria-current={i === step ? "step" : undefined} onClick={() => go(i)} className="group flex-1 py-3 outline-none disabled:cursor-default">
                  <span className={cn("block h-[3px] rounded-full transition-colors duration-200 group-focus-visible:ring-3 group-focus-visible:ring-ring/50", i === step ? "bg-foreground" : i <= reached ? "bg-foreground/35" : "bg-border")} />
                </button>
              ))}
            </nav>

            <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-3 pb-4 md:min-h-72 md:flex-none">
              <div key={step} className="step-in mx-auto max-w-md space-y-5" style={{ "--from": from } as CSSProperties}>
                <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>

                {step === 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {([[2, "Two-wheeler", "Scooter or motorcycle"], [4, "Four-wheeler", "Car or SUV"]] as const).map(([n, name, sub]) => (
                      <Choice key={n} pressed={wheels === n} busy={loading} onPick={() => { if (wheels !== n) { setOther(d.body); set({ body: other }); } }} className="py-4">
                        <span className="block">{name}</span>
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{sub}</span>
                      </Choice>
                    ))}
                  </div>
                ) : null}

                {/* for every account, while the deployment has Claude to read with (convex/users.ts me) */}
                {step === 0 && f.me?.docs ? (
                  <div className="space-y-2">
                    <input ref={papers} type="file" accept="image/*,application/pdf" className="hidden" data-testid="papers-input" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void readPapers(file); }} />
                    <Button type="button" variant="outline" className="h-11 w-full gap-2 text-base pointer-coarse:after:-inset-y-1" disabled={reading} aria-busy={reading} onClick={() => papers.current?.click()}>
                      {reading ? <><Loader2 aria-hidden className="size-4 animate-spin" />Reading…</> : "Fill in from a document"}
                    </Button>
                    <p className="text-sm text-muted-foreground">A photo or PDF of its registration certificate fills in what {editing ? "is still empty" : "it can read"}. The file is not kept.</p>
                  </div>
                ) : null}

                {step === 0 && shelved.length ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Or bring back one you archived</p>
                    {shelved.map((v) => (
                      <Button key={v._id} type="button" variant="outline" className="h-11 w-full scroll-my-1.5 justify-start gap-2.5 px-3.5 pointer-coarse:after:-inset-y-1" onClick={() => { setBusy(true); void setArchived({ id: v._id, archived: false }).then(onClose, (e) => { toast.error(errorText(e)); setBusy(false); }); }}>
                        <PaintDot color={v.color} /><span className="min-w-0 truncate">{v.name}</span>
                      </Button>
                    ))}
                  </div>
                ) : null}

                {step === 1 ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {SHAPES.filter((b) => BODIES[b].wheels === wheels).map((b) => <Choice key={b} pressed={d.body === b} busy={loading} onPick={() => set({ body: b })}>{BODIES[b].label}</Choice>)}
                  </div>
                ) : null}

                {step === 2 ? (
                  <div className="space-y-2">
                    <Input aria-label="Name" className={big} value={d.name} maxLength={40} autoFocus={fine} autoComplete="off" enterKeyHint="next" placeholder={HINTS[wheels]} onChange={(e) => set({ name: e.target.value })} />
                    <p className="text-sm text-muted-foreground">Its make and model, or a name of your own. Left empty, it is called My {BODIES[d.body].noun}.</p>
                  </div>
                ) : null}

                {step === 3 ? (
                  <div className="space-y-3">
                    <Swatches paints={PAINTS} value={d.color} bare={PRIMER} onPick={(color) => set({ color })} />
                    <p className="text-sm text-muted-foreground">{d.color ? PAINTS.find(([hex]) => hex === d.color)?.[1] ?? "Your own colour" : "Pick one, or leave it bare."}</p>
                    <div className="space-y-2 pt-2">
                      <p className="text-sm font-medium">{wheels === 2 ? "Seat" : "Seats"}</p>
                      <Swatches of="seat" paints={SEATS} value={d.seat ?? SEAT} bare={SEAT} onPick={(seat) => set({ seat })} />
                    </div>
                  </div>
                ) : null}

                {step === 4 ? (
                  <div className="space-y-2">
                    <Input aria-label="Number plate" className={cn(big, "font-medium tracking-wider uppercase placeholder:font-normal placeholder:tracking-normal")} value={d.plate} autoFocus={fine} autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="next" placeholder="MH 12 AB 1234" onChange={(e) => set({ plate: e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, PLATE_MAX) })} />
                    <p className="text-sm text-muted-foreground">Optional. It tells two vehicles of yours apart.</p>
                  </div>
                ) : null}

                {step === 5 ? (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Fuel</span>
                      <div className="grid grid-cols-3 gap-2">
                        {(Object.keys(FUEL_NAMES) as (keyof typeof FUEL_NAMES)[]).map((k) => { const Icon = FUEL_ICONS[k]; return <Choice key={k} pressed={d.fuelType === k} onPick={() => set({ fuelType: k })} className="flex items-center justify-center gap-1.5 px-2 py-2.5"><Icon aria-hidden className="size-4 shrink-0 text-muted-foreground in-aria-pressed:text-foreground" />{FUEL_NAMES[k]}</Choice>; })}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <Field id="v-cc" label="Engine, cc" error={checked && bad.cc}><Input id="v-cc" className="h-10" inputMode="numeric" value={d.cc} aria-invalid={checked && bad.cc} placeholder="349" onChange={(e) => set({ cc: e.target.value })} /></Field>
                      <Field id="v-tank" label={`Tank, ${UNIT[d.fuelType]}`} error={checked && bad.tank}><Input id="v-tank" className="h-10" inputMode="decimal" value={d.tank} aria-invalid={checked && bad.tank} placeholder="15" onChange={(e) => set({ tank: e.target.value })} /></Field>
                      <Field id="v-year" label="Year" error={checked && bad.year}><Input id="v-year" className="h-10" inputMode="numeric" value={d.year} aria-invalid={checked && bad.year} placeholder="2023" onChange={(e) => set({ year: e.target.value })} /></Field>
                    </div>
                    <p className="text-sm text-muted-foreground">All optional. Tank size lets UnFuel estimate your range.</p>
                  </div>
                ) : null}

                {step === STEPS.length ? <CurrencyBox value={currency} onChange={setCurrency} guess={guess} missing={checked && !currency} /> : null}
              </div>
            </div>

            <div className="shrink-0 px-6 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <Button type="submit" disabled={busy || reading} className="mx-auto flex h-11 w-full max-w-md text-base">{step < steps.length - 1 ? "Continue" : editing ? "Save" : "Add vehicle"}</Button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

/** /vehicles/new and /vehicles/:id, opened from the Vehicles page. */
export default function VehicleFlowPage() {
  const { id } = useParams();
  const f = useFuel();
  const { store } = useOffline();
  const goBack = useGoBack();
  const stillHere = useStillHere();
  // a vehicle made offline is opened by its temporary id; once it has synced, the list knows it by its real one
  const vehicle = id ? f.vehicles.find((v) => v._id === (store.idMap[id] ?? id)) : undefined;
  if (id && !vehicle) return f.loading ? null : <Navigate to="/vehicles" replace />;
  // a save closes the screen when it lands: not once the rider has closed it themself
  return <VehicleFlow key={id ?? "new"} vehicle={vehicle} onClose={() => { if (stillHere()) goBack("/vehicles"); }} />;
}
