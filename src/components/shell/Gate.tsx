import { useConvexAuth as useTokenAuth } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { useEffect, useState } from "react";
import { useOfflineStatus } from "@/offline/context";
import { Logo } from "./Logo";

export function FullPageLoader() {
  // No network and nothing kept on this device to show: say so, instead of pulsing until the network is back.
  // Not at once: with data kept here, this screen is up only for the moment it takes to read it.
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const check = () => setOffline(!navigator.onLine);
    const timer = setTimeout(check, 2000);
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => { clearTimeout(timer); window.removeEventListener("online", check); window.removeEventListener("offline", check); };
  }, []);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center" role="status" aria-busy="true" aria-label={offline ? undefined : "Loading Unfuel"}>
      <div className="motion-safe:animate-pulse"><Logo size={28} /></div>
      {offline ? <p className="max-w-xs text-sm text-muted-foreground">You’re offline, and nothing is saved on this device yet. Unfuel opens once you’re back online.</p> : null}
    </div>
  );
}

/**
 * Two views of "signed in": the token stored on this device, and the server having accepted it.
 * Online we wait for the server. Offline the stored token is all there is, so it decides; if it
 * turns out to be stale, the refresh on reconnect fails, the token is cleared and the app shows the
 * landing page. (UnSplit's rule.)
 */
export function useAuthDecision(): "loading" | "in" | "out" {
  const token = useTokenAuth();
  const server = useConvexAuth();
  const { offline } = useOfflineStatus();
  if (server.isAuthenticated) return "in";
  if (!token.isLoading && !token.isAuthenticated) return "out";
  if (token.isAuthenticated && offline) return "in";
  return "loading";
}
