import { ChevronLeft, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Back to the screen this one was opened from; `fallback` when there is none (opened by a link or a reload). */
export function useGoBack() {
  const nav = useNavigate();
  return (fallback = "/") => {
    if (window.history.state?.idx > 0) nav(-1);
    else nav(fallback, { replace: true });
  };
}

/**
 * Whether the rider is still on the screen that asked. The answer to a save or a delete can land after they have
 * left it, and then it takes them nowhere. A screen is its entry in the history, by react-router's key for it
 * (the entry the app was loaded on has none, and is "default").
 */
export function useStillHere() {
  const { key } = useLocation();
  return () => (window.history.state?.key ?? "default") === key;
}

export function PageHeader({ title, back, right, className }: { title: string; back?: boolean | string; right?: ReactNode; className?: string }) {
  const goBack = useGoBack();
  // the tab and the screen reader say which screen this is
  useEffect(() => {
    const before = document.title;
    document.title = `${title} · UnFuel`;
    return () => { document.title = before; };
  }, [title]);
  return (
    <header className={cn("sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md", className)}>
      <div className="mx-auto flex h-12 max-w-3xl items-center gap-1 px-2">
        <div className="flex w-20 min-w-0 shrink-0 items-center">
          {back ? (
            <Button variant="ghost" size="icon" aria-label="Back" onClick={() => goBack(typeof back === "string" ? back : undefined)}>
              <ChevronLeft className="size-5" />
            </Button>
          ) : null}
        </div>
        <h1 className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold tracking-tight">{title}</h1>
        <div className="flex w-20 shrink-0 items-center justify-end gap-0.5">{right}</div>
      </div>
    </header>
  );
}

/** The column every screen's content sits in: phone width up to a comfortable reading width, never wider than the window. */
export function Page({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-3xl min-w-0 px-4 py-4", className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("min-w-0 rounded-xl bg-card p-4 shadow-card", className)} {...props} />;
}

/** What an icon is saying, when it says something: good news, a warning, a problem. Most icons say nothing and stay grey. */
export type Tone = "good" | "warn" | "bad";
const toneText: Record<Tone, string> = { good: "text-good", warn: "text-warn", bad: "text-destructive" };

/** An icon in a square tinted with its own colour (index.css, chip). */
export function Chip({ icon: Icon, tone, className }: { icon: LucideIcon; tone?: Tone; className?: string }) {
  return <span className={cn("chip size-8", tone ? toneText[tone] : "text-muted-foreground", className)}><Icon className="size-4" aria-hidden="true" /></span>;
}

/** A person's photo, or the first letter of their name when there is none or it fails to load. The letter is the first grapheme, so "👩🏽‍💻 Priya" starts with the whole emoji and not half of it. */
export function Avatar({ image, name, className }: { image?: string | null; name?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  const first = name?.trim() ? new Intl.Segmenter().segment(name.trim())[Symbol.iterator]().next().value?.segment.toUpperCase() : "?";
  if (image && !broken) return <img src={image} alt="" onError={() => setBroken(true)} className={cn("shrink-0 rounded-full object-cover", className)} referrerPolicy="no-referrer" />;
  return <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full bg-muted font-medium", className)}>{first}</span>;
}

/** A plain statement of what a screen is waiting for or does not have yet, with what to do about it. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <p className="font-medium tracking-tight">{title}</p>
      {children ? <p className="max-w-sm text-sm text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
