/**
 * "Which currency do you pay in?", asked of an account nobody has asked yet, before its first amount
 * is typed (`currencyOpen` in lib/firstCurrency.ts). A new account meets it as the last step of adding its
 * first vehicle (pages/VehicleFlow.tsx). One that already has a vehicle meets it once as a screen of
 * its own, on a device that points to another currency than the account's (shell/AppShell.tsx).
 * The answer starts from where the device says it is (its time zone, or failing that its language:
 * lib/firstCurrency.ts) and is the rider's to change; with nothing to go by, nothing is chosen for them.
 */
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { CURRENCIES } from "@convex/lib/currencies";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMutation } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { cn } from "@/lib/utils";

export const CURRENCY_QUESTION = "Which currency do you pay in?";

/**
 * The rows of a currency list: the box here and the one under More. A withdrawn currency says until when, in a
 * piece of its own: in a box too narrow for both, its name gives way to the ellipsis and the year stays whole.
 */
export function CurrencyItems() {
  return CURRENCIES.map((c) => (
    <SelectItem key={c.code} value={c.code}>
      {c.until ? <span className="flex min-w-0"><span className="truncate">{c.code} · {c.name}</span><span className="shrink-0 whitespace-pre"> (until {c.until})</span></span> : `${c.code} · ${c.name}`}
    </SelectItem>
  ));
}

/**
 * The answer: the list of currencies, and a line under it. `guess` is what the device points to
 * (the line says so while it is the one chosen). `missing`: the rider went on with nothing chosen.
 */
export function CurrencyBox({ value, onChange, guess, missing }: { value: string | undefined; onChange: (code: string) => void; guess: string | null; missing?: boolean }) {
  return (
    <div className="space-y-2">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label="Currency" aria-invalid={missing} className="w-full pl-3 text-base data-[size=default]:h-11"><SelectValue placeholder="Choose a currency" /></SelectTrigger>
        <SelectContent><CurrencyItems /></SelectContent>
      </Select>
      <p className={cn("text-sm", missing ? "text-destructive" : "text-muted-foreground")}>
        {missing ? "Choose the currency you pay in." : value && value === guess ? "Picked from this device’s settings. Change it if you pay in another." : "Every amount you type is in it. It can be changed under More."}
      </p>
    </div>
  );
}

/** The question on a screen of its own, over the app: for an account that has its vehicle already. */
export function CurrencyAsk({ guess }: { guess: string }) {
  const choose = useMutation(api.settings.chooseCurrency);
  const [currency, setCurrency] = useState(guess);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const before = document.title;
    document.title = "Currency · UnFuel";
    return () => { document.title = before; };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    // the answer closes this screen (the account is no longer open), so busy is only given up when it was refused
    choose({ currency }).catch((err) => { toast.error(errorText(err)); setBusy(false); });
  }

  return (
    // on a phone the button stays at the foot, under the thumb; on a wide screen it follows the answer
    <form onSubmit={submit} className="safe-x fixed inset-0 z-50 flex flex-col bg-background md:justify-center">
      <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-6 py-8 md:flex-none md:pb-6">
        <div className="mx-auto w-full max-w-md space-y-5">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{CURRENCY_QUESTION}</h1>
          <CurrencyBox value={currency} onChange={setCurrency} guess={guess} />
        </div>
      </div>
      <div className="shrink-0 px-6 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <Button type="submit" disabled={busy} className="mx-auto flex h-11 w-full max-w-md text-base">Continue</Button>
      </div>
    </form>
  );
}
