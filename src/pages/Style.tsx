/** How the app looks: light or dark, the accent colour, and the page (its tint, pattern and corners). UnMoney's Style page, kept with the account. */
import type { ReactNode } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { Page, PageHeader } from "@/components/shell/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMutation } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { ACCENTS, CORNERS, PATTERNS, TINTS, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Group, Row } from "./More";

// the chosen one gets a line outside it, which shows on any colour (the paint dots of the add-a-vehicle flow do the same)
const mark = "outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-150 ease-out";

/** A choice shown as what it looks like: its name and the one chosen on the left, the swatches on the right, under the name when the row is too narrow for both. */
function Pick({ label, chosen, children }: { label: string; chosen?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <div><div className="text-sm font-medium">{label}</div>{chosen ? <div className="text-xs text-muted-foreground">{chosen}</div> : null}</div>
      <div role="radiogroup" aria-label={label} className="-mx-1 flex">{children}</div>
    </div>
  );
}
function Dot({ name, color, checked, onPick }: { name: string; color: string; checked: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={checked} aria-label={name} title={name} onClick={onPick} className="group relative flex size-8 items-center justify-center outline-none after:absolute after:inset-x-0 after:-inset-y-1.5">
      <span style={{ background: color }} className={cn("size-6 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_16%,transparent)] group-focus-visible:outline-ring", mark, checked && "outline-foreground")} />
    </button>
  );
}

export default function StylePage() {
  const s = useFuel().settings;
  const update = useMutation(api.settings.update);
  const set = (patch: Parameters<typeof update>[0]) => void update(patch).catch((e) => toast.error(errorText(e)));
  const theme = s?.theme ?? "system";
  // a value this build does not know (saved by a newer one) shows as the stock look, which is what applyTheme draws for it
  const accent = s?.accent && ACCENTS[s.accent] ? s.accent : "neutral";
  const tint = s?.tint && TINTS[s.tint] ? s.tint : "plain";
  const pattern = s?.pattern && PATTERNS[s.pattern] ? s.pattern : "none";
  const corners = s?.corners && CORNERS[s.corners] ? s.corners : "soft";
  return (
    <>
      <PageHeader title="Style" back="/more" />
      <Page className="space-y-5">
        {/* the same page in UnMoney and UnSplit: the first group has no title, and only Background names what is chosen */}
        <Group>
          <Row label="Mode">
            <Select value={theme} onValueChange={(v) => set({ theme: v as Theme })}>
              <SelectTrigger className="w-32" aria-label="Mode"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="system">System</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="dark">Dark</SelectItem></SelectContent>
            </Select>
          </Row>
          {/* with Light chosen there is no dark page for it to change */}
          {theme === "light" ? null : (
            <Row label="True black" sub="A pure black page in dark mode">
              <Switch checked={!!s?.trueBlack} onCheckedChange={(v) => set({ trueBlack: v })} aria-label="True black" />
            </Row>
          )}
          <Pick label="Accent colour">
            {Object.entries(ACCENTS).map(([k, a]) => <Dot key={k} name={a.label} color={a.primary} checked={accent === k} onPick={() => set({ accent: k })} />)}
          </Pick>
        </Group>

        <Group title="Page">
          <Pick label="Background" chosen={TINTS[tint].label}>
            {/* the tint itself is too faint to tell apart at this size, so each swatch shows its hue stronger */}
            {Object.entries(TINTS).map(([k, t]) => <Dot key={k} name={t.label} color={t.hue === undefined ? "var(--muted)" : `oklch(0.8 0.07 ${t.hue})`} checked={tint === k} onPick={() => set({ tint: k })} />)}
          </Pick>
          <div className="px-4 py-3">
            <div className="text-sm font-medium">Pattern</div>
            <div className="text-xs text-muted-foreground">{PATTERNS[pattern]}{pattern === "glow" ? ", in the accent colour" : ""}</div>
            <div role="radiogroup" aria-label="Pattern" className="mt-2.5 grid grid-cols-6 gap-2">
              {Object.entries(PATTERNS).map(([k, name]) => (
                <button key={k} type="button" role="radio" aria-checked={pattern === k} aria-label={name} title={name} onClick={() => set({ pattern: k })} data-pattern={k} className={cn("page-pattern h-12 rounded-md border bg-background focus-visible:outline-ring", mark, pattern === k && "outline-foreground")} />
              ))}
            </div>
          </div>
          <Row label="Corners">
            <Select value={corners} onValueChange={(v) => set({ corners: v })}>
              <SelectTrigger className="w-32" aria-label="Corners"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(CORNERS).map(([k, name]) => <SelectItem key={k} value={k}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </Row>
        </Group>
      </Page>
    </>
  );
}
