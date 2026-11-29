import { CloudOff, RefreshCw } from "lucide-react";
import { useOfflineStatus } from "@/lib/convex";
import { cn } from "@/lib/utils";

/** What the queue is doing, in words: nothing when all is synced and online. */
export function useSyncText(): { text: string; offline: boolean } | null {
  const s = useOfflineStatus();
  if (s.offline) return { text: s.pending ? `Offline · ${s.pending} waiting` : "Offline", offline: true };
  if (s.pending) return { text: s.syncing ? `Syncing ${s.pending}…` : `${s.pending} waiting to sync`, offline: false };
  return null;
}

/**
 * A quiet line while offline or syncing, so a rider at a pump with no signal knows nothing is lost. It lives in
 * the fixed chrome (a strip on the phone's tab bar, a row in the desktop sidebar), never in the page's flow:
 * coming and going, it moves nothing.
 */
export function SyncStrip({ className }: { className?: string }) {
  const s = useSyncText();
  if (!s) return null;
  return (
    <div role="status" className={cn("flex items-center justify-center gap-1.5 bg-muted px-3 py-1 text-xs text-muted-foreground md:items-start md:justify-start md:gap-2.5 md:bg-transparent md:px-2.5 md:py-1.5", className)}>
      {s.offline ? <CloudOff className="size-3.5 shrink-0 md:mt-px md:size-4" /> : <RefreshCw className="size-3.5 shrink-0 animate-spin md:mt-px md:size-4" />}
      <span className="min-w-0 truncate tabular md:whitespace-normal">{s.text}{s.offline ? ". Changes are kept on this device." : ""}</span>
    </div>
  );
}
