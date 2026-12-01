import { Link } from "react-router";
import { FillRow } from "@/components/fill/FillRow";
import { Card, Empty, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { km, monthName, moneyTotals } from "@/lib/format";
import { useFuel } from "@/lib/fuel";

/** Every fill-up of the current vehicle, by month, newest first, with each month's totals: what its complete fill-ups came to, a figure for each currency they were paid in, and the distance ridden. */
export default function HistoryPage() {
  const f = useFuel();
  const groups = new Map<string, typeof f.fills>();
  for (const x of f.fills) groups.set(x.date.slice(0, 7), [...(groups.get(x.date.slice(0, 7)) ?? []), x]);
  const distance = new Map(f.months.map((m) => [m.month, m.distanceM]));
  return (
    <>
      <PageHeader title="History" />
      <Page className="space-y-4">
        {!f.loading && !f.fills.length ? (
          <Empty title="No fill-ups yet" action={<Button asChild><Link to="/add">Add fill-up</Link></Button>}>Each fill-up you add shows here, by month.</Empty>
        ) : null}
        {[...groups.entries()].map(([month, list]) => {
          const total = [moneyTotals(list.filter((x) => x.status === "done")), distance.get(month) ? km(distance.get(month)!) : ""].filter(Boolean).join(" · ");
          return (
            <Card key={month} className="p-0">
              <div className="flex min-w-0 items-baseline justify-between gap-3 px-4 pt-3">
                <h2 className="truncate text-sm font-medium">{monthName(month)}</h2>
                {/* a total in several currencies can be longer than a phone is wide: past most of the line it wraps, and the month keeps the rest */}
                <span className="max-w-[70%] shrink-0 text-right text-xs tabular text-muted-foreground">{total}</span>
              </div>
              <div className="divide-y">{list.map((x) => <FillRow key={x._id} fill={x} />)}</div>
            </Card>
          );
        })}
      </Page>
    </>
  );
}
