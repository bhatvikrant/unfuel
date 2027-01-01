/** The rider's fuel stations: where they fill up, what it costs there, and how the tanks filled there ran. */
import { ExternalLink, Map as MapIcon, MapPin, Pencil, Trash2 } from "lucide-react";
import { Fragment, useEffect, useState, type ComponentType } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { STATION_MIN_FILLS } from "@convex/lib/mileage";
import { GOOGLE_NAME_TTL_MS, stationAddress, stationAt, stationName, stationOwnName } from "@convex/lib/stations";
import { FillRow } from "@/components/fill/FillRow";
import { useConfirm } from "@/components/ConfirmDialog";
import type { Pin } from "@/components/StationsMapView";
import { Card, Empty, Page, PageHeader, useGoBack, useStillHere } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { isTempId, useAction, useMutation, useOfflineStatus } from "@/lib/convex";
import { useFocusBack } from "@/lib/focus";
import { errorText, mileage, money, percent, UNIT, wordBehind } from "@/lib/format";
import { useFuel, type Station } from "@/lib/fuel";
import { cn } from "@/lib/utils";

/** Google's name is a copy that may only be kept a while: refetch it when a station whose copy is old is shown. */
function useFreshName(s: Station | undefined) {
  const refresh = useAction(api.places.refresh);
  const { connected } = useOfflineStatus();
  const stale = !!s?.placeId && !isTempId(s._id) && Date.now() - (s.googleFetchedAt ?? 0) > GOOGLE_NAME_TTL_MS;
  const id = s?._id;
  useEffect(() => {
    if (stale && connected && id) void refresh({ id }).catch(() => {});
  }, [stale, connected, id, refresh]);
}

function versus(x: number) {
  return `${percent(x)} ${x >= 0 ? "better" : "worse"} than your average`;
}

/** Only stations this vehicle has filled up at: one with no visit has nothing to show. Most visited first: the ones worth comparing. */
function useVisited() {
  const f = useFuel();
  const figures = new Map(f.stationFigures.map((x) => [x.stationId, x]));
  const list = f.stations.filter((s) => figures.get(s._id)?.visits).sort((a, b) => figures.get(b._id)!.visits - figures.get(a._id)!.visits || stationName(a).localeCompare(stationName(b)));
  const placed = list.flatMap((station) => { const at = stationAt(station, f.allFills); return at ? [{ station, at }] : []; });
  return { f, figures, list, placed };
}

export function StationsPage() {
  const { f, figures, list, placed } = useVisited();
  // by oil company, once there are two to set side by side: one station rarely has enough fill-ups, a company does sooner
  const brands = [...f.brandFigures].sort((a, b) => b.visits - a.visits || a.brand.localeCompare(b.brand));
  // a price is of the fill-ups paid in the rider's currency (src/lib/fuel.tsx): the page says which it could not count
  const leftOut = f.leftOut(f.done);
  return (
    <>
      <PageHeader title="Stations" back="/more" right={placed.length ? <Button variant="ghost" size="icon" aria-label="Show on a map" asChild><Link to="/stations/map"><MapIcon className="size-5" /></Link></Button> : null} />
      <Page className="space-y-4">
        {brands.length > 1 ? (
          <Card className="p-0">
            <h2 className="px-4 pt-3 text-sm font-medium">By oil company</h2>
            <div className="divide-y">
              {brands.map((b) => (
                <div key={b.brand} className="flex min-w-0 items-baseline justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{b.brand}</div>
                    {/* a sentence of the app's own goes onto a second line where a narrow phone has no room for it on one: it was cut, "32.8 km/l, 2% worse than your av…" */}
                    <div className="text-xs text-balance text-muted-foreground">{b.rate && b.versus !== null ? `${mileage(b.rate, f.unit, f.fuel)}, ${versus(b.versus)}` : `Mileage shows from ${STATION_MIN_FILLS} fill-ups`}</div>
                  </div>
                  <div className="shrink-0 text-xs tabular text-muted-foreground">{b.visits} {b.visits === 1 ? "fill-up" : "fill-ups"}</div>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
        {!list.length ? (f.stationsReady ? <Empty title="No stations yet">A finished fill-up with a location, or a bill that names the station, adds it here.</Empty> : null) : (
          <Card className="p-0">
            <div className="divide-y">
              {list.map((s) => {
                const fig = figures.get(s._id);
                const against = fig?.versus !== null && fig?.versus !== undefined ? versus(fig.versus) : null;
                return (
                  <Link key={s._id} to={`/stations/${s._id}`} className="flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
                    <span className="chip size-8 text-muted-foreground"><MapPin className="size-4" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{stationName(s)}</div>
                      {/* the app's sentence takes a second line where it must; a name and an address are the rider's or Google's words, of any length, and stay on one */}
                      <div className={cn("text-xs text-muted-foreground", against ? "text-balance" : "truncate")}>{against ?? stationAddress(s) ?? "No address"}</div>
                    </div>
                    <div className="shrink-0 text-right text-xs tabular text-muted-foreground">
                      <div>{fig?.visits} {fig?.visits === 1 ? "visit" : "visits"}</div>
                      {fig?.pricePerUnit ? <div>{money(fig.pricePerUnit, f.currency)}/{UNIT[f.fuel]}</div> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        )}
        <p className="text-xs text-muted-foreground">Figures are for {f.vehicle?.name ?? "the current vehicle"}. Mileage by station is a hint, not proof: a tank mixes fuel from more than one station.</p>
        {leftOut ? <p className="text-xs text-muted-foreground">{leftOut}</p> : null}
      </Page>
    </>
  );
}

/**
 * The same stations on a map. A screen of its own, and nothing of Google's on it: their terms do not allow what comes from
 * Places (stations.googleName, googleAddress) with or near a map that is not theirs. A pin stands where the rider's own phone or
 * photo said the fill-up was, and is named by the rider or the bill.
 */
export function StationsMapPage() {
  const { f, figures, list, placed: here } = useVisited();
  const [View, setView] = useState<ComponentType<{ pins: Pin[]; onFail: () => void }> | null>(null);
  const [failed, setFailed] = useState(false);
  const missing = list.length - here.length;
  const any = here.length > 0;
  // not React.lazy, which keeps a failed download for good: here Try again asks for it again
  useEffect(() => {
    if (!any || failed || View) return;
    let on = true;
    import("@/components/StationsMapView").then((m) => { if (on) setView(() => m.default); }, () => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [any, failed, View]);
  const visits = (s: Station) => figures.get(s._id)!.visits;
  const pins = here.map(({ station: s, at }, i): Pin => {
    const n = visits(s), each = figures.get(s._id)!.pricePerUnit, price = each ? money(each, f.currency) : null;
    return {
      id: s._id, ...at, text: price ?? `${n} ${n === 1 ? "visit" : "visits"}`,
      label: `${stationOwnName(s)}, ${n} ${n === 1 ? "visit" : "visits"}${price ? `, ${price}/${UNIT[f.fuel]} on average` : ""}`,
      most: i === 0 && here.length > 1 && n > visits(here[1].station),
    };
  });
  return (
    <>
      <PageHeader title="Station map" back="/stations" />
      <Page className="space-y-3">
        {!any ? (f.stationsReady ? <Empty title="No stations to place yet">A station is placed by a fill-up added with location on, or by a photo that holds where it was taken.</Empty> : null)
          : failed ? <Empty title="The map could not be loaded" action={<Button onClick={() => setFailed(false)}>Try again</Button>}>It needs a connection. Your stations are still in the list.</Empty>
          : (
            <>
              <Card className="h-[calc(100dvh-var(--tabbar-h)-10.5rem)] min-h-64 p-0 md:h-[calc(100dvh-10.5rem)]">
                {View ? <View pins={pins} onFail={() => setFailed(true)} /> : <Skeleton className="size-full rounded-xl" />}
              </Card>
              <p className="px-1 text-xs text-muted-foreground">
                The average price you paid at each station. Tap one to open it.{pins.some((p) => p.most) ? " The filled pin is where you go most." : ""}
                {missing ? ` ${missing} ${missing === 1 ? "station has" : "stations have"} no location yet.` : ""}
              </p>
            </>
          )}
      </Page>
    </>
  );
}

// The stations whose delete is in flight: Delete station asks nothing more for one until it has failed. Kept outside the page, which can be left and opened again before the answer lands
const deleting = new Set<string>();

export function StationPage() {
  const { id = "" } = useParams();
  const f = useFuel();
  const station = f.stationById.get(id);
  useFreshName(station);
  const rename = useMutation(api.stations.rename);
  // not queued offline (src/offline/specs.ts): it needs a connection, and says so when there is none
  const remove = useMutation(api.stations.remove);
  const confirm = useConfirm();
  const goBack = useGoBack();
  const stillHere = useStillHere();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const back = useFocusBack(editing);
  if (f.loading || (!station && !f.stationsReady)) return <PageHeader title="Station" back="/stations" />;
  if (!station) return <><PageHeader title="Station" back="/stations" /><Empty title="This station is not here" /></>;

  const fig = f.stationFigures.find((x) => x.stationId === id);
  const fills = f.fills.filter((x) => x.stationId === id);
  const address = stationAddress(station);
  const leftOut = f.leftOut(fills.filter((x) => x.status === "done"));
  const price = fig?.pricePerUnit ? `${money(fig.pricePerUnit, f.currency)}/${UNIT[f.fuel]}` : "–";
  // a currency written as a word ("KWD", where rupees have "₹") goes behind its number, as on Home (lib/format.ts, wordBehind)
  const parts = wordBehind(price, f.currency);
  const maps = station.placeId
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stationName(station))}&query_place_id=${station.placeId}`
    : station.lat !== undefined && station.lng !== undefined ? `https://www.google.com/maps/search/?api=1&query=${station.lat},${station.lng}` : null;

  async function save() {
    try {
      await rename({ id: station!._id as Id<"stations">, name });
      setEditing(false);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  /** The station goes; its fill-ups stay, with no station. Counted across every vehicle, not only the one on screen. */
  async function del() {
    const n = f.allFills.filter((x) => x.stationId === id).length;
    if (deleting.has(id) || !(await confirm({ title: `Delete ${stationName(station!)}?`, description: n ? `Its ${n} ${n === 1 ? "fill-up stays" : "fill-ups stay"}, with no station.` : undefined, action: "Delete" }))) return;
    deleting.add(id);
    try {
      await remove({ id: station!._id as Id<"stations"> });
      if (stillHere()) goBack("/stations");
    } catch (e) {
      deleting.delete(id); // only when it fails: once it lands the station is gone for good
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <PageHeader title="Station" back="/stations" right={<>
        <Button variant="ghost" size="icon" className="pointer-coarse:after:-right-0.5" aria-label="Rename station" onClick={() => { setName(station.customName ?? ""); setEditing(true); }}><Pencil className="size-4" /></Button>
        <Button variant="ghost" size="icon" className="pointer-coarse:after:-left-px" aria-label="Delete station" onClick={() => void del()}><Trash2 className="size-4" /></Button>
      </>} />
      <Page className="space-y-4">
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight break-words">{stationName(station)}</h2>
          {address ? <p className="text-sm text-muted-foreground break-words">{address}</p> : null}
          {station.googleName && !station.customName ? <p className="text-xs text-muted-foreground">Name and address from Google Maps{station.billName ? `. On your bill: ${station.billName}.` : "."}</p> : null}
          {maps ? <Button variant="outline" size="sm" asChild><a href={maps} target="_blank" rel="noreferrer"><ExternalLink />Open in Maps</a></Button> : null}
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <Card><div className="text-xs text-muted-foreground">Visits</div><div className="mt-1 text-xl font-semibold tabular">{fig?.visits ?? fills.length}</div></Card>
          <Card>
            <div className="text-xs text-muted-foreground">Average price</div>
            {parts ? (
              // drawn as Home's figures are (Home.tsx, Stat): the number whole, the code and the unit small after it, each wrapping out of sight where half a narrow phone has no room for it. With the code in front, the price read "KWD 0.0…"
              <div className="mt-1 h-7 overflow-hidden text-xl font-semibold text-ellipsis tabular">
                <span className="whitespace-nowrap">{parts[0]}</span>
                {parts.slice(1).map((unit) => <Fragment key={unit}><wbr /><span className="text-xs font-medium whitespace-nowrap text-muted-foreground">{unit}</span></Fragment>)}
              </div>
            ) : <div className="mt-1 truncate text-xl font-semibold tabular">{price}</div>}
          </Card>
        </div>
        <Card className="text-sm">
          {fig?.rate && fig.versus !== null ? (
            <><span className="font-medium">{mileage(fig.rate, f.unit, f.fuel)} on tanks filled here, </span><span className="text-muted-foreground">{versus(fig.versus)}. A hint, not proof: a tank mixes fuel from more than one station.</span></>
          ) : <span className="text-muted-foreground">Mileage for this station shows from {STATION_MIN_FILLS} fill-ups here with odometer readings.</span>}
        </Card>
        {leftOut ? <p className="px-1 text-xs text-muted-foreground">{leftOut}</p> : null}
        {fills.length ? <Card className="p-0"><h2 className="px-4 pt-3 text-sm font-medium">Fill-ups here</h2><div className="divide-y">{fills.map((x) => <FillRow key={x._id} fill={x} />)}</div></Card> : null}
      </Page>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent onCloseAutoFocus={back}>
          <DialogHeader>
            <DialogTitle>Rename station</DialogTitle>
            <DialogDescription>Your own name for it, on every fill-up here. Leave it empty to go back to the name from Google Maps or the bill.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} enterKeyHint="done" placeholder={stationName({ ...station, customName: undefined })} aria-label="Station name" />
            <DialogFooter><Button type="submit">Save</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
