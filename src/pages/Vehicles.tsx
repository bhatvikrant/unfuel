/** The rider's vehicles: the current one on its stage, then each with what is known about it. Adding and changing one happen in the flow (VehicleFlow.tsx). */
import { Archive, Check, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { BODIES, bodyOf } from "@convex/lib/vehicles";
import { useConfirm } from "@/components/ConfirmDialog";
import { Card, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { VehicleStage } from "@/components/vehicle/VehicleStage";
import { useMutation } from "@/lib/convex";
import { errorText, FUEL_NAMES } from "@/lib/format";
import { useFuel, type Vehicle } from "@/lib/fuel";

export default function VehiclesPage() {
  const f = useFuel();
  const confirm = useConfirm();
  const setArchived = useMutation(api.vehicles.setArchived);
  const remove = useMutation(api.vehicles.remove);
  const setCurrent = useMutation(api.settings.update);
  const live = f.vehicles.filter((v) => !v.deletedAt);
  const archived = f.vehicles.filter((v) => v.deletedAt);
  const count = (id: string) => f.allFills.filter((x) => x.vehicleId === id).length;
  const fillUps = (id: string) => { const n = count(id); return `${n} ${n === 1 ? "fill-up" : "fill-ups"}`; };
  const run = (work: () => Promise<unknown>) => void work().catch((e) => toast.error(errorText(e)));

  /** Archiving hides a vehicle and keeps its fill-ups. The last one can go too, but that empties the app, so it asks. */
  async function archive(v: Vehicle, asked = false) {
    if (live.length === 1 && !asked && !(await confirm({ title: `Archive ${v.name}?`, description: "It is your only vehicle, so UnFuel will ask you to add one or bring this one back. Its fill-ups are kept.", action: "Archive", destructive: false }))) return;
    run(() => setArchived({ id: v._id, archived: true }));
  }

  /** Deleting is for good and takes the fill-ups with it, so it asks for the vehicle's name to be typed, and offers archiving in its place. */
  async function destroy(v: Vehicle) {
    const n = count(v._id);
    const description = `${n ? `Its ${n} ${n === 1 ? "fill-up is" : "fill-ups are"} deleted with it, photos included. ` : ""}This cannot be undone.${!v.deletedAt && live.length === 1 ? " It is your only vehicle, so UnFuel will ask you to add one." : ""}`;
    const answer = v.deletedAt
      ? await confirm({ title: `Delete ${v.name}?`, description, action: "Delete", typed: v.name })
      : await confirm({ title: `Delete ${v.name}?`, description: `${description} Archiving it hides it and keeps its fill-ups.`, action: "Delete", alternative: "Archive instead", typed: v.name });
    if (answer === "alternative") void archive(v, true);
    else if (answer) run(() => remove({ id: v._id }));
  }

  return (
    <>
      <PageHeader title="Vehicles" back="/more" right={<Button variant="ghost" size="icon" asChild><Link to="/vehicles/new" aria-label="Add vehicle"><Plus className="size-5" /></Link></Button>} />
      <Page className="space-y-4">
        {f.vehicle ? (
          <div className="h-56 overflow-hidden rounded-xl bg-secondary sm:h-72">
            <VehicleStage body={bodyOf(f.vehicle)} color={f.vehicle.color} seat={f.vehicle.seatColor} plate={f.vehicle.plate} />
          </div>
        ) : null}
        <Card className="p-0">
          <div className="divide-y">
            {live.map((v) => {
              const current = v._id === f.vehicle?._id;
              return (
                <div key={v._id} className="flex min-w-0 items-center gap-2 px-4 py-3 transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl has-[>[aria-pressed]:active]:bg-muted">
                  <button type="button" className="relative flex min-w-0 flex-1 items-center gap-3 text-left after:absolute after:inset-x-0 after:-inset-y-1" onClick={() => run(() => setCurrent({ currentVehicleId: v._id }))} aria-pressed={current}>
                    <span className={current ? "flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" : "size-5 shrink-0 rounded-full border"}>{current ? <Check className="size-3.5" /> : null}</span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium break-words">{v.name}</span>
                      <span className="block truncate text-xs text-muted-foreground tabular">{[BODIES[bodyOf(v)].label, FUEL_NAMES[v.fuelType], v.plate, fillUps(v._id)].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`More for ${v.name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem asChild><Link to={`/vehicles/${v._id}`}><Pencil />Change</Link></DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void archive(v)}><Archive />Archive</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => void destroy(v)}><Trash2 />Delete…</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })}
          </div>
        </Card>
        <p className="text-xs text-muted-foreground">Tap a vehicle to make it the current one. Home, History and Stats show the current vehicle, and a new fill-up goes to it.</p>
        {archived.length ? (
          <Card className="p-0">
            <h2 className="px-4 pt-3 text-sm font-medium">Archived</h2>
            <div className="divide-y">
              {archived.map((v) => (
                <div key={v._id} className="flex min-w-0 items-center justify-between gap-2 px-4 py-3">
                  <span className="min-w-0 truncate text-sm text-muted-foreground">{v.name} · {fillUps(v._id)}</span>
                  <span className="flex shrink-0 gap-1">
                    <Button variant="outline" size="sm" className="pointer-coarse:after:-right-[3px]" onClick={() => run(() => setArchived({ id: v._id, archived: false }))}>Bring back</Button>
                    <Button variant="ghost" size="icon-sm" className="pointer-coarse:after:-right-4 pointer-coarse:after:-left-[2px]" aria-label={`Delete ${v.name}`} onClick={() => void destroy(v)}><Trash2 className="size-4" /></Button>
                  </span>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </Page>
    </>
  );
}
