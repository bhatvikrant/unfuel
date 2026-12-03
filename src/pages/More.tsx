/**
 * Everything that is not a fill-up, as a short menu. The order is the one UnMoney and UnSplit keep: who is signed in
 * (with sync and installing), this app's own pages, Preferences, Data, Account, then the version.
 */
import { useAuthActions } from "@convex-dev/auth/react";
import { Check, ChevronRight, CloudOff, Download, EllipsisVertical, LogOut, MapPin, Palette, RefreshCw, Share, ShieldCheck, SlidersHorizontal, SquarePlus, Trash2, Truck, Wallet, Wrench } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { useConfirm } from "@/components/ConfirmDialog";
import { Card, Chip, Page, PageHeader } from "@/components/shell/PageHeader";
import { useSyncText } from "@/components/shell/SyncStatus";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConvex, useMutation, useRequireOnline } from "@/lib/convex";
import { dueText, errorText } from "@/lib/format";
import { entryName } from "@convex/lib/upkeep";
import { useFuel } from "@/lib/fuel";
import { useInstall } from "@/lib/install";
import { useLeave } from "@/lib/leave";
import { cn } from "@/lib/utils";

export function Row({ label, sub, children }: { label: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><div className="truncate text-sm font-medium">{label}</div>{sub ? <div className="text-xs text-muted-foreground">{sub}</div> : null}</div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
function Nav({ to, icon, label, sub, value }: { to: string; icon: typeof Truck; label: string; sub?: string; value?: string }) {
  return (
    <Link to={to} className="group flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl hover:bg-muted/60 active:bg-muted">
      <Chip icon={icon} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{label}</span>{sub ? <span className="block truncate text-xs text-muted-foreground">{sub}</span> : null}</span>
      {value ? <span className="shrink-0 text-sm text-muted-foreground">{value}</span> : null}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
export const Group = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section>{title ? <h2 className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">{title}</h2> : null}<Card className="divide-y p-0">{children}</Card></section>
);

/** RFC 4180: a field with a comma, a quote or a line break is quoted, and quotes inside it doubled. */
const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

// The accounts whose delete is in flight: Delete asks nothing more for one until it has failed. Kept outside the page, which can be left and opened again before the answer lands; by account, so the next one signed in on this tab can be deleted too
const deleting = new Set<string>();

/** Under the name: where this device's copy stands against the server. */
function SyncLine() {
  const sync = useSyncText();
  const Icon = !sync ? Check : sync.offline ? CloudOff : RefreshCw;
  return (
    <div role="status" className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Icon className={cn("size-3.5 shrink-0", sync && !sync.offline && "animate-spin")} aria-hidden="true" />
      <span className="min-w-0 truncate">{sync?.text ?? "Synced"}</span>
    </div>
  );
}

const steps = {
  ios: [
    { icon: Share, text: <>Tap <b>Share</b> in the browser’s toolbar.</> },
    { icon: SquarePlus, text: <>Scroll down and choose <b>Add to Home Screen</b>, then tap <b>Add</b>.</> },
  ],
  manual: [
    { icon: EllipsisVertical, text: <>Open your browser’s menu.</> },
    { icon: SquarePlus, text: <>Choose <b>Install app</b> or <b>Add to Home screen</b>.</> },
  ],
};

/** "Install app", under the name; gone once UnFuel is running as an installed app. Where the browser has no install dialog, the steps. */
function InstallRow() {
  const install = useInstall();
  const [open, setOpen] = useState(false);
  if (install.installed) return null;
  const how = install.manual ? "ios" : "manual";
  return (
    <>
      <Row label="Install app" sub="Opens full screen from your home screen and works offline">
        {install.canPrompt
          ? <Button size="sm" onClick={() => void install.install()}>Install</Button>
          : <Button size="sm" variant="outline" onClick={() => setOpen(true)}>How?</Button>}
      </Row>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install UnFuel</DialogTitle>
            <DialogDescription>It then opens from your home screen like any other app, and works without a connection.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-3">
            {steps[how].map((st, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted"><st.icon className="size-4" aria-hidden="true" /></span>
                <span>{st.text}</span>
              </li>
            ))}
          </ol>
          {how === "ios" ? <p className="text-xs text-muted-foreground">On iPhone and iPad this works in Safari, and in Chrome or Edge on iOS 16.4 and later.</p> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function MorePage() {
  const f = useFuel();
  const { signOut } = useAuthActions();
  const convex = useConvex();
  const confirm = useConfirm();
  const leave = useLeave();
  const requireOnline = useRequireOnline();
  const removeAccount = useMutation(api.account.remove);
  const s = f.settings;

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
    // no account: its delete has landed, and the session is on its way out. Typed, as in UnMoney and UnSplit: nothing here can be taken back
    if (!me || deleting.has(me) || !(await confirm({ title: "Delete your account?", description: "Every fill-up, photo, vehicle and station is deleted for good. This cannot be undone.", action: "Delete everything", typed: "DELETE" }))) return;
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
        <Group>
          <div className="flex min-w-0 items-center gap-3 px-4 py-3">
            {f.me?.image ? <img src={f.me.image} alt="" className="size-12 shrink-0 rounded-full" referrerPolicy="no-referrer" /> : <span className="flex size-12 bg-muted shrink-0 items-center justify-center rounded-full font-medium">{(f.me?.name ?? f.me?.email ?? "?").slice(0, 1).toUpperCase()}</span>}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{f.me?.name ?? "Your account"}</div>
              <div className="truncate text-xs text-muted-foreground">{f.me?.email}</div>
              <SyncLine />
            </div>
          </div>
          <InstallRow />
        </Group>

        <Group title="Your log">
          <Nav to="/vehicles" icon={Truck} label="Vehicles" sub={f.vehicle ? `Current: ${f.vehicle.name}` : undefined} />
          <Nav to="/stations" icon={MapPin} label="Stations" sub={`${f.stations.length} ${f.stations.length === 1 ? "station" : "stations"}`} />
          <Nav to="/upkeep" icon={Wrench} label="Upkeep" sub={f.dues[0] ? `${entryName(f.dues[0].entry)} ${dueText(f.dues[0])}` : "Service, insurance and other costs"} />
        </Group>

        <Group title="Reading photos">
          <Row label={f.me?.ai ? "AI reading is on" : "AI reading is off for this account"} sub={f.me?.ai ? "Photos are read for you, up to 60 fill-ups a month." : "Photos are still kept, and read on this device as far as it can."} />
        </Group>

        <Group title="Preferences">
          <Nav to="/more/preferences" icon={SlidersHorizontal} label="Preferences" sub="Mileage, currency, sounds" />
          <Nav to="/more/style" icon={Palette} label="Style" sub="Light or dark, accent, background" />
        </Group>

        <Group title="Data">
          <Row label="Export as a spreadsheet" sub="Every fill-up, as a CSV file."><Button variant="outline" size="sm" onClick={() => void exportCsv()}><Download />Export</Button></Row>
          {/* nothing until the settings have loaded, rather than a wrong "Off" */}
          <Nav to="/more/unmoney" icon={Wallet} label="UnMoney" sub="Fill-ups become expenses" value={s ? (s.unMoney ? "On" : "Off") : undefined} />
        </Group>

        {f.me?.superadmin ? (
          <Group title="Builder">
            <Nav to="/admin" icon={ShieldCheck} label="Superadmin" sub="Usage, AI cost and access" />
          </Group>
        ) : null}

        <Group title="Account">
          <Row label="Sign out" sub="Your fill-ups stay on the server"><Button variant="outline" size="sm" onClick={() => void leave()}><LogOut />Sign out</Button></Row>
          <Row label="Delete account" sub="Everything is deleted for good."><Button variant="destructive" size="sm" onClick={() => void deleteAccount()}><Trash2 />Delete</Button></Row>
        </Group>

        <footer className="space-y-1 px-1 text-xs text-muted-foreground">
          <p>UnFuel · works offline and syncs across your devices</p>
          <p><Link to="/privacy" className={smallLink}>Privacy policy</Link></p>
          <p className="tabular-nums">Version {import.meta.env.VITE_APP_VERSION ?? "dev"}</p>
          {/* the models' licence asks for this credit: their maker, the licence, and that they were changed (public/models/LICENSE.txt) */}
          <p>Vehicle models by <a href="https://vinish.dev/free-3d-models/" target="_blank" rel="noreferrer" className={smallLink}>vinish.dev</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className={smallLink}>CC BY 4.0</a>), recoloured and compressed</p>
        </footer>
      </Page>
    </>
  );
}

// A link in the footer's small print: on touch its target reaches past its line. Kept down here so the lines the design docs cite above stay put.
const smallLink = "relative underline underline-offset-2 hover:text-foreground pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3.5";
