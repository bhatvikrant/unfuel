import { lazy, Suspense, useLayoutEffect, type ReactNode } from "react";
import { createBrowserRouter, Navigate, useLocation, useRouteError } from "react-router";
import { isSuperadmin } from "@convex/lib/admin";
import AppShell, { Frame, useFramed } from "@/components/shell/AppShell";
import { FullPageLoader } from "@/components/shell/Gate";
import { Empty } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { useFuel } from "@/lib/fuel";
import AddPage from "@/pages/Add";
import FillPage from "@/pages/FillPage";
import HistoryPage from "@/pages/History";
import HomePage from "@/pages/Home";
import Landing from "@/pages/Landing";
import MorePage from "@/pages/More";
import PreferencesPage from "@/pages/Preferences";
import Privacy from "@/pages/Privacy";
import { StationPage, StationsMapPage, StationsPage } from "@/pages/Stations";
import StylePage from "@/pages/Style";
import UnMoneyPage from "@/pages/UnMoney";
import VehicleFlowPage from "@/pages/VehicleFlow";
import VehiclesPage from "@/pages/Vehicles";

import UpkeepPage from "@/pages/Upkeep";

// Charts (Recharts) load with the screen that draws them, not with the first paint.
const StatsPage = lazy(() => import("@/pages/Stats"));
// Its own chunk (AdminPage-*.js), left out of the service worker's precache (vite.config.ts): only the superadmin ever downloads it.
const AdminPage = lazy(() => import("@/pages/admin/AdminPage"));

const screen = (node: ReactNode) => <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>}>{node}</Suspense>;

/** Signed out, "/" is the landing page and everything else leads to it. Signed in, the app. */
function Root() {
  const { state } = useFramed();
  const { pathname } = useLocation();
  // The shell's <ScrollRestoration /> goes with the shell: without this the landing page can keep the place of the page it follows (More, scrolled to its last row).
  useLayoutEffect(() => { if (state === "out" && pathname !== "/") window.scrollTo(0, 0); }, [state, pathname]);
  if (state === "loading") return <FullPageLoader />;
  if (state === "out") return pathname === "/" ? <Landing /> : <Navigate to="/" replace />;
  return <AppShell />;
}

/** The server answers only the superadmin too (convex/admin.ts); here it keeps everyone else from fetching the page's code. */
function AdminOnly() {
  const { me, loading } = useFuel();
  if (loading) return null;
  return isSuperadmin(me?.email) ? screen(<AdminPage />) : <Navigate to="/" replace />;
}

function NotFound() {
  return <Empty title="There is nothing at this address" action={<Button asChild><a href="/">Go home</a></Button>} />;
}

function RouteError() {
  const error = useRouteError();
  if (import.meta.env.DEV) console.error(error);
  return <Empty title="This screen could not be shown" action={<Button onClick={() => window.location.assign("/")}>Go home</Button>}>Your changes on this device are kept. Going home usually fixes it.</Empty>;
}

export const router = createBrowserRouter([{ element: <Frame />, errorElement: <RouteError />, children: [
  { path: "/privacy", element: <Privacy /> },
  {
    element: <Root />,
    errorElement: <RouteError />,
    children: [
      {
        // A page that throws shows this inside the shell instead of react-router's bare error screen.
        errorElement: <RouteError />,
        children: [
          { path: "/", element: <HomePage /> },
          { path: "/add", element: <AddPage /> },
          { path: "/history", element: <HistoryPage /> },
          { path: "/fill/:id", element: <FillPage /> },
          { path: "/stats", element: screen(<StatsPage />) },
          { path: "/stations", element: <StationsPage /> },
          { path: "/stations/map", element: <StationsMapPage /> },
          { path: "/stations/:id", element: <StationPage /> },
          { path: "/upkeep", element: <UpkeepPage /> },
          { path: "/vehicles", element: <VehiclesPage /> },
          { path: "/vehicles/new", element: <VehicleFlowPage /> },
          { path: "/vehicles/:id", element: <VehicleFlowPage /> },
          { path: "/more", element: <MorePage /> },
          { path: "/more/preferences", element: <PreferencesPage /> },
          { path: "/more/style", element: <StylePage /> },
          { path: "/more/unmoney", element: <UnMoneyPage /> },
          { path: "/admin", element: <AdminOnly /> },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
] }]);
