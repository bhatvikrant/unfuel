/** How figures are shown and what a new fill-up starts with, kept with the account; sounds, kept on this device. */
import { useRef } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { restatePlan } from "@convex/lib/restate";
import { useConfirm } from "@/components/ConfirmDialog";
import { CurrencyItems } from "@/components/CurrencyAsk";
import { Page, PageHeader } from "@/components/shell/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMutation } from "@/lib/convex";
import { currencySymbol, errorText, restateAsk } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { play, setSoundsEnabled, useSoundsEnabled } from "@/lib/sound";
import { Group, Row } from "./More";

/**
 * Focus for a confirm that was opened from a list which has closed (the currencies): it has nothing to give focus back to, so focus
 * is left on the page and the next Tab starts from the top. `to` takes it once the confirm has left the page: it fades out first,
 * and lets go of focus a moment after it is gone.
 */
function focusAfterConfirm(to: () => HTMLElement | null, frames = 120) {
  requestAnimationFrame(() => {
    if (document.querySelector('[role="alertdialog"]') && frames) focusAfterConfirm(to, frames - 1);
    else requestAnimationFrame(() => to()?.focus({ preventScroll: true }));
  });
}

export default function PreferencesPage() {
  const f = useFuel();
  const confirm = useConfirm();
  const sounds = useSoundsEnabled();
  const update = useMutation(api.settings.update);
  const restate = useMutation(api.currency.restate);
  const currencyBox = useRef<HTMLButtonElement>(null);
  const s = f.settings;
  const run = (work: () => Promise<unknown>, ok?: string) => void work().then(() => ok && toast.success(ok)).catch((e) => toast.error(errorText(e)));

  /**
   * A change of currency asks first what becomes of the amounts the account holds in the old one, when it holds any: changed to the same
   * figures in the new one (they were never in the old: the account was handed rupees before the app asked, or the guess from its device was wrong), or kept (the rider moved). Closed unanswered, the currency stays.
   */
  async function changeCurrency(to: string) {
    const from = f.currency;
    const budgets = f.vehicles.filter((x) => x.budgetMinor).map((x) => ({ amountMinor: x.budgetMinor, currency: x.budgetCurrency ?? from }));
    const ask = restateAsk(from, to, restatePlan(from, to, f.allFills, f.allUpkeep, budgets));
    if (!ask) return run(() => update({ currency: to }));
    const dialog = { title: ask.title, description: ask.lines.map((line) => <span key={line} className="block not-first:mt-2">{line}</span>), action: ask.action, destructive: false };
    const answer = ask.alternative ? await confirm({ ...dialog, alternative: ask.alternative }) : await confirm(dialog);
    focusAfterConfirm(() => currencyBox.current);
    if (!answer) return;
    if (answer === true && ask.alternative) run(() => restate({ from, to }), `Earlier amounts are now in ${currencySymbol(to)}`);
    else run(() => update({ currency: to }));
  }

  return (
    <>
      <PageHeader title="Preferences" back="/more" />
      <Page className="space-y-5">
        <Group title="How figures are shown">
          <Row label="Mileage as">
            <Select value={s?.efficiencyUnit ?? "km/l"} onValueChange={(v) => run(() => update({ efficiencyUnit: v as "km/l" | "l/100km" }))}>
              <SelectTrigger className="w-32" aria-label="Mileage as"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="km/l">km per litre</SelectItem><SelectItem value="l/100km">L per 100 km</SelectItem></SelectContent>
            </Select>
          </Row>
          {/* not a Row: here the label keeps its width and the box takes what the name needs, up to the room that is left */}
          <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3">
            <div className="shrink-0 text-sm font-medium">Currency</div>
            {/* off until the fill-ups and the upkeep log are in: the question counts them */}
            <Select value={s?.currency ?? "INR"} disabled={f.loading || !f.upkeepReady} onValueChange={(v) => void changeCurrency(v)}>
              <SelectTrigger ref={currencyBox} className="min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate" aria-label="Currency"><SelectValue /></SelectTrigger>
              {/* the list is no narrower than its rows need, whatever the box holds: under "EUR · Euro" it was too narrow for a code and a year */}
              <SelectContent align="end" className="min-w-72"><CurrencyItems /></SelectContent>
            </Select>
          </div>
        </Group>

        <Group title="Adding a fill-up">
          <Row label="I usually fill the tank" sub="New fill-ups start with Full tank on.">
            <Switch checked={s?.fullTankDefault ?? false} onCheckedChange={(v) => run(() => update({ fullTankDefault: v }))} aria-label="I usually fill the tank" />
          </Row>
        </Group>

        <Group title="This device">
          <Row label="Sounds" sub="Quiet sounds when you open a menu, flip a switch, read a chart, add a photo, save a fill-up or delete something. Nothing plays on its own. Kept on this device.">
            <Switch checked={sounds} onCheckedChange={(v) => { setSoundsEnabled(v); if (v) play("ding"); }} aria-label="Sounds" />
          </Row>
        </Group>
      </Page>
    </>
  );
}
