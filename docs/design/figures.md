# Figures: formatting, RollingNumber, charts

Source: `src/lib/format.ts`, `src/components/RollingNumber.tsx`,
`src/components/ui/chart.tsx`, `src/pages/admin/charts.tsx`. Type sizes for
figures are in [typography.md](typography.md); chart colours in
[colors.md](colors.md).

## Formatting

Every figure and date on screen comes from `src/lib/format.ts`. Never call
`toFixed`, `toLocaleString`, `Intl.NumberFormat` or `Date` formatting in a
component: amounts are stored in minor units and each currency has its own
decimals.

| To show | Use |
| --- | --- |
| an amount in a row | `moneyShort(amountMinor, currency)` |
| an amount as a headline | `moneyWhole(amountMinor, currency)` |
| a date | `day(date)`, `dayLong`, `monthName`, `monthYear` |
| fuel quantity | `quantity(quantityMilli, fuel)` |
| mileage | `mileage(stretch, unit, fuel)` |
| distance | `km(metres)` |
| a change | `percent(ratio)` |
| a caught error | `errorText(e)` |

## RollingNumber

Use for a figure that changes while the rider is reading it: the value
beside a chart's title as a finger moves along the chart. Props: `value`
(already formatted, a string), `className`. The alternative for every figure
that only changes when data changes is plain text with `tabular`.

```tsx
// Correct — src/pages/Stats.tsx:124
<RollingNumber value={shown} className="font-semibold" />

// Incorrect — rolling a figure on page load: nothing the rider did caused it
<RollingNumber value={moneyWhole(total, currency)} />   // in a Home stat
```

## Charts

Rider charts (Stats) use `ChartContainer` from `src/components/ui/chart.tsx`
with Recharts inside. Rules:

- One series, coloured `var(--brand)`, declared in a `ChartConfig`
  (`src/pages/Stats.tsx:41`).
- The container is `h-48 w-full min-w-0 touch-pan-y`, inside a `Card`
  (`src/pages/Stats.tsx:130`). `min-w-0` stops the chart pushing the card
  wider than the phone; `touch-pan-y` lets the page scroll under a finger
  that started on the chart.
- The card's heading carries the current value at its right, as a
  `RollingNumber`. No legend for one series.
- An estimate is a hollow dot (`fill="var(--background)"` with a brand
  stroke); an exact reading is a filled one.

Admin charts are in `src/pages/admin/charts.tsx` (`DayChart`,
`StackedDayBars`, `Columns`, `BarList`, `Heatmap`, `CohortGrid`, `Tile`,
`Legend`). They take colours from `SLOT(i)`. Use them only on the admin page.
