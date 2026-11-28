import { cn } from "@/lib/utils";

/**
 * Unfuel mark: a white drop on a rounded tile in the brand gradient (teal into blue), the same
 * drawing as public/icon.svg.
 */
export function Logo({ className, size = 28, wordmark = true }: { className?: string; size?: number; wordmark?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.12)]">
        <defs>
          <linearGradient id="unfuel-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#14b8a6" />
            <stop offset="1" stopColor="#0369a1" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="112" fill="url(#unfuel-mark)" />
        <path d="M256 104 162.4 246.5A112 112 0 1 0 349.6 246.5z" fill="#fff" />
      </svg>
      {wordmark ? <span className="text-[17px] font-semibold tracking-tight text-foreground">Unfuel</span> : null}
    </span>
  );
}
