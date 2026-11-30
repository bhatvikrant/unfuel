import { useConvexAuth as useTokenAuth } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@convex/_generated/api";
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
 * A deleted account's token is still accepted until it expires, while the server answers users.me
 * with null and refuses every other read: that null is "out", before the shell's reads can throw.
 */
export function useAuthDecision(): "loading" | "in" | "out" {
  const token = useTokenAuth();
  const server = useConvexAuth();
  const { offline } = useOfflineStatus();
  // convex/react's own useQuery: the server's word, not the last answer the offline layer keeps
  const gone = useQuery(api.users.me, server.isAuthenticated ? {} : "skip") === null;
  if (server.isAuthenticated) return gone ? "out" : "in";
  if (!token.isLoading && !token.isAuthenticated) return "out";
  if (token.isAuthenticated && offline) return "in";
  return "loading";
}
