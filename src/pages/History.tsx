import { Wrench } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { entryName, KIND_NAMES } from "@convex/lib/upkeep";
import { FillRow } from "@/components/fill/FillRow";
import { Card, Chip, Empty, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { day, km, moneyShort, moneyTotals, monthName, monthShort } from "@/lib/format";
import { useFuel, type Fill, type Fuel } from "@/lib/fuel";
import { cn } from "@/lib/utils";

type Entry = Fuel["upkeep"][number];
type Item = { key: string; date: string; fill?: Fill; entry?: Entry };

/** What a month's complete fill-ups came to, a figure for each currency, the distance ridden, then its upkeep: "₹1,026 · 157 km · ₹1,800 upkeep". */
function totals(list: Item[], distanceM?: number) {
  const up = moneyTotals(list.flatMap((x) => (x.entry ? [x.entry] : [])));
  return [moneyTotals(list.flatMap((x) => (x.fill?.status === "done" ? [x.fill] : []))), distanceM ? km(distanceM) : "", up && `${up} upkeep`].filter(Boolean).join(" · ");
}

/** Every month from the first to the last, the empty ones too, oldest first. */
function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number);
  const [ly, lm] = last.split("-").map(Number);
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/** One upkeep entry among the fill-ups, shaped like a FillRow. It opens Upkeep, where entries are edited. */
function UpkeepRow({ entry }: { entry: Entry }) {
  return (
    <Link to="/upkeep" className="flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
      <Chip icon={Wrench} />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-sm font-medium break-words">{entryName(entry)}</div>
        <div className="truncate text-xs text-muted-foreground">{entry.title ? `${KIND_NAMES[entry.kind]} · ` : ""}{day(entry.date)}{entry.odometerM !== undefined ? ` · ${km(entry.odometerM)}` : ""}</div>
      </div>
      <div className="shrink-0 text-sm font-medium tabular">{entry.amountMinor ? moneyShort(entry.amountMinor, entry.currency) : ""}</div>
    </Link>
  );
}

/**
 * Every fill-up and upkeep entry of the current vehicle, by month, newest first, with each month's totals.
 * Above them a bar for every month, fuel with upkeep on top of it: a tap names the month's totals and goes to its card.
 */
export default function HistoryPage() {
  const f = useFuel();
  const items: Item[] = [
    ...f.fills.map((x) => ({ key: x._id, date: x.date, fill: x })),
    ...f.upkeep.map((x) => ({ key: x._id, date: x.date, entry: x })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map<string, Item[]>();
  for (const x of items) groups.set(x.date.slice(0, 7), [...(groups.get(x.date.slice(0, 7)) ?? []), x]);
  const distance = new Map(f.months.map((m) => [m.month, m.distanceM]));
  const months = items.length ? monthRange(items.at(-1)!.date.slice(0, 7), items[0].date.slice(0, 7)) : [];
  // shortcut: a bar is drawn from what was paid in the rider's own currency only; a month paid in another is short by it
  const paid = (list: Item[], which: "fill" | "entry") => list.reduce((s, x) => {
    const r = x[which];
    return r && r.currency === f.currency && (which === "entry" || x.fill?.status === "done") ? s + (r.amountMinor ?? 0) : s;
  }, 0);
  const bars = months.map((m) => ({ m, fuel: paid(groups.get(m) ?? [], "fill"), up: paid(groups.get(m) ?? [], "entry") }));
  const max = Math.max(1, ...bars.map((b) => b.fuel + b.up));
  const [chosen, setChosen] = useState<string>();
  const picked = chosen && months.includes(chosen) ? chosen : months.at(-1);
  const strip = useRef<HTMLDivElement>(null);
  // the newest month is at the right: the strip opens there
  useLayoutEffect(() => { strip.current?.scrollTo({ left: strip.current.scrollWidth }); }, [months.length]);
  const go = (m: string) => {
    setChosen(m);
    if (groups.has(m)) document.getElementById(`month-${m}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  return (
    <>
      <PageHeader title="History" />
      <Page className="space-y-4">
        {!f.loading && !items.length ? (
          <Empty title="Nothing logged yet" action={<Button asChild><Link to="/add">Add fill-up</Link></Button>}>Each fill-up and upkeep entry you add shows here, by month.</Empty>
        ) : null}
        {months.length > 1 ? (
          <Card className="px-0 pb-3" aria-label="Months">
            {/* not a heading: the month's own card below has it */}
            <div className="flex min-w-0 items-baseline justify-between gap-3 px-4">
              <span className="shrink-0 text-sm font-medium">{picked ? monthName(picked) : ""}</span>
              <span className="min-w-0 text-right text-xs tabular text-muted-foreground" aria-live="polite">{picked && groups.has(picked) ? totals(groups.get(picked)!) : "Nothing logged"}</span>
            </div>
            <div ref={strip} className="mt-3 flex touch-pan-x overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {bars.map(({ m, fuel, up }) => (
                <button key={m} type="button" onClick={() => go(m)} aria-pressed={picked === m} aria-label={`${monthName(m)}${groups.has(m) ? "" : ", nothing logged"}`}
                  className="group flex w-11 shrink-0 flex-col items-center gap-1.5 rounded-md py-1 transition-colors duration-150 hover:bg-muted/60 active:bg-muted">
                  <span className="flex h-24 w-3 flex-col justify-end overflow-hidden rounded-full bg-muted">
                    {up ? <span className="w-full bg-foreground/70" style={{ height: `${(up / max) * 100}%` }} /> : null}
                    {fuel ? <span className={cn("w-full transition-opacity duration-150", picked === m ? "opacity-100" : "opacity-60 group-hover:opacity-90")} style={{ height: `${(fuel / max) * 100}%`, background: "var(--brand)" }} /> : null}
                  </span>
                  {/* January carries its year, "'26": the strip can run across several */}
                  <span aria-hidden className={cn("text-[11px] tabular", picked === m ? "font-medium text-foreground" : "text-muted-foreground")}>{m.endsWith("-01") ? `'${m.slice(2, 4)}` : monthShort(m).slice(0, 1)}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-4 px-4 pt-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: "var(--brand)" }} />Fuel</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-foreground/70" />Upkeep</span>
            </div>
          </Card>
        ) : null}
        {[...groups.entries()].map(([month, list]) => (
          <Card key={month} id={`month-${month}`} className="scroll-mt-16 p-0">
            <div className="flex min-w-0 items-baseline justify-between gap-3 px-4 pt-3">
              <h2 className="shrink-0 text-sm font-medium">{monthName(month)}</h2>
              {/* a total in several currencies can be longer than a phone is wide: it wraps beside the month, which stays whole ("September 2026") */}
              <span className="min-w-0 text-right text-xs tabular text-muted-foreground">{totals(list, distance.get(month))}</span>
            </div>
            <div className="divide-y">{list.map((x) => (x.fill ? <FillRow key={x.key} fill={x.fill} /> : <UpkeepRow key={x.key} entry={x.entry!} />))}</div>
          </Card>
        ))}
      </Page>
    </>
  );
}
