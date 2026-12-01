import { useAuthActions, useAuthToken, useConvexAuth as useTokenAuth } from "@convex-dev/auth/react";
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
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center" role="status" aria-busy="true" aria-label={offline ? undefined : "Loading UnFuel"}>
      <div className="motion-safe:animate-pulse"><Logo size={28} /></div>
      {offline ? <p className="max-w-xs text-sm text-muted-foreground">You’re offline, and nothing is saved on this device yet. UnFuel opens once you’re back online.</p> : null}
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
  useLeaveWhenGone(gone, server.isAuthenticated);
  if (server.isAuthenticated) return gone ? "out" : "in";
  if (!token.isLoading && !token.isAuthenticated) return "out";
  if (token.isAuthenticated && offline) return "in";
  return "loading";
}

/** The session a token is for: its subject, which a renewed token keeps and a new sign-in changes. */
function sessionOf(jwt: string | null): string | null {
  try {
    return jwt ? ((JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: string }).sub ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * The account was deleted on another device: this one signs out too. (The device that deleted it does so itself,
 * on More.) Otherwise it keeps the session, and the account's log kept here, until the token runs out or the app
 * is next loaded.
 * Signing out ends, a round trip later, by removing whatever session the browser stores by then. So two checks first:
 * - The rider is on this page (it has the focus). A page behind another can finish late, after the rider has
 *   signed in again in the tab they are in; it signs out once it is the one in use.
 * - The session held is the one the socket was opened with, which is the one the server calls gone. A page frozen
 *   while another tab signed in again is handed the new session without its socket being told.
 */
function useLeaveWhenGone(gone: boolean, authed: boolean) {
  const { signOut } = useAuthActions();
  const held = sessionOf(useAuthToken());
  const [opened, setOpened] = useState<string | null>(null);
  if (!authed && opened) setOpened(null);
  if (authed && !opened && held) setOpened(held);
  useEffect(() => {
    if (!gone) return;
    let asked = false;
    const leave = () => { if (!asked && document.hasFocus() && opened && held === opened) { asked = true; void signOut(); } };
    leave();
    // back in front: either event, as main.tsx listens for both (a browser fires both, so it asks once)
    window.addEventListener("focus", leave);
    document.addEventListener("visibilitychange", leave);
    return () => { window.removeEventListener("focus", leave); document.removeEventListener("visibilitychange", leave); };
  }, [gone, held, opened, signOut]);
}
