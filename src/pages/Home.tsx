import { CalendarClock, Camera, ChevronDown, ChevronRight, CloudOff, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { Fragment, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { FillRow } from "@/components/fill/FillRow";
import { Card, Chip, Empty, Page } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VehicleMenu } from "@/components/vehicle/VehicleMenu";
import { useOffline } from "@/lib/convex";
import { headline, MONTH_DAYS, running } from "@convex/lib/mileage";
import { entryName } from "@convex/lib/upkeep";
import { budgetMoney, day, daysFromNow, dueText, figureParts, leadApart, lettersApart, mileage, moneyWhole, noteParts, percent, perKm, pricePerUnit, sinceText, todayISO } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { useConfirm } from "@/components/ConfirmDialog";

/** How long before its day a reminder shows on Home. */
const DUE_AHEAD_DAYS = 30;

/**
 * One headline figure. The unit is set smaller than the number it belongs to: "43.5 km/l" reads as 43.5, then km/l.
 * The unit shows only where the line has room for it. The line is one line high and may break before the unit and
 * nowhere else, so on a narrow phone the unit wraps out of sight (a screen reader still reads it) and the number
 * stays whole where it used to end "43.5 k…". Only a number too long for its third of the screen ends in an ellipsis.
 * A bracket after the label, "Mileage (estimate)", gives way the same way: an estimate still has its "≈".
 *
 * A figure of money says which `currency` it is in. One written as a word ("KWD", where rupees have "₹") is a unit too:
 * it goes behind its number, "0.003 KWD/km", and gives way as a unit does, the "/km" before it (lib/format.ts,
 * figureParts). The note under the figure gives way as the figure does, in any currency (noteParts): "at HK$23.00",
 * where it read "at HK$23.00…". Its currency is the figure's unless it says another (the latest bill's, under a cost per km).
 */
function Stat({ label, value, sub, currency, subCurrency = currency, alone }: { label: string; value: string; sub?: string; currency?: string; subCurrency?: string; alone?: boolean }) {
  const [figure, ...units] = figureParts(value, currency);
  const note = sub && subCurrency ? noteParts(sub, subCurrency) : null;
  const [, name, aside] = /^(.*?)( \(.*\))$/.exec(label) ?? [null, label, ""];
  return (
    // under 360px the gaps between the three are 8px narrower: the room the price under the middle one needs to stay whole
    <div className="min-w-0 px-2 py-4 first:pl-4 last:pr-4 min-[22.5rem]:px-3 sm:px-5 sm:first:pl-5 sm:last:pr-5">
      <div className="h-4 overflow-hidden text-xs text-ellipsis text-muted-foreground">
        <span className="whitespace-nowrap">{name}</span>
        {aside ? <><wbr /><span className="whitespace-nowrap">{aside}</span></> : null}
      </div>
      {/* sized so that a five-figure month fits a third of the screen: 18px under 360px, 20px under 375px, 22px from there */}
      <div className="mt-1.5 h-7 overflow-hidden text-lg leading-7 font-semibold text-ellipsis tabular tracking-tight min-[22.5rem]:text-xl min-[23.4375rem]:text-[22px] sm:h-8 sm:text-[28px] sm:leading-8">
        <Whole figure={figure} currency={alone ? currency : undefined} />
        {units.map((unit) => <Fragment key={unit}><wbr /><span className="text-xs font-medium tracking-normal whitespace-nowrap text-muted-foreground sm:text-sm">{unit}</span></Fragment>)}
      </div>
      {note ? (
        // one line high as the figure's is: what follows the number wraps out of sight where there is no room for it. A pixel into the gap beside it: in parts a note is a hair wider than as one text
        <div className="mt-0.5 -mr-px h-4 overflow-hidden text-xs text-ellipsis text-muted-foreground">
          <Whole figure={note[0]} currency={alone ? subCurrency : undefined} note />
          {note.slice(1).map((unit) => <Fragment key={unit}><wbr /><span className="whitespace-nowrap">{unit}</span></Fragment>)}
        </div>
      ) : sub ? <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

/** New fill-ups the server refused (made offline): kept with their photos until fixed or thrown away. */
function Failed() {
  const { store } = useOffline();
  const confirm = useConfirm();
  const failed = useSyncExternalStore(store.subscribe, () => store.failed);
  if (!failed.length) return null;
  return (
    <Card className="border border-destructive/30">
      <div className="flex items-center gap-2 text-sm font-medium"><TriangleAlert className="size-4 shrink-0 text-destructive" />Could not sync</div>
      {/* one-line rows are 44px apart: on touch the buttons of a row that has another under it stop a pixel short below, so two rows never share one */}
      <ul className="mt-2 space-y-2 pointer-coarse:*:not-last:[&_[data-slot=button]]:after:-bottom-2">
        {failed.map((f) => (
          <li key={f.op.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate">Fill-up of {typeof f.op.args.date === "string" ? day(f.op.args.date) : "an earlier day"}</span>
              <span className="block text-xs text-muted-foreground">{f.reason}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button size="sm" variant="outline" className="pointer-coarse:after:-right-[3px]" asChild><Link to={`/add?fix=${f.op.id}`}>Fix it</Link></Button>
              <Button size="sm" variant="ghost" className="pointer-coarse:after:-left-[2px]" onClick={async () => { if (await confirm({ title: "Throw this fill-up away?", description: "Its photos are deleted from this device too.", action: "Throw away" })) void store.unpark(f.op.id, true); }}>Discard</Button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function HomePage() {
  const f = useFuel();
  if (f.loading) return <Page className="space-y-3"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></Page>;

  // what fuel costs a month over the past year (a month's own fill-ups say little for a rider who fills up rarely)
  const today = todayISO(), yearAgo = `${+today.slice(0, 4) - 1}${today.slice(4)}`;
  // money is counted in the rider's currency alone: a fill-up paid in another is in no cost figure here, and the line under the figures says so
  const run = running(f.paid.filter((x) => x.date >= yearAgo)) ?? running(f.paid);
  const cost = headline(f.costed);
  const leftOut = f.leftOut(f.done), alone = !leftOut && f.pending.every((x) => x.currency === f.currency); // alone: every fill-up this screen shows is in the rider's currency
  const next = f.next && f.next >= today ? f.next : null;
  // the soonest thing due, from a month before its day
  const due = f.dues[0] && f.dues[0].date <= daysFromNow(DUE_AHEAD_DAYS) ? f.dues[0] : null;
  const budget = f.budget;
  const latest = f.fills.filter((x) => x.status === "done")[0];
  const priceMove = f.facts.priceMove;
  const add = <Button size="lg" className="h-11 gap-2 px-5 text-[15px]" asChild><Link to="/add"><Camera className="size-4.5" /> Add fill-up</Link></Button>;

  return (
    <Page className="space-y-4 md:pt-8">
      <div className="min-w-0 px-1 pb-1">
        {/* with more than one vehicle, the name is the picker */}
        {f.vehicles.filter((v) => !v.deletedAt).length > 1 ? (
          <h1 className="flex min-w-0">
            <VehicleMenu align="start">
              <button type="button" className="relative -mx-1.5 flex min-w-0 items-center gap-1 rounded-lg px-1.5 text-left text-2xl after:absolute after:inset-x-0 after:-inset-y-1.5 font-semibold tracking-tight outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted">
                <span className="truncate">{f.vehicle?.name}</span>
                <ChevronDown className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </VehicleMenu>
          </h1>
        ) : <h1 className="truncate text-2xl font-semibold tracking-tight">{f.vehicle?.name ?? "UnFuel"}</h1>}
        {/*
          One line wherever it fits. A date outside this year carries its year, and on a 320px phone the line then has no room
          ("…next around 12 Jan 20…"): the forecast goes onto a second line. The text can break before its dot and nowhere
          else, and the dot that would begin the second line is drawn left of the line's edge, out of sight: every line starts
          0.45em early, the width of the dot and its space, and the first is indented by as much. In whole pixels: Safari
          rounds an indent down to one, and the first line then stood a third of a pixel left of where it always was.
        */}
        <p className="overflow-hidden text-sm text-muted-foreground">
          <span className="-ml-[round(down,0.45em,1px)] block indent-[round(down,0.45em,1px)]">{(latest ? `Last filled ${day(latest.date)}${next ? ` · next around ${day(next)}` : ""}` : "No fill-ups yet").replace(/ (?!·)/g, "\u00A0")}</span>
        </p>
      </div>

      <Failed />

      {f.pending.length ? (
        <Card className="p-0">
          <div className="flex items-center gap-2 px-4 pt-3 text-sm font-medium"><CloudOff className="size-4 shrink-0 text-muted-foreground" />Not in your figures yet</div>
          <div className="divide-y">{f.pending.map((x) => <FillRow key={x._id} fill={x} />)}</div>
        </Card>
      ) : null}

      {!f.done.length ? (
        <Card>
          <Empty title="Add your first fill-up" action={add}>
            Take a photo of the fuel bill and one of the odometer. That is all it takes to start.
          </Empty>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-3 divide-x rounded-xl bg-card shadow-card" aria-label="Your figures">
            <Stat label={f.headline && !f.headline.exact ? "Mileage (estimate)" : "Mileage"} value={f.headline ? `${f.headline.exact ? "" : "≈ "}${mileage(f.headline, f.unit, f.fuel)}` : "–"} sub={f.headline ? (f.stretches.length === 1 ? "last tank" : `last ${Math.min(5, f.stretches.length)} tanks`) : "next fill-up"} />
            <Stat label="Cost per km" currency={f.currency} alone={alone} subCurrency={latest?.currency} value={cost ? perKm(cost, f.currency) : "–"} sub={latest?.amountMinor && latest.quantityMilli ? `at ${pricePerUnit(latest.amountMinor, latest.quantityMilli, latest.currency, f.fuel)}` : undefined} />
            <Stat label="Per month" currency={f.currency} alone={alone} value={run ? moneyWhole(run.perDayMinor * MONTH_DAYS, f.currency) : "–"} sub={run ? (budget ? `of ${budgetMoney(budget, f.currency)}` : sinceText(run.since, yearAgo)) : f.paid.length ? "next fill-up" : undefined} />
          </section>
          {!f.stretches.length ? <p className="px-1 text-sm text-muted-foreground">One more fill-up with an odometer reading and you will see your mileage.</p> : null}
          {leftOut ? <p className="px-1 text-sm text-muted-foreground">{leftOut}</p> : null}

          {due ? (
            <Link to="/upkeep" className="block rounded-xl outline-none *:transition-colors *:duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 active:*:bg-muted">
              <Card className="flex items-center gap-3 text-sm">
                <Chip icon={CalendarClock} tone={due.date < today ? "bad" : "warn"} />
                <p className="min-w-0 flex-1 break-words"><span className="font-medium">{entryName(due.entry)}</span><span className="text-muted-foreground"> {dueText(due, today)}</span></p>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Card>
            </Link>
          ) : null}
          {f.dip ? (
            <Card className="flex gap-3">
              <Chip icon={f.dip.state === "dip" ? TrendingDown : TrendingUp} tone={f.dip.state === "dip" ? "bad" : "good"} />
              <div className="min-w-0 text-sm">
                <div className="font-medium">{f.dip.state === "dip" ? `Mileage is down ${percent(f.dip.drop)} since ${day(f.dip.since)}` : "Mileage is back to normal"}</div>
                <p className="mt-0.5 text-muted-foreground">
                  {f.dip.state === "dip" ? "The usual causes are low tyre pressure, a clogged air filter, a service that is due, or a change of route." : `It dipped and has recovered since ${day(f.dip.since)}.`}
                </p>
              </div>
            </Card>
          ) : f.low ? (
            <Card className="flex gap-3">
              <Chip icon={TrendingDown} tone="warn" />
              <div className="min-w-0 text-sm">
                <div className="font-medium">Your last tank was {percent(f.low.drop)} below your usual</div>
                <p className="mt-0.5 text-muted-foreground">
                  {mileage(f.low.latest, f.unit, f.fuel)} against {mileage(f.low.base, f.unit, f.fuel)} over the tanks before. One low tank is often short trips or traffic. If the next is low too, check the tyre pressure.
                </p>
              </div>
            </Card>
          ) : null}
          {priceMove ? (
            <Card className="flex items-center gap-3 text-sm">
              <Chip icon={priceMove > 0 ? TrendingUp : TrendingDown} tone={priceMove > 0 ? "warn" : "good"} />
              <p className="min-w-0">
                <span className="font-medium">Fuel is {percent(priceMove)} {priceMove > 0 ? "dearer" : "cheaper"}</span>
                <span className="text-muted-foreground"> than at your fill-up before this one.</span>
              </p>
            </Card>
          ) : null}

          <Card className="p-0">
            <div className="flex items-center justify-between px-4 pt-3">
              <h2 className="text-sm font-medium">Latest fill-ups</h2>
              <Link to="/history" className="relative inline-flex items-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring after:absolute after:-inset-x-3 after:-top-6.5 after:-bottom-0.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground">All <ChevronRight className="size-3.5" /></Link>
            </div>
            <div className="divide-y">{f.fills.filter((x) => x.status === "done").slice(0, 5).map((x) => <FillRow key={x._id} fill={x} />)}</div>
          </Card>
        </>
      )}
    </Page>
  );
}

/**
 * What stays whole of a tile's figure, or of the note under it. Where its sign has letters beside the symbol
 * ("US$0.026", "CA$13", and "0,026 $US" in French: lib/format.ts, lettersApart) the letters give way where the line has
 * no room, as a unit does, and the symbol stays with the number: "$0.026" on a phone, where it read "US$0.0…". They are
 * a row one line high that wraps: upwards where the letters stand in front, so the line that shows is the number's and
 * the letters' is out of sight under it. A screen reader still reads them, in their place. The row is as high as the
 * line it stands in (Stat).
 *
 * Those letters are there to tell the sign from another currency's, so they give way only for a `currency` that is
 * the only one on the screen: Stat names it where every fill-up Home shows is in it (`alone`). With a bill in US
 * dollars on a Canadian account "$0.027" stood over "at $0.89/L" and "1 fill-up in $ is not in the cost figures.":
 * there the sign stays whole, "CA$0.027", and a line with no room for it ends in an ellipsis as it did.
 *
 * A note begins with a word, "at HK$23.00", "of ₩300,000" (leadApart). Beside letters that may give way the word
 * stays, and they give way in the room after it: "of $10,000". With none, the word is what gives way, the same way:
 * "₩300,000", where the note read "of ₩300,00…". What follows the number has gone before either (Stat's line). A note
 * with no word to give (a short amount has room beside it on any phone) is one piece of text, whatever its sign.
 */
function Whole({ figure, currency, note }: { figure: string; currency?: string; note?: boolean }) {
  const [lead, amount] = note ? leadApart(figure) : ["", figure];
  const letters = currency && !(note && !lead) ? lettersApart(amount, currency) : null;
  if (!letters && !lead) return <span className="whitespace-nowrap">{figure}</span>;
  const high = note ? "h-4" : "h-7 sm:h-8";
  const [front, rest, behind] = letters ?? [lead, amount, ""];
  const row = (
    <span className={`${letters && lead ? "flex min-w-0" : "inline-flex max-w-full overflow-hidden align-top"} ${high} ${front ? "flex-wrap-reverse content-end" : "flex-wrap content-start"}`}>
      {/* a note's first word ends in a space */}
      {front ? <span className="whitespace-pre">{front}</span> : null}
      {/* a number too long for the line by itself still ends in an ellipsis */}
      <span className="min-w-0 truncate">{rest}</span>
      {behind ? <span>{behind}</span> : null}
    </span>
  );
  if (!letters || !lead) return row;
  return <span className={`inline-flex ${high} max-w-full overflow-hidden align-top`}><span className="shrink-0 whitespace-pre">{lead}</span>{row}</span>;
}
