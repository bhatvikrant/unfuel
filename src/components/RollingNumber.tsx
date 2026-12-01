import { cn } from "@/lib/utils";

/**
 * A formatted figure whose digits roll to their new value like an odometer when it changes.
 * Digits are matched from the right, so "₹999" → "₹1,000" rolls the units, tens and hundreds and
 * adds the new ones. Screen readers get the plain text. The first render does not animate; with
 * reduced motion the digits jump (index.css).
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  const chars = [...value];
  return (
    <span className={cn("tabular relative inline-block whitespace-nowrap", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">
        {chars.map((ch, i) => {
          const fromRight = chars.length - i;
          return /\d/.test(ch) ? <Digit key={`d${fromRight}`} d={Number(ch)} order={fromRight} /> : <span key={`s${fromRight}:${ch}`}>{ch}</span>;
        })}
      </span>
    </span>
  );
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const DIGIT_MASK = "linear-gradient(transparent, #000 14%, #000 86%, transparent)";

function Digit({ d, order }: { d: number; order: number }) {
  // clip-path, not overflow:hidden, which would move the baseline to the bottom edge; the mask fades
  // the window's top and bottom, so a rolling digit slides in instead of appearing cut
  return (
    <span className="relative inline-block" style={{ clipPath: "inset(0 -0.15em)", maskImage: DIGIT_MASK, WebkitMaskImage: DIGIT_MASK }}>
      <span className="invisible">{d}</span>
      <span
        data-slot="rolling-digit"
        className="absolute inset-x-0 top-0 flex flex-col items-center"
        style={{ transform: `translateY(${-d * 10}%)`, transition: `transform 400ms var(--ease-out-quint) ${Math.min(order, 6) * 18}ms` }}
      >
        {DIGITS.map((n) => <span key={n}>{n}</span>)}
      </span>
    </span>
  );
}
