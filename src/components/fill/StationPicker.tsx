/**
 * The station field: a search box with a drop-down. The rider's own stations first (they work
 * offline), then fuel stations near the fill-up and, as they type, fuel stations by name, both
 * from Google Maps (convex/places.ts). A station Google does not have can be added by its name.
 *
 * A fill-up that was typed in, or whose photos carried no place, has no location to search around.
 * Then the rider's own position stands in (asked for once the list is open, never before), and
 * failing that the place of their last fill-up that has one, so the names that come back are not
 * from the other side of the world.
 */
import { LocateFixed, MapPin, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { haversineM, lastPlace, searchOrigin, stationAddress, stationName, type Candidate, type LatLng } from "@convex/lib/stations";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useAction, useMutation, useOfflineStatus } from "@/lib/convex";
import { useFocusBack } from "@/lib/focus";
import { errorText } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { currentPosition, locationGranted } from "@/lib/location";
import { play } from "@/lib/sound";

const token = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
const metres = (m?: number) => (m === undefined ? "" : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

export function StationPicker({ value, onChange, at }: { value: string | null; onChange: (id: string | null) => void; at: { lat: number; lng: number } | null }) {
  const { stations, stationById, me, allFills } = useFuel();
  const { connected } = useOfflineStatus();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [nearby, setNearby] = useState<Candidate[] | null>(null);
  const [found, setFound] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  /** The rider's own position, when the fill-up has none: unknown until asked, null once refused or unavailable. */
  const [device, setDevice] = useState<LatLng | null | undefined>(undefined);
  const [locating, setLocating] = useState(false);
  const session = useRef(token());
  const back = useFocusBack(open);
  /** A key opened the list, not a pointer: a click made by Enter or Space counts no presses. */
  const byKey = useRef(false);
  const searchNearby = useAction(api.places.nearby);
  const search = useAction(api.places.search);
  const choose = useAction(api.places.choose);
  const addCustom = useMutation(api.stations.chooseCustom);
  const google = connected && !!me?.places;
  const current = value ? stationById.get(value) : undefined;

  const last = useMemo(() => lastPlace(allFills, (id) => {
    const s = stationById.get(id);
    return s?.lat !== undefined && s.lng !== undefined ? { lat: s.lat, lng: s.lng } : null;
  }), [allFills, stationById]);
  const origin = searchOrigin(at, device ?? null, last);
  /** Where the fill-up or the rider is: what "nearby" and distances are measured from. */
  const lat = origin?.here ? origin.at.lat : undefined, lng = origin?.here ? origin.at.lng : undefined;
  /** The best guess at where they are, which typed searches lean towards. */
  const aroundLat = origin?.at.lat, aroundLng = origin?.at.lng;

  async function locate() {
    setLocating(true);
    const fix = await currentPosition();
    setLocating(false);
    setDevice(fix ? { lat: fix.lat, lng: fix.lng } : null);
    return fix;
  }
  // a rider who has already allowed location is not asked again: their position is used as soon as the list opens
  const unplaced = open && google && !at && device === undefined;
  useEffect(() => {
    if (!unplaced) return;
    let alive = true;
    void locationGranted().then((ok) => { if (ok && alive) void locate(); });
    return () => { alive = false; };
  }, [unplaced]);

  // the rider's own stations, nearest first when it is known where "here" is
  const mine = useMemo(() => {
    const d = (s: (typeof stations)[number]) => (lat !== undefined && lng !== undefined && s.lat !== undefined && s.lng !== undefined ? haversineM({ lat, lng }, { lat: s.lat, lng: s.lng }) : undefined);
    return stations.map((s) => ({ s, m: d(s) })).sort((a, b) => (a.m ?? Infinity) - (b.m ?? Infinity) || stationName(a.s).localeCompare(stationName(b.s)));
  }, [stations, lat, lng]);

  // fuel stations around here, once, when the list opens
  useEffect(() => {
    if (!open || !google || lat === undefined || lng === undefined || nearby !== null) return;
    let alive = true;
    searchNearby({ lat, lng }).then((r) => { if (alive) setNearby(r); }).catch(() => { if (alive) setNearby([]); });
    return () => { alive = false; };
  }, [open, google, lat, lng, nearby, searchNearby]);

  // fuel stations by name, a moment after the rider stops typing
  useEffect(() => {
    const q = text.trim();
    if (!open || !google || q.length < 3) { setFound([]); return; }
    let alive = true;
    const timer = setTimeout(() => {
      // a distance measured from the last fill-up's station would read as one from the rider: leave it out
      search({ text: q, lat: aroundLat, lng: aroundLng, sessionToken: session.current })
        .then((r) => { if (alive) setFound(lat === undefined ? r.map((c) => ({ ...c, distanceM: undefined })) : r); })
        .catch(() => { if (alive) setFound([]); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, google, text, lat, aroundLat, aroundLng, search]);

  const done = (id: string | null) => { onChange(id); setOpen(false); setText(""); };
  async function pickPlace(c: Candidate) {
    setBusy(true);
    try {
      const id = await choose({ placeId: c.placeId, sessionToken: session.current });
      // a selection ends Google's search session: the next search starts a new one
      session.current = token();
      if (id) done(id);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  // a ref, not state: a second tap lands before the first one's render, and would add the station twice
  const adding = useRef(false);
  async function pickCustom() {
    if (adding.current) return;
    adding.current = true;
    try {
      done(await addCustom({ name: text.trim() }));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      adding.current = false;
    }
  }

  const taken = new Set(stations.map((s) => s.placeId).filter(Boolean));
  const fresh = (list: Candidate[]) => list.filter((c) => !taken.has(c.placeId));
  const row = (c: Candidate) => (
    <CommandItem key={c.placeId} value={`g ${c.name} ${c.placeId}`} onSelect={() => void pickPlace(c)} disabled={busy}>
      <MapPin className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{c.name}</span>
        {c.address ? <span className="block truncate text-xs text-muted-foreground">{c.address}</span> : null}
      </span>
      <span className="shrink-0 text-xs tabular text-muted-foreground">{metres(c.distanceM)}</span>
    </CommandItem>
  );

  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        <Button type="button" variant="outline" className="h-9 min-w-0 flex-1 justify-start px-3 font-normal pointer-coarse:after:-right-[3px]" onClick={(e) => { byKey.current = e.detail === 0; play("tock"); setOpen(true); }}>
          <MapPin className="size-4 shrink-0 text-muted-foreground" />
          <span className={current ? "truncate" : "truncate text-muted-foreground"}>{current ? stationName(current) : "Choose the fuel station"}</span>
        </Button>
        {current ? <Button type="button" variant="ghost" size="icon-lg" className="pointer-coarse:after:-left-[2px]" aria-label="Clear the station" onClick={() => onChange(null)}><X /></Button> : null}
      </div>
      <Drawer open={open} onOpenChange={setOpen}>
        {/* vaul leaves focus on the page behind the drawer. It goes in: to the search box when a key opened it, so typing searches at once; else to the drawer itself, which draws nothing and raises no keyboard on a phone */}
        <DrawerContent className="md:mx-auto md:max-w-xl md:rounded-t-xl" onCloseAutoFocus={back}
          onOpenAutoFocus={(e) => { const drawer = e.currentTarget as HTMLElement; (byKey.current ? drawer.querySelector("input") : drawer)?.focus({ preventScroll: true }); }}>
          <DrawerHeader className="py-2">
            <DrawerTitle className="text-sm">Fuel station</DrawerTitle>
            <DrawerDescription className="sr-only">Pick one of your stations, one nearby, or search by name.</DrawerDescription>
          </DrawerHeader>
          {/* cmdk filters by what is typed; the Google rows are already the answer to it, so they always show */}
          <Command shouldFilter={false} label="Fuel station" className="rounded-none bg-transparent">
            <CommandInput value={text} onValueChange={setText} placeholder="Search by name" enterKeyHint="search" />
            <CommandList className="safe-bottom max-h-[60dvh]">
              <CommandEmpty>{google ? "No station by that name" : "Nothing to show"}</CommandEmpty>
              {mine.filter(({ s }) => !text.trim() || stationName(s).toLowerCase().includes(text.trim().toLowerCase())).length ? (
                <CommandGroup heading="Your stations">
                  {mine.filter(({ s }) => !text.trim() || stationName(s).toLowerCase().includes(text.trim().toLowerCase())).map(({ s, m }) => (
                    <CommandItem key={s._id} value={`s ${s._id}`} onSelect={() => done(s._id)}>
                      <MapPin className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{stationName(s)}</span>
                        {stationAddress(s) ? <span className="block truncate text-xs text-muted-foreground">{stationAddress(s)}</span> : null}
                      </span>
                      <span className="shrink-0 text-xs tabular text-muted-foreground">{metres(m)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {!text.trim() && nearby && fresh(nearby).length ? <CommandGroup heading="Nearby">{fresh(nearby).map(row)}</CommandGroup> : null}
              {/* nothing says where the fill-up was, and the rider has not been asked where they are */}
              {google && !at && device === undefined ? (
                <CommandGroup>
                  <CommandItem value="locate" disabled={locating} onSelect={() => void locate().then((fix) => { if (!fix) toast.error("Your location could not be found. Search by name instead."); })}>
                    <LocateFixed className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{locating ? "Finding where you are…" : "Show stations near me"}</span>
                  </CommandItem>
                </CommandGroup>
              ) : null}
              {fresh(found).length ? <CommandGroup heading="Search results">{fresh(found).map(row)}</CommandGroup> : null}
              {text.trim().length >= 2 ? (
                <CommandGroup heading="Not listed?">
                  <CommandItem value="custom" onSelect={() => void pickCustom()}><Plus className="size-4 shrink-0" /><span className="truncate">Use “{text.trim()}”</span></CommandItem>
                </CommandGroup>
              ) : null}
              <p className="px-3 py-3 text-xs text-muted-foreground">
                {google ? `Nearby and search results are from Google Maps${origin && !origin.here ? ", leaning towards where you last filled up" : ""}` : connected ? "Station search is not set up on this server. You can still add a station by name." : "Searching for stations needs a connection. Your own stations are listed."}
              </p>
            </CommandList>
          </Command>
        </DrawerContent>
      </Drawer>
    </>
  );
}
