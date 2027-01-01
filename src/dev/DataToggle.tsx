/** Dev only (mounted in main.tsx under import.meta.env.DEV): flips the screens between the account's own data and the fixtures in worstCase.ts. Chrome, not design: plain on purpose. On the tab bar's level, so a dialog or a full-screen step covers it, and not the other way round. */
import { cn } from "@/lib/utils";
import { MODES, setDataMode, useDataMode } from "./worstCase";

export function DataToggle() {
  const mode = useDataMode();
  return (
    <div role="radiogroup" aria-label="Data" className="fixed bottom-[calc(var(--tabbar-h)+0.5rem)] left-1/2 z-40 flex -translate-x-1/2 gap-0.5 rounded-full bg-muted p-0.5 font-[system-ui] text-[11px] whitespace-nowrap shadow-card md:bottom-3">
      {MODES.map(([key, label]) => (
        <button key={key} type="button" role="radio" aria-checked={mode === key} onClick={() => setDataMode(key)}
          className={cn("rounded-full px-2.5 py-1", mode === key ? "bg-background text-foreground shadow-card" : "text-muted-foreground")}>{label}</button>
      ))}
    </div>
  );
}
