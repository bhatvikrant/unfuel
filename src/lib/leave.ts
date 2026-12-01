/**
 * Signing out, always asked about first, as UnMoney and UnSplit ask: plainly when nothing is lost, and as the destructive question
 * when changes made on this device have not reached the server, since those are deleted with the session.
 */
import { useAuthActions } from "@convex-dev/auth/react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useOffline } from "@/lib/convex";
import { useFuel } from "@/lib/fuel";

export function useLeave() {
  const { signOut } = useAuthActions();
  const { store } = useOffline();
  const confirm = useConfirm();
  const email = useFuel().me?.email;
  return async () => {
    const waiting = await store.pendingOnDisk();
    const kept = store.failed.length;
    const ok = await confirm(waiting + kept
      ? { title: "Sign out and lose what has not synced?", description: `${waiting + kept} ${waiting + kept === 1 ? "change has" : "changes have"} not reached the server yet, with any photos. Signing out deletes them from this device.`, action: "Sign out anyway" }
      : { title: "Sign out?", description: `Your fill-ups stay safe on the server. This device forgets them until you sign in${email ? ` as ${email}` : ""} again.`, action: "Sign out", destructive: false });
    if (!ok) return;
    await signOut();
  };
}
