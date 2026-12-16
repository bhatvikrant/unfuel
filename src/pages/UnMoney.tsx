/** The link to UnMoney: once connected, fill-ups can be logged there as expenses, one at a time or every one. */
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useMutation, useOfflineStatus } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { Group, Row } from "./More";

export default function UnMoneyPage() {
  const s = useFuel().settings;
  const status = useOfflineStatus();
  const setUnMoney = useMutation(api.settings.setUnMoney);
  const [link, setLink] = useState("");
  const run = (work: () => Promise<unknown>, ok?: string) => void work().then(() => ok && toast.success(ok)).catch((e) => toast.error(errorText(e)));
  return (
    <>
      <PageHeader title="UnMoney" back="/more" />
      <Page className="space-y-5">
        <Group>
          {s?.unMoney ? (
            <>
              <Row label="Connected" sub={`Link ending ${s.unMoney.tail}`}><Button variant="outline" size="sm" onClick={() => run(() => setUnMoney({ clear: true }), "UnMoney disconnected")}>Disconnect</Button></Row>
              <Row label="Send every fill-up" sub="Each fill-up becomes an expense in UnMoney as soon as it is complete.">
                <Switch checked={s.unMoney.auto} onCheckedChange={(v) => run(() => setUnMoney({ auto: v }))} aria-label="Send every fill-up to UnMoney" />
              </Row>
            </>
          ) : (
            <div className="space-y-2 px-4 py-3">
              <p className="text-sm text-muted-foreground">Log fill-ups in UnMoney as expenses, one at a time or all of them, and services from Upkeep one at a time. Paste your UnMoney link here.</p>
              <form className="flex min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await setUnMoney({ url: link }); setLink(""); }, "UnMoney connected"); }}>
                <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…/unfuel/…" aria-label="UnMoney link" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} className="min-w-0" />
                <Button type="submit" disabled={!link.trim() || !status.connected}>Connect</Button>
              </form>
            </div>
          )}
        </Group>
      </Page>
    </>
  );
}
