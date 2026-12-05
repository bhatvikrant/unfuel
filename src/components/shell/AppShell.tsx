import { BarChart3, ChevronsUpDown, History, Home, MapPin, MoreHorizontal, Plus, ShieldCheck, Truck, Wrench } from "lucide-react";
import { useQuery as useServerQuery } from "convex/react";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { api } from "@convex/_generated/api";
import { NavLink, Outlet, ScrollRestoration, useLocation, useOutletContext } from "react-router";
import { useOfflineStatus } from "@/lib/convex";
import { FuelProvider, useFuel } from "@/lib/fuel";
import { deviceCurrency } from "@/lib/firstCurrency";
import { applyTheme, storedTheme } from "@/lib/theme";
import { useUsage } from "@/lib/usage";
import { CurrencyAsk } from "@/components/CurrencyAsk";
import { Button } from "@/components/ui/button";
import { PaintDot, VehicleMenu } from "@/components/vehicle/VehicleMenu";
import { cn } from "@/lib/utils";
import { VehicleFlow } from "@/pages/VehicleFlow";
import { FullPageLoader, useAuthDecision } from "./Gate";
import { Logo } from "./Logo";
import { SyncStrip } from "./SyncStatus";

const tabs = [
  { to: "/", icon: Home, label: "Home" },
  { to: "/history", icon: History, label: "History" },
  { to: "/stats", icon: BarChart3, label: "Stats" },
  { to: "/more", icon: MoreHorizontal, label: "More" },
];
/** The desktop sidebar's second group: pages a phone reaches from More. Listed here, they light up themselves, so the sidebar's More is lit only on its own page. */
const shortcuts = [
  { to: "/stations", icon: MapPin, label: "Stations" },
  { to: "/vehicles", icon: Truck, label: "Vehicles" },
  { to: "/upkeep", icon: Wrench, label: "Upkeep" },
];

const under = (pathname: string, pages: string[]) => pages.some((p) => pathname === p || pathname.startsWith(`${p}/`));
/** The tab a page is reached from. */
function isActive(pathname: string, to: string) {
  if (to === "/") return pathname === "/";
  if (to === "/history") return under(pathname, ["/history", "/fill"]);
  if (to === "/more") return under(pathname, ["/more", "/stations", "/vehicles", "/upkeep", "/admin"]);
  return under(pathname, [to]);
}

function Shell() {
  const { pathname } = useLocation();
  const fuel = useFuel();
  useUsage();

  // screens with a header name themselves (PageHeader); Home has none
  useEffect(() => { if (pathname === "/") document.title = "UnFuel"; }, [pathname]);

  // The rider's theme and style, once their settings are known (the device's last theme painted before
  // that): set before the paint, so the first screen is never seen in the stock look. Signing out puts
  // the stock look back for the landing page.
  const { theme, accent, tint, pattern, corners, trueBlack } = fuel.settings ?? {};
  useLayoutEffect(() => {
    if (!theme) return;
    applyTheme(theme, { accent, tint, pattern, corners, trueBlack });
    return () => applyTheme(storedTheme(), {});
  }, [theme, accent, tint, pattern, corners, trueBlack]);

  // Every figure belongs to a vehicle, so an account with none that has been set up (new, or still on the
  // "My vehicle" it used to be handed) is asked for one before anything else. Held open until the rider
  // leaves it, so saving the vehicle does not pull the last screen out from under them.
  // It ends on the currency for an account nobody has asked yet (lib/firstCurrency.ts, currencyOpen), so it waits until that is known.
  // "None" is the server's word, or with no connection what this device kept: a copy kept from before the vehicle was added
  // on another device would ask for it again. (convex/react's own useQuery, as in Gate.tsx: not the answer the device keeps.)
  // A vehicle that arrives from another device while the steps are open ends them there (pages/VehicleFlow.tsx).
  const [welcome, setWelcome] = useState(false);
  const ready = !fuel.loading && fuel.currencyOpen !== undefined;
  const none = !fuel.hasVehicle;
  const told = useServerQuery(api.vehicles.list) !== undefined;
  const { offline } = useOfflineStatus();
  if (ready && !welcome && none && (told || offline)) setWelcome(true);
  const [guess] = useState(deviceCurrency);
  if (!ready) return <FullPageLoader />;
  if (welcome) return <VehicleFlow first vehicle={fuel.vehicle ?? undefined} onClose={() => setWelcome(false)} />;
  // no vehicle kept here, and the server still to say whether the account has one
  if (none) return <FullPageLoader />;
  // An account from before the question existed, with its vehicle but no amount yet, is asked once: on a device that points
  // to another currency than the rupees it was handed. One whose device agrees, or says nothing, is left as it is.
  if (fuel.currencyOpen && guess && guess !== fuel.currency) return <CurrencyAsk guess={guess} />;

  const several = fuel.vehicles.filter((v) => !v.deletedAt).length > 1;
  // the add-a-vehicle flow (pages/VehicleFlow.tsx) covers the whole screen: what is under it takes no focus
  const covered = pathname.startsWith("/vehicles/");
  // weight never changes with state (the label would shift): colour and the tint say which page is open
  const link = (active: boolean) => cn("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors duration-150", active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground");
  return (
    <div className="page-pattern safe-x flex min-h-dvh bg-background">
      <a href="#main" inert={covered} className="sr-only outline-none focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-ring">Skip to content</a>
      {/* its own paper, so a page pattern stops at the sidebar */}
      <aside inert={covered} className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col self-start border-r bg-background px-3 py-4 md:flex">
        <div className="px-2.5 pb-5"><Logo /></div>
        <Button asChild className="tank isolate mb-4 h-9 justify-start gap-2.5 px-2.5"><NavLink to="/add"><span className="tank-fill" /><Plus className="size-4" /> Add fill-up</NavLink></Button>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} className={link(t.to === "/more" ? under(pathname, ["/more"]) : isActive(pathname, t.to))}>
              <t.icon className="size-4" />
              <span className="min-w-0 truncate">{t.label}</span>
              {t.to === "/" && fuel.pending.length ? <span className="ml-auto text-xs tabular text-muted-foreground" aria-label={`${fuel.pending.length} fill-ups waiting`}>{fuel.pending.length}</span> : null}
            </NavLink>
          ))}
          <div className="mt-5 px-2.5 pb-1 text-xs text-muted-foreground">Shortcuts</div>
          {shortcuts.map((t) => (
            <NavLink key={t.to} to={t.to} className={link(under(pathname, [t.to]))}><t.icon className="size-4" />{t.label}</NavLink>
          ))}
          {fuel.me?.superadmin ? <NavLink to="/admin" className={link(under(pathname, ["/admin"]))}><ShieldCheck className="size-4" />Superadmin</NavLink> : null}
        </nav>
        {/* which vehicle the screens are showing: a picker when there is a choice, else the way to the vehicle's page */}
        <div className="mt-auto flex flex-col gap-0.5">
        <SyncStrip />
        {several ? (
          <VehicleMenu side="top" align="start">
            <button type="button" className={cn(link(false), "w-full min-w-0 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50")}>
              <span className="flex size-4 shrink-0 items-center justify-center"><PaintDot color={fuel.vehicle?.color} /></span>
              <span className="min-w-0 flex-1 truncate">{fuel.vehicle?.name}</span>
              <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
            </button>
          </VehicleMenu>
        ) : (
          <NavLink to="/vehicles" className={cn(link(false), "min-w-0")}>
            <span className="flex size-4 shrink-0 items-center justify-center"><PaintDot color={fuel.vehicle?.color} /></span>
            <span className="min-w-0 truncate">{fuel.vehicle?.name}</span>
          </NavLink>
        )}
        </div>
      </aside>
      {/* room below the last row for the tab bar on a phone */}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 pb-[calc(var(--tabbar-h)+1.5rem)] outline-none md:pb-6">
        <Outlet />
      </main>
      <nav aria-label="Tabs" inert={covered} className="safe-bottom safe-x fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 backdrop-blur-md md:hidden">
        {/* on the bar, which is fixed: the page under it does not move when this comes and goes */}
        <SyncStrip />
        <div className="grid h-14 grid-cols-5">
          {tabs.slice(0, 2).map((t) => <Tab key={t.to} {...t} active={isActive(pathname, t.to)} badge={t.to === "/" ? fuel.pending.length : 0} />)}
          <NavLink to="/add" aria-label="Add fill-up" className="tank group flex items-center justify-center text-primary-foreground">
            <span className="relative isolate flex size-11 items-center justify-center rounded-full bg-primary transition-[scale,color] duration-150 ease-out-quint group-active:scale-[0.97]"><span className="tank-fill" /><Plus className="size-5" /></span>
          </NavLink>
          {tabs.slice(2).map((t) => <Tab key={t.to} {...t} active={isActive(pathname, t.to)} badge={0} />)}
        </div>
      </nav>
      <Drawn />
    </div>
  );
}

/** What Frame hands the pages under it: who the app takes the rider for, and a way for the shell to say its pages are on screen. */
type Framed = { state: ReturnType<typeof useAuthDecision>; drawn: (drawn: boolean) => void };
export const useFramed = () => useOutletContext<Framed>();

/** Rendered with the shell's pages: tells Frame whether they are on screen. */
function Drawn() {
  const { drawn } = useFramed();
  useLayoutEffect(() => { drawn(true); return () => drawn(false); }, [drawn]);
  return null;
}

/**
 * Back to a long list lands where it was left; a new page starts at the top. One rule for the shell and for
 * Privacy opened from it, a page outside the shell, held above both: Privacy opened from More starts at its top,
 * and Back returns More to its place. Signed out, a page's place is the browser's to keep, as it was. So it is on
 * Privacy opened by its address: React Router keeps every load's first page under one key ("default"), and would
 * open it where the last one was left.
 * The rule needs to know who is signed in, so the app's one answer to that is asked here and handed to Root:
 * asked in both, whatever the asking does would be done twice.
 */
export function Frame() {
  const { pathname, key } = useLocation();
  const state = useAuthDecision();
  const signedIn = state === "in";
  const [drawn, setDrawn] = useState(false);
  const [was, setWas] = useState(false);
  // It starts when the shell's pages are drawn, as it did, or on Privacy after a reload there: a reload restores a
  // page's place once, when the rule starts, and the page has to be on screen. Once on it is kept, from the shell
  // to Privacy and back, and on Privacy while the app waits for the server's word again: made anew, it sends the
  // page to its top and takes the places stored at the last reload over the ones kept since.
  const on = pathname === "/privacy" ? key !== "default" && (was || signedIn) : signedIn && (was || drawn);
  if (on !== was) setWas(on);
  const framed = useMemo<Framed>(() => ({ state, drawn: setDrawn }), [state]);
  return <><Outlet context={framed} />{on ? <ScrollRestoration /> : null}</>;
}

function Tab({ to, icon: Icon, label, active, badge }: { to: string; icon: typeof Home; label: string; active: boolean; badge: number }) {
  return (
    <NavLink to={to} className={cn("flex min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150", active ? "text-foreground" : "text-muted-foreground")}>
      <span className="relative">
        <Icon className="size-5" strokeWidth={1.8} />
        {badge ? <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-medium text-primary-foreground tabular" aria-label={`${badge} fill-ups waiting`}>{badge > 99 ? "99+" : badge}</span> : null}
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </NavLink>
  );
}

export default function AppShell() {
  return <FuelProvider><Shell /></FuelProvider>;
}
