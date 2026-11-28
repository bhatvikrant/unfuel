/** Signing out, asked about first when it would lose something: changes made on this device that have not reached the server are deleted with the session. */
import { useAuthActions } from "@convex-dev/auth/react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useOffline } from "@/lib/convex";

export function useLeave() {
  const { signOut } = useAuthActions();
  const { store } = useOffline();
  const confirm = useConfirm();
  return async () => {
    const waiting = await store.pendingOnDisk();
    const kept = store.failed.length;
    if (waiting + kept && !(await confirm({ title: "Sign out and lose what has not synced?", description: `${waiting + kept} ${waiting + kept === 1 ? "change has" : "changes have"} not reached the server yet, with any photos. Signing out deletes them from this device.`, action: "Sign out anyway" }))) return;
    await signOut();
  };
}
