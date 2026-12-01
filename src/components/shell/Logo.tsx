import { cn } from "@/lib/utils";

/**
 * UnFuel mark: an amber drop on an ink tile, the same drawing as public/icon.svg. The tile follows
 * the theme (--logo-tile: ink on paper, a lifted grey on the dark page); the drop is the same amber on both.
 */
export function Logo({ className, size = 24, wordmark = true }: { className?: string; size?: number; wordmark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="shrink-0">
        <rect width="512" height="512" rx="112" fill="var(--logo-tile)" />
        <path d="M256 104 162.4 246.5A112 112 0 1 0 349.6 246.5z" fill="#f79133" />
      </svg>
      {wordmark ? <span className="text-[15px] font-semibold tracking-tight text-foreground">UnFuel</span> : null}
    </span>
  );
}
