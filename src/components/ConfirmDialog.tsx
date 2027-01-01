import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocusBack } from "@/lib/focus";
import { play } from "@/lib/sound";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  /** Label of the confirming button. */
  action?: string;
  /** Destructive by default: every caller so far is a delete or something just as final. */
  destructive?: boolean;
  /** A third, milder choice between Cancel and the action ("Archive instead"); picking it resolves "alternative". */
  alternative?: string;
  /** For what cannot be taken back and takes much with it: the action stays off until this is typed (in any case), so it cannot be a slip of the thumb. */
  typed?: string;
};

/** What was typed, as it is compared: case and spacing do not count. */
const loose = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

type Confirm = {
  (o: ConfirmOptions & { alternative: string }): Promise<boolean | "alternative">;
  (o: ConfirmOptions): Promise<boolean>;
};

const Ctx = createContext<Confirm | null>(null);

/** Destructive actions ask first. `if (!(await confirm({ title: "Delete X?" }))) return;` */
export function useConfirm(): Confirm {
  const c = useContext(Ctx);
  if (!c) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return c;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  // what was asked stays while the dialog fades out, so its title and button do not change on the way
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const held = !!opts?.typed && loose(text) !== loose(opts.typed);
  const resolver = useRef<((ok: boolean | "alternative") => void) | null>(null);
  // every caller's opener in one place: Cancel gives focus back to it, and a delete that took it away to what was beside it
  const back = useFocusBack(open);

  const settle = (ok: boolean | "alternative") => {
    // a delete that was meant lands with a low thud; a milder yes (Archive) is silent
    if (ok === true && opts?.destructive !== false) play("thunk");
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  };

  const confirm = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    setText("");
    setOpts(o);
    setOpen(true);
    return new Promise<boolean | "alternative">((resolve) => { resolver.current = resolve; });
  }, []) as Confirm;

  return (
    <Ctx.Provider value={confirm}>
      {children}
      <AlertDialog open={open} onOpenChange={(o) => !o && settle(false)}>
        {/* Escape is heard here too: a list this was opened from (the currencies) still has Radix's Escape for a moment while it fades out, and the press was lost on it */}
        <AlertDialogContent onCloseAutoFocus={back} onKeyDown={(e) => { if (e.key === "Escape") settle(false); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>{opts?.title}</AlertDialogTitle>
            {opts?.description ? <AlertDialogDescription>{opts.description}</AlertDialogDescription> : null}
          </AlertDialogHeader>
          {opts?.typed ? (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-typed" className="block leading-5 font-normal text-muted-foreground">Type <span className="font-medium text-foreground">{opts.typed}</span> to confirm</Label>
              <Input id="confirm-typed" className="h-10" value={text} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !held) settle(true); }} />
            </div>
          ) : null}
          {/* three buttons stack top to bottom, not the footer's bottom to top: on touch each gives up the side that faces another, and the first and the last take as much above and below, so those two stay 44px tall (the `!` outranks the footer's own trims) */}
          <AlertDialogFooter className={opts?.alternative ? "flex-col sm:flex-row max-sm:pointer-coarse:*:first:after:-top-[9px]! max-sm:pointer-coarse:*:not-first:after:-top-[4px]! max-sm:pointer-coarse:*:not-last:after:-bottom-[5px]! max-sm:pointer-coarse:*:last:after:-bottom-[10px]!" : undefined}>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {opts?.alternative ? <Button variant="outline" onClick={() => settle("alternative")}>{opts.alternative}</Button> : null}
            <AlertDialogAction variant={opts?.destructive === false ? "default" : "destructive"} disabled={held} onClick={() => settle(true)}>{opts?.action ?? "Delete"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Ctx.Provider>
  );
}
