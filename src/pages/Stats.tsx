/**
 * Charts and facts for the current vehicle, all worked out on the device from its fill-ups
 * (src/lib/fuel.tsx), so they show offline too. Estimates are drawn lighter than exact figures.
 */
import { useEffect, useRef, useState, type ReactElement, type TouchEvent } from "react";
import { Link } from "react-router";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, getNiceTickValues, Rectangle, ReferenceLine, Scatter, XAxis, YAxis, type BarShapeProps } from "recharts";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { currencySymbol } from "@/lib/format";
import { CO2_KG_PER_UNIT, costPerKm, kmPerUnit, milestone, MONTH_DAYS, priceChange, reserve, running, stretchDays, total, years, type Stretch } from "@convex/lib/mileage";
import { currencyDecimals, decimalsError, minorToDecimalString, parseMoney } from "@convex/lib/money";
import { Field } from "@/components/fill/FillForm";
import { RollingNumber } from "@/components/RollingNumber";
import { Card, Empty, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMutation } from "@/lib/convex";
import { axisLabel, budgetMoney, day, dayMonth, errorText, km, mileage, mileageUnit, mileageValue, money, moneyShort, moneyTotals, moneyWhole, monthName, monthShort, monthYear, number, percent, perKm, quantity, todayISO, UNIT } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { play } from "@/lib/sound";

const PERIODS = [{ key: "3m", label: "3 months", months: 3 }, { key: "12m", label: "12 months", months: 12 }, { key: "all", label: "All", months: 0 }] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];

/** The first day of the period that ends today, or "" for everything. */
function since(months: number): string {
  if (!months) return "";
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return todayISO(d);
}

/** Tanks before their days and mileage are worth setting against each other. */
const TANK_LIFE_MIN = 5;

// one colour for every chart here: each draws a single series, and its title says which
const config: ChartConfig = { value: { label: "Value", color: "var(--brand)" } };
const axis = { tickLine: false, axisLine: false } as const;
// charts draw themselves in, unless the device asks for less motion
const draw = { isAnimationActive: !window.matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 300, animationEasing: "ease-out" } as const;
/** A line's colour fading out beneath it. */
const fade = (id: string, color: string) => (
  <defs>
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={color} stopOpacity={0.18} />
      <stop offset="1" stopColor={color} stopOpacity={0} />
    </linearGradient>
  </defs>
);
/**
 * The charts that zoom in on their values (mileage, cost per km, price) put their gridlines on round steps, 1, 2, 2.5 and 5:
 * a label is then short, "0.0026" where the steps Recharts takes by itself gave "0.00255".
 */
const ROUND = "snap125";
/** The longest label an axis over these values carries, in characters. The gridlines are where Recharts will put them: on round steps for a chart that zooms in, from 0 for bars. */
function longest(values: (number | null)[], zoomed: boolean): number {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.max(...getNiceTickValues([zoomed ? Math.min(...v) : 0, Math.max(...v)], 5, true, zoomed ? ROUND : "auto").map((n) => axisLabel(n).length)) : 0;
}
/**
 * The gridlines of a chart of money whose values lie within four steps of each other: five of them, one step apart,
 * around the values. Nothing when the values lie further apart. This is as fine as such an axis gets.
 *
 * A step is the currency's smallest unit (`perUnit` of them make one of the currency). A price is paid in whole fils,
 * cents or yen: one that did not move is drawn as a level line, where the chart used to zoom in on the rounding of what
 * was typed ("0.139905 · 0.13995 · 0.139995" for 140 fils paid three times). A cost per km is a fraction of that unit
 * to begin with, so its step is a tenth of it: on round steps alone a steady rider's axis read "0.0025 · 0.002525".
 * And a step is never finer than the fourth figure of the values: a rupiah price of 10,000 is not drawn to the hundredth
 * of a rupiah, which no label could tell apart ("10k · 10k · 10k").
 */
function levelSteps(values: number[], perUnit: number): number[] | null {
  const top = Math.max(...values);
  if (!(top > 0)) return null;
  const per = Math.min(perUnit, 10 ** (3 - Math.floor(Math.log10(top))));
  // in steps, less what a division leaves behind: 85 fils a litre comes out as 84.99999999999999
  const steps = (value: number) => Math.round(value * per * 1e6) / 1e6;
  const low = Math.floor(steps(Math.min(...values))), high = Math.ceil(steps(top));
  if (high - low > 4) return null;
  const from = Math.max(0, low - Math.floor((4 - (high - low)) / 2));
  return [0, 1, 2, 3, 4].map((i) => (from + i) / per);
}

/** One point of a chart, as the card's headline shows it. */
type Point = { label: string; value: string };

/** Sits where a chart's tooltip would and draws nothing: it tells the card which point the pointer, the finger or the arrow keys are on. */
function Follow({ active, activeIndex, onAt }: { active?: boolean; activeIndex?: string | number | null; onAt: (i: number | null) => void }) {
  const i = active && activeIndex != null ? Number(activeIndex) : null;
  useEffect(() => onAt(i), [i, onAt]);
  return null;
}

/**
 * A finger on a chart is read by how far across it is, and nothing else. Recharts stops listening where a finger leaves
 * the plot area, though one that drifts below the axis or past either end is still sliding. So each move is also given to
 * it as a pointer at the same distance across, level with the middle of the plot and held inside its edges: the headline,
 * the lit bar and the lane or line all follow from that one point. On touchmove, because iOS can cancel a finger's
 * pointer events part way through a slide and keep sending these.
 */
function slide(e: TouchEvent<HTMLElement>) {
  const grid = e.currentTarget.querySelector(".recharts-cartesian-grid");
  const plot = grid?.getBoundingClientRect();
  if (!grid || !plot?.width) return;
  // a pixel in from each edge: Recharts rounds to whole pixels, and a point rounded off the plot would clear the reading
  const clientX = Math.max(plot.left + 1, Math.min(plot.right - 1, e.touches[0].clientX));
  grid.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX, clientY: plot.top + plot.height / 2 }));
}

/**
 * A chart in a card. The figure beside the title is the readout: it shows `value` (the period's own
 * figure) until a pointer, a finger or the arrow keys are on the chart, then rolls to the point they
 * are on, with a quiet tick for each point crossed. Off the chart it goes back; on touch the point stays.
 * The chart puts `follow` in its tooltip, and gets the index of that point to mark it (bars dim the others).
 *
 * The head is one line high whatever it holds, so the chart never moves under the pointer. Where the figure leaves
 * the title no room, the title's tail gives way whole, as a unit does on Home: "Fuel cost" beside "KWD 1.276/month"
 * on a narrow phone, or beside a point being read, where it read "Fuel cost per mo…". The tail is what follows the
 * first " per ", " by " or bracket; a screen reader still reads it. Only a name too long by itself ends in an ellipsis.
 */
function Chart({ title, hint, value, footer, read, children }: { title: string; hint?: string; value?: string; footer?: React.ReactNode; read: (i: number) => Point | undefined; children: (follow: ReactElement, at: number | null) => ReactElement }) {
  const [at, setAt] = useState<number | null>(null);
  const [follow] = useState(() => <Follow onAt={(i) => { setAt(i); if (i !== null) play("tick"); }} />);
  const point = at === null ? undefined : read(at);
  const shown = point?.value ?? value;
  const [, name, tail] = /^(.+?)( (?:per|by) .+| \(.+\))$/.exec(title) ?? [null, title, ""];
  return (
    <Card>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h2 className="h-5 min-w-0 overflow-hidden text-sm font-medium text-ellipsis">
          <span className="whitespace-nowrap">{name}</span>
          {tail ? <><wbr /><span className="whitespace-nowrap">{tail}</span></> : null}
        </h2>
        {shown ? (
          <span className="flex shrink-0 items-baseline gap-1.5 text-sm">
            {point ? <span className="text-xs text-muted-foreground">{point.label}</span> : null}
            <RollingNumber value={shown} className="font-semibold" />
          </span>
        ) : null}
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {/* the chart takes its width from the card and never pushes it wider */}
      <ChartContainer config={config} className="mt-3 h-48 w-full min-w-0 touch-pan-y" onTouchMove={slide}>{children(follow, point ? at : null)}</ChartContainer>
      {footer}
    </Card>
  );
}

/** A bar, lighter while another one is being read. */
const bar = (at: number | null) => (p: BarShapeProps) => <Rectangle {...p} fillOpacity={at === null || at === p.index ? 1 : 0.4} />;

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-end gap-x-3 py-2 text-sm">
      <span className="mr-auto text-muted-foreground">{label}</span>
      <span className="text-right font-medium tabular">{value}</span>
      {/* half the gap: a note belongs to its figure */}
      {sub ? <span className="-ml-1.5 tabular text-muted-foreground">{sub}</span> : null}
    </div>
  );
}

/**
 * The vehicle's monthly fuel budget: one figure, set or cleared. Empty clears it. Mounted while its dialog is open, so the box starts from the budget as it stands.
 * A budget is kept with the currency it was typed in (convex/vehicles.ts). One set in another currency is not this rider's budget for now: the box starts
 * empty, a figure typed takes its place, and saving the box empty leaves it be, so it is there again if the rider goes back to that currency.
 */
function BudgetForm({ onClose }: { onClose: () => void }) {
  const f = useFuel();
  const update = useMutation(api.vehicles.update);
  const [text, setText] = useState(f.budget ? minorToDecimalString(f.budget, f.currency) : "");
  const [busy, setBusy] = useState(false);
  // false once the dialog has closed and taken this form with it: a save that lands after that leaves a dialog opened since alone
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function save() {
    if (!f.vehicle || busy) return; // busy: a second Enter or tap, while it saves or while the dialog fades out
    const budgetMinor = text.trim() ? parseMoney(text, f.currency) : null;
    if (text.trim() && !budgetMinor) return void toast.error(decimalsError(text, f.currency) ?? "That budget does not look right");
    if (!budgetMinor && !f.budget) return onClose(); // nothing to clear
    setBusy(true);
    try {
      await update({ id: f.vehicle._id, budgetMinor, budgetCurrency: f.currency });
      if (mounted.current) onClose(); // stays busy: the form is on its way out, and is mounted anew at the next opening
    } catch (e) {
      setBusy(false);
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Monthly fuel budget</DialogTitle>
        <DialogDescription>What you mean to spend on fuel for {f.vehicle?.name ?? "this vehicle"} in a month. The chart marks it, and counts the months that went over. Leave it empty for no budget.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={`Budget per month (${currencySymbol(f.currency)})`}>
          <Input value={text} inputMode="decimal" autoComplete="off" className="tabular" placeholder="600" onChange={(e) => setText(e.target.value)} aria-label={`Monthly fuel budget in ${currencySymbol(f.currency)}`} />
        </Field>
        <DialogFooter><Button type="submit">Save</Button></DialogFooter>
      </form>
    </>
  );
}

export default function StatsPage() {
  const f = useFuel();
  const [budgeting, setBudgeting] = useState(false);
  // what opens the budget dialog: focus goes back to it when the dialog closes, the page staying where it is
  const budgetButton = useRef<HTMLButtonElement>(null);
  const [period, setPeriod] = useState<PeriodKey>("12m");
  const from = since(PERIODS.find((p) => p.key === period)!.months);
  const list = f.stretches.filter((s) => s.date >= from);
  const fills = f.done.filter((x) => x.date >= from);
  const months = f.months.filter((m) => m.month >= from.slice(0, 7));
  // Money is counted in the rider's currency alone (src/lib/fuel.tsx): of the period's fill-ups and stretches, those paid for in it.
  // A sum prints a figure for each currency instead (moneyTotals), and the line under the facts says what the cost figures left out.
  const paid = f.paid.filter((x) => x.date >= from);
  const costed = f.costed.filter((s) => s.date >= from);
  const one = 10 ** currencyDecimals(f.currency);
  const unit = mileageUnit(f.unit, f.fuel);

  if (!f.loading && !f.done.length) {
    return <><PageHeader title="Stats" /><Empty title="Nothing to chart yet" action={<Button asChild><Link to="/add">Add fill-up</Link></Button>}>Charts appear from your second fill-up.</Empty></>;
  }

  // each stretch with the average of it and the four before, as the headline is worked out
  const points = list.map((s) => {
    const i = f.stretches.indexOf(s);
    const window = f.stretches.slice(Math.max(0, i - 4), i + 1);
    return { label: day(s.date), exact: s.exact ? mileageValue(s, f.unit) : null, estimate: s.exact ? null : mileageValue(s, f.unit), average: mileageValue(total(window)!, f.unit), cost: costPerKm(s) / one, days: stretchDays(s), s };
  });
  const costs = points.filter((p) => p.s.currency === f.currency);
  const prices = [...paid].sort((a, b) => a.date.localeCompare(b.date)).filter((x) => x.quantityMilli > 0).map((x) => ({ label: day(x.date), value: x.amountMinor / (x.quantityMilli / 1000) / one }));
  const monthly = months.map((m) => ({ label: monthShort(m.month), name: monthName(m.month), cost: m.costMinor / one, distance: m.distanceM / 1000 }));
  const run = running(paid);
  const moved = priceChange(paid);
  // the whole record, whatever the period: a year or a milestone is not a thing of the last three months
  const byYear = years(f.done, f.stretches, f.currency);
  const first = f.done[f.done.length - 1]?.date, last = f.done[0]?.date;
  const reach = milestone(f.done, f.stretches);
  const left = f.vehicle?.tankMilli ? reserve(f.done, f.vehicle.tankMilli) : null;
  const budget = f.budget;
  const over = budget ? monthly.filter((m) => m.cost * one > budget).length : 0;
  // costs other than fuel in the period (Upkeep), for what the vehicle costs all in
  const upkeep = f.upkeep.filter((u) => u.date >= from && u.amountMinor);
  const other = upkeep.filter((u) => u.currency === f.currency).reduce((n, u) => n + (u.amountMinor ?? 0), 0);
  const overall = total(list);
  const cost = total(costed);
  const leftOut = f.leftOut(fills, upkeep);
  const litres = fills.reduce((n, x) => n + x.quantityMilli, 0);
  const priceSteps = levelSteps(prices.map((p) => p.value), one), costSteps = levelSteps(costs.map((p) => p.cost), one * 10);
  /** The longest label of a chart of money that zooms in: of its level steps, or of the round steps Recharts will take. */
  const widest = (steps: number[] | null, values: number[]) => (steps ? Math.max(...steps.map((n) => axisLabel(n).length)) : longest(values, true));
  // One width for every axis on the page, so the charts keep their left edges in line. 44px holds a label of five characters
  // ("84.75"), which is all an axis had while its labels were rounded; a longer one ("0.0026", a dinar's cost per km) gets its room.
  const chars = Math.max(
    longest(points.flatMap((p) => [p.exact, p.estimate, p.average]), true), widest(costSteps, costs.map((p) => p.cost)), widest(priceSteps, prices.map((p) => p.value)),
    longest([...monthly.map((m) => m.cost), budget ? budget / one : 0], false), longest(monthly.map((m) => m.distance), false),
  );
  const y = { ...axis, width: Math.max(44, 8 + 7.2 * chars), tickFormatter: axisLabel };
  const zoomed = { ...y, niceTicks: ROUND, domain: ["auto", "auto"] } as const;
  /** The axis of a chart of money that zooms in: its level steps where its values lie that close, round steps otherwise. */
  const zoomedTo = (steps: number[] | null) => (steps ? { ...y, domain: [steps[0], steps[4]] as [number, number], ticks: steps } : zoomed);
  // distance is not money: this chart shows whatever the fill-ups were paid in, under the cost chart or, when that has nothing to draw, in its place
  const distance = monthly.some((m) => m.distance) ? (
    <Chart title="Distance per month" hint="Each tank’s distance spread over the days it lasted." value={overall ? km(overall.distanceM) : undefined} read={(i) => monthly[i] && { label: monthly[i].name, value: km(monthly[i].distance * 1000) }}>
      {(follow, at) => (
      <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="25%" accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" {...axis} tickMargin={8} minTickGap={8} />
        <YAxis {...y} />
        <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={follow} />
        <Bar dataKey="distance" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={28} shape={bar(at)} {...draw} />
      </BarChart>
      )}
    </Chart>
  ) : null;
  const best = [...list].sort((a, b) => kmPerUnit(b) - kmPerUnit(a))[0] as Stretch | undefined;
  const worst = [...list].sort((a, b) => kmPerUnit(a) - kmPerUnit(b))[0] as Stretch | undefined;
  const days = points.map((p) => p.days);

  return (
    <>
      <PageHeader title="Stats" />
      <Page className="space-y-4">
        <ToggleGroup type="single" value={period} onValueChange={(v) => { if (v) { play("tick"); setPeriod(v as PeriodKey); } }} variant="outline" className="w-full" aria-label="Period">
          {PERIODS.map((p) => <ToggleGroupItem key={p.key} value={p.key} className="relative flex-1 after:absolute after:inset-x-0 after:-inset-y-[7px]">{p.label}</ToggleGroupItem>)}
        </ToggleGroup>

        {points.length ? (
          <>
            <Chart title={`Mileage (${unit})`} hint="Each stretch, with the average of the last five as a line. Estimates are the hollow dots." value={overall ? `${overall.exact ? "" : "≈ "}${mileage(overall, f.unit, f.fuel)}` : undefined} read={(i) => points[i] && { label: points[i].label, value: `${points[i].s.exact ? "" : "≈ "}${mileage(points[i].s, f.unit, f.fuel)}` }}>
              {(follow) => (
              <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" {...axis} tickMargin={8} minTickGap={24} />
                <YAxis {...zoomed} />
                <ChartTooltip content={follow} />
                {fade("fade-mileage", "var(--brand)")}
                <Area dataKey="average" type="monotone" stroke="var(--brand)" strokeWidth={2} fill="url(#fade-mileage)" dot={false} activeDot={false} {...draw} />
                <Scatter dataKey="exact" fill="var(--brand)" {...draw} />
                <Scatter dataKey="estimate" fill="var(--background)" stroke="var(--brand)" strokeWidth={1.5} {...draw} />
              </ComposedChart>
              )}
            </Chart>
            {costs.length ? (
              <Chart title="Cost per km" value={cost ? perKm(cost, f.currency) : undefined} read={(i) => costs[i] && { label: costs[i].label, value: perKm(costs[i].s, f.currency) }}>
                {(follow) => (
                <ComposedChart data={costs} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="label" {...axis} tickMargin={8} minTickGap={24} />
                  <YAxis {...zoomedTo(costSteps)} />
                  <ChartTooltip content={follow} />
                  {fade("fade-cost", "var(--brand)")}
                  <Area dataKey="cost" type="monotone" stroke="var(--brand)" strokeWidth={2} fill="url(#fade-cost)" dot={{ r: 2.5, fill: "var(--brand)" }} {...draw} />
                </ComposedChart>
                )}
              </Chart>
            ) : null}
          </>
        ) : (
          <Card className="text-sm text-muted-foreground">Mileage and cost per km appear once two fill-ups in this period have an odometer reading.</Card>
        )}

        {points.length >= TANK_LIFE_MIN ? (
          <Chart title="Mileage by how long a tank lasted" hint="One dot per tank, by the days it took to use. Short trips and long gaps between rides tend to cost mileage." read={(i) => points[i] && { label: `${points[i].days} ${points[i].days === 1 ? "day" : "days"}, to ${points[i].label}`, value: `${points[i].s.exact ? "" : "≈ "}${mileage(points[i].s, f.unit, f.fuel)}` }}>
            {(follow) => (
            <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
              <CartesianGrid vertical={false} />
              {/* whole days: tanks that lasted within a few days of each other get a tick a day, not quarters of one */}
              <XAxis dataKey="days" type="number" {...axis} tickMargin={8} domain={["auto", "auto"]} allowDecimals={false} tickCount={Math.min(5, Math.max(...days) - Math.min(...days) + 1)} tickFormatter={(n: number) => `${n} d`} />
              <YAxis {...zoomed} />
              <ChartTooltip content={follow} />
              <Scatter dataKey="exact" fill="var(--brand)" {...draw} />
              <Scatter dataKey="estimate" fill="var(--background)" stroke="var(--brand)" strokeWidth={1.5} {...draw} />
            </ComposedChart>
            )}
          </Chart>
        ) : null}

        {prices.length > 1 ? (
          <Chart
            title={`Price per ${UNIT[f.fuel]}`}
            hint={moved ? `${percent(moved.move)} ${moved.move > 0 ? "dearer" : "cheaper"} since ${day(moved.since)}: about ${moneyWhole(Math.abs(moved.perUnitMinor) * (litres / fills.length / 1000), f.currency)} ${moved.move > 0 ? "more" : "less"} for your usual ${quantity(litres / fills.length, f.fuel)}.` : undefined}
            value={money(prices[prices.length - 1].value * one, f.currency)}
            read={(i) => prices[i] && { label: prices[i].label, value: money(prices[i].value * one, f.currency) }}
          >
            {(follow) => (
            <ComposedChart data={prices} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" {...axis} tickMargin={8} minTickGap={24} />
              <YAxis {...zoomedTo(priceSteps)} />
              <ChartTooltip content={follow} />
              {fade("fade-price", "var(--brand)")}
              <Area dataKey="value" type="stepAfter" stroke="var(--brand)" strokeWidth={2} fill="url(#fade-price)" dot={false} {...draw} />
            </ComposedChart>
            )}
          </Chart>
        ) : null}

        {monthly.some((m) => m.cost) ? (
          <>
            <Chart
              title="Fuel cost per month"
              hint="Each fill-up spread over the days since the one before, so a month with no fill-up still counts."
              value={run ? `${moneyWhole(run.perDayMinor * MONTH_DAYS, f.currency)}/month` : undefined}
              read={(i) => monthly[i] && { label: monthly[i].name, value: moneyWhole(monthly[i].cost * one, f.currency) }}
              footer={(
                <p className="mt-3 text-xs text-muted-foreground">
                  {budget ? `${over} of ${monthly.length} ${monthly.length === 1 ? "month" : "months"} over your ${budgetMoney(budget, f.currency)} budget, the dashed line. ` : null}
                  <button ref={budgetButton} type="button" className="relative font-medium text-foreground underline underline-offset-2 after:absolute after:-inset-x-2 after:-top-3 after:-bottom-4" onClick={() => setBudgeting(true)}>{budget ? "Change" : "Set a monthly budget"}</button>
                </p>
              )}
            >
              {(follow, at) => (
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="25%" accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" {...axis} tickMargin={8} minTickGap={8} />
                <YAxis {...y} />
                {/* the axis stretches to the budget, so its line is on the chart even when no month came near it */}
                {budget ? <ReferenceLine y={budget / one} stroke="var(--muted-foreground)" strokeDasharray="4 4" ifOverflow="extendDomain" /> : null}
                <ChartTooltip cursor={{ fillOpacity: 0.4 }} content={follow} />
                <Bar dataKey="cost" fill="var(--brand)" radius={[4, 4, 0, 0]} maxBarSize={28} shape={bar(at)} {...draw} />
              </BarChart>
              )}
            </Chart>
            {distance}
          </>
        ) : distance}

        {byYear.length > 1 ? (
          <Card className="py-2">
            <h2 className="pt-2 text-sm font-medium">By year</h2>
            <p className="pb-1 text-xs text-muted-foreground">Distance ridden, what its fuel cost, and the mileage of the tanks finished that year.</p>
            <div className="divide-y">
              {byYear.map((y, i) => (
                <Fact
                  key={y.year}
                  label={`${y.year}${i === 0 && first ? `, from ${dayMonth(first)}` : i === byYear.length - 1 && last ? `, to ${dayMonth(last)}` : ""}`}
                  value={`${km(y.distanceM)}${y.costMinor ? ` · ${moneyWhole(y.costMinor, f.currency)}` : ""}`}
                  sub={y.rate ? mileage(y.rate, f.unit, f.fuel) : undefined}
                />
              ))}
            </div>
          </Card>
        ) : null}

        <Card className="divide-y py-2">
          <Fact label="Spent" value={moneyTotals(fills) || moneyShort(0, f.currency)} sub={`${fills.length} ${fills.length === 1 ? "fill-up" : "fill-ups"}`} />
          <Fact label="Fuel" value={quantity(litres, f.fuel)} />
          {upkeep.length ? <Fact label="Other costs" value={moneyTotals(upkeep)} sub={`${upkeep.length} ${upkeep.length === 1 ? "entry" : "entries"}`} /> : null}
          {/* fuel over the distance it was burnt on, and the other costs over all the distance ridden */}
          {other && cost && overall ? <Fact label="All in, per km" value={perKm(costPerKm(cost) + other / (overall.distanceM / 1000), f.currency)} sub="fuel and other costs" /> : null}
          {overall ? <Fact label="Distance" value={km(overall.distanceM)} /> : null}
          {best && list.length > 1 ? <Fact label="Best tank" value={mileage(best, f.unit, f.fuel)} sub={day(best.date)} /> : null}
          {worst && list.length > 1 ? <Fact label="Worst tank" value={mileage(worst, f.unit, f.fuel)} sub={day(worst.date)} /> : null}
          {f.facts.avgDistanceM ? <Fact label="Between fill-ups" value={km(f.facts.avgDistanceM)} sub={f.facts.avgDays ? (Math.round(f.facts.avgDays) === 1 ? "every day" : `every ${Math.round(f.facts.avgDays)} days`) : undefined} /> : null}
          {f.facts.avgFillMinor ? <Fact label="Usual fill-up" value={moneyShort(f.facts.avgFillMinor, f.currency)} /> : null}
          {f.vehicle?.tankMilli && f.headline ? <Fact label="Range on a full tank" value={`about ${km(kmPerUnit(f.headline) * f.vehicle.tankMilli)}`} /> : null}
          {left !== null ? <Fact label="Left when you refuel" value={`about ${(left / 1000).toFixed(1)} ${UNIT[f.fuel]}`} sub={f.headline ? km(kmPerUnit(f.headline) * left) : undefined} /> : null}
          {reach && reach.date >= todayISO() ? <Fact label={`Reaches ${km(reach.odometerM)}`} value={`around ${monthYear(reach.date)}`} /> : null}
          <Fact label="CO₂ from this fuel" value={`about ${number(Math.round((litres / 1000) * CO2_KG_PER_UNIT[f.fuel]))} kg`} />
        </Card>
        {leftOut ? <p className="px-1 text-xs text-muted-foreground">{leftOut}</p> : null}
        {f.vehicle && !f.vehicle.tankMilli ? (
          <p className="px-1 text-xs text-muted-foreground">
            <Link to={`/vehicles/${f.vehicle._id}`} className="relative rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring font-medium text-foreground underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3.5">Add the tank’s size</Link> to see your range, and how much is left when you refuel.
          </p>
        ) : null}
      </Page>
      {/* the dialog stays mounted, so it fades out as the others do; its form is mounted anew each time it opens */}
      <Dialog open={budgeting} onOpenChange={setBudgeting}>
        <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); budgetButton.current?.focus({ preventScroll: true }); }}><BudgetForm onClose={() => setBudgeting(false)} /></DialogContent>
      </Dialog>
    </>
  );
}
