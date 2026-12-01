/** Everything that is not a fill-up: vehicles, stations, how figures are shown, UnMoney, installing, exporting, the account. */
import { useAuthActions } from "@convex-dev/auth/react";
import { ChevronRight, Download, LogOut, MapPin, Palette, ShieldCheck, Smartphone, Trash2, Truck, Wrench } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { restatePlan } from "@convex/lib/restate";
import { useConfirm } from "@/components/ConfirmDialog";
import { CurrencyItems } from "@/components/CurrencyAsk";
import { Card, Chip, Page, PageHeader } from "@/components/shell/PageHeader";
import { useSyncText } from "@/components/shell/SyncStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useConvex, useMutation, useOfflineStatus, useRequireOnline } from "@/lib/convex";
import { currencySymbol, dueText, errorText, restateAsk } from "@/lib/format";
import { entryName } from "@convex/lib/upkeep";
import { useFuel } from "@/lib/fuel";
import { useInstall } from "@/lib/install";
import { useLeave } from "@/lib/leave";
import { play, setSoundsEnabled, useSoundsEnabled } from "@/lib/sound";

export function Row({ label, sub, children }: { label: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><div className="truncate text-sm font-medium">{label}</div>{sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}</div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
function Nav({ to, icon, label, sub }: { to: string; icon: typeof Truck; label: string; sub?: string }) {
  return (
    <Link to={to} className="group flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
      <Chip icon={icon} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{label}</span>{sub ? <span className="block truncate text-xs text-muted-foreground">{sub}</span> : null}</span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
export const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section><h2 className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">{title}</h2><Card className="divide-y p-0">{children}</Card></section>
);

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

/** RFC 4180: a field with a comma, a quote or a line break is quoted, and quotes inside it doubled. */
const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

// The accounts whose delete is in flight: Delete asks nothing more for one until it has failed. Kept outside the page, which can be left and opened again before the answer lands; by account, so the next one signed in on this tab can be deleted too
const deleting = new Set<string>();

export default function MorePage() {
  const f = useFuel();
  const { signOut } = useAuthActions();
  const convex = useConvex();
  const status = useOfflineStatus();
  const sync = useSyncText();
  const confirm = useConfirm();
  const leave = useLeave();
  const requireOnline = useRequireOnline();
  const install = useInstall();
  const sounds = useSoundsEnabled();
  const update = useMutation(api.settings.update);
  const restate = useMutation(api.currency.restate);
  const currencyBox = useRef<HTMLButtonElement>(null);
  const setUnmoney = useMutation(api.settings.setUnmoney);
  const removeAccount = useMutation(api.account.remove);
  const [link, setLink] = useState("");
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

  async function exportCsv() {
    try {
      requireOnline();
      const rows = await convex.query(api.exports.rows, {});
      if (!rows.length) { toast.message("There is nothing to export yet"); return; }
      const head = Object.keys(rows[0]) as (keyof (typeof rows)[number])[];
      const csv = [head.join(","), ...rows.map((r) => head.map((k) => csvCell(String(r[k]))).join(","))].join("\r\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `unfuel-${new Date().toISOString().slice(0, 10)}.csv` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast.error(errorText(e));
    }
  }


  async function deleteAccount() {
    const me = f.me?.id;
    // no account: its delete has landed, and the session is on its way out
    if (!me || deleting.has(me) || !(await confirm({ title: "Delete your account?", description: "Every fill-up, photo, vehicle and station is deleted for good. This cannot be undone.", action: "Delete everything" }))) return;
    deleting.add(me);
    try {
      requireOnline();
      await removeAccount({ confirm: "DELETE" });
      await signOut();
    } catch (e) {
      deleting.delete(me); // only when it fails: once it lands the account is gone for good
      toast.error(errorText(e));
    }
  }

  return (
    <>
      <PageHeader title="More" />
      <Page className="space-y-5">
        <Card className="flex min-w-0 items-center gap-3">
          {f.me?.image ? <img src={f.me.image} alt="" className="size-10 shrink-0 rounded-full" referrerPolicy="no-referrer" /> : <span className="flex size-10 bg-muted shrink-0 items-center justify-center rounded-full text-sm font-medium">{(f.me?.name ?? f.me?.email ?? "?").slice(0, 1).toUpperCase()}</span>}
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{f.me?.name ?? "Your account"}</div>
            <div className="truncate text-xs text-muted-foreground">{f.me?.email}</div>
          </div>
        </Card>

        <Group title="Your log">
          <Nav to="/vehicles" icon={Truck} label="Vehicles" sub={f.vehicle ? `Current: ${f.vehicle.name}` : undefined} />
          <Nav to="/stations" icon={MapPin} label="Stations" sub={`${f.stations.length} ${f.stations.length === 1 ? "station" : "stations"}`} />
          <Nav to="/upkeep" icon={Wrench} label="Upkeep" sub={f.dues[0] ? `${entryName(f.dues[0].entry)} ${dueText(f.dues[0])}` : "Service, insurance and other costs"} />
          {f.me?.superadmin ? <Nav to="/admin" icon={ShieldCheck} label="Superadmin" sub="Usage, AI cost and access" /> : null}
        </Group>

        <Group title="Reading photos">
          <Row label={f.me?.ai ? "AI reading is on" : "AI reading is off for this account"} sub={f.me?.ai ? "Photos are read for you, up to 60 fill-ups a month." : "Photos are still kept, and read on this device as far as it can."} />
        </Group>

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
          <Row label="I usually fill the tank" sub="New fill-ups start with Full tank on.">
            <Switch checked={s?.fullTankDefault ?? false} onCheckedChange={(v) => run(() => update({ fullTankDefault: v }))} aria-label="I usually fill the tank" />
          </Row>
        </Group>

        <Group title="How the app looks">
          <Nav to="/more/style" icon={Palette} label="Style" sub="Light or dark, accent, background" />
        </Group>

        <Group title="UnMoney">
          {s?.unmoney ? (
            <>
              <Row label="Connected" sub={`Link ending ${s.unmoney.tail}`}><Button variant="outline" size="sm" onClick={() => run(() => setUnmoney({ clear: true }), "UnMoney disconnected")}>Disconnect</Button></Row>
              <Row label="Send every fill-up" sub="Each fill-up becomes an expense in UnMoney as soon as it is complete.">
                <Switch checked={s.unmoney.auto} onCheckedChange={(v) => run(() => setUnmoney({ auto: v }))} aria-label="Send every fill-up to UnMoney" />
              </Row>
            </>
          ) : (
            <div className="space-y-2 px-4 py-3">
              <p className="text-sm text-muted-foreground">Log fill-ups in UnMoney as expenses, one at a time or all of them. Paste your UnMoney link here.</p>
              <form className="flex min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await setUnmoney({ url: link }); setLink(""); }, "UnMoney connected"); }}>
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/unfuel/…" aria-label="UnMoney link" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} className="min-w-0" />
                <Button type="submit" disabled={!link.trim() || !status.connected}>Connect</Button>
              </form>
            </div>
          )}
        </Group>

        <Group title="This device">
          {!install.installed ? (
            <Row label="Install Unfuel" sub={install.manual ? "In Safari: Share, then Add to Home Screen." : install.canPrompt ? "Opens full screen from your home screen and works offline." : "Use your browser’s menu: Install app, or Add to Home Screen."}>
              {install.canPrompt ? <Button variant="outline" size="sm" onClick={() => void install.install()}><Smartphone />Install</Button> : null}
            </Row>
          ) : <Row label="Installed" sub="Unfuel is running as an app on this device." />}
          <Row label="Sounds" sub="Quiet sounds when you open a menu, read a chart, add a photo, save a fill-up or delete something. Nothing plays on its own. Kept on this device.">
            <Switch checked={sounds} onCheckedChange={(v) => { setSoundsEnabled(v); if (v) play("ding"); }} aria-label="Sounds" />
          </Row>
          <Row label="Sync" sub={sync?.text ?? "Everything is synced"} />
          <Row label="Version" sub={import.meta.env.VITE_APP_VERSION ?? "dev"} />
        </Group>

        <Group title="Your data">
          <Row label="Export as a spreadsheet" sub="Every fill-up, as a CSV file."><Button variant="outline" size="sm" onClick={() => void exportCsv()}><Download />Export</Button></Row>
          <Link to="/privacy" className="flex items-center justify-between px-4 py-3 text-sm font-medium transition-colors duration-150 hover:bg-muted/60 active:bg-muted">Privacy <ChevronRight className="size-4 text-muted-foreground" /></Link>
          <Row label="Sign out"><Button variant="outline" size="sm" onClick={() => void leave()}><LogOut />Sign out</Button></Row>
          <Row label="Delete account" sub="Everything is deleted for good."><Button variant="destructive" size="sm" onClick={() => void deleteAccount()}><Trash2 />Delete</Button></Row>
        </Group>
      </Page>
    </>
  );
}
