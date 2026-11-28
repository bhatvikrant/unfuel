/** The rider's vehicles: the current one on its stage, then each with what is known about it. Adding and changing one happen in the flow (VehicleFlow.tsx). */
import { Check, Pencil, Plus } from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import { BODIES, bodyOf } from "@convex/lib/vehicles";
import { Card, Page, PageHeader } from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { VehicleStage } from "@/components/vehicle/VehicleStage";
import { useMutation } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { useFuel } from "@/lib/fuel";

const FUELS = { petrol: "Petrol", diesel: "Diesel", cng: "CNG" } as const;

export default function VehiclesPage() {
  const f = useFuel();
  const setArchived = useMutation(api.vehicles.setArchived);
  const setCurrent = useMutation(api.settings.update);
  const live = f.vehicles.filter((v) => !v.deletedAt);
  const archived = f.vehicles.filter((v) => v.deletedAt);
  const count = (id: string) => f.allFills.filter((x) => x.vehicleId === id).length;
  const run = (work: () => Promise<unknown>) => void work().catch((e) => toast.error(errorText(e)));

  return (
    <>
      <PageHeader title="Vehicles" back="/more" right={<Button variant="ghost" size="icon" asChild><Link to="/vehicles/new" aria-label="Add vehicle"><Plus className="size-5" /></Link></Button>} />
      <Page className="space-y-4">
        {f.vehicle ? (
          <div className="h-56 overflow-hidden rounded-xl bg-secondary sm:h-72">
            <VehicleStage body={bodyOf(f.vehicle)} color={f.vehicle.color} plate={f.vehicle.plate} />
          </div>
        ) : null}
        <Card className="p-0">
          <div className="divide-y">
            {live.map((v) => {
              const current = v._id === f.vehicle?._id;
              return (
                <div key={v._id} className="flex min-w-0 items-center gap-2 px-4 py-3">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => run(() => setCurrent({ currentVehicleId: v._id }))} aria-pressed={current}>
                    <span className={current ? "flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" : "size-5 shrink-0 rounded-full border"}>{current ? <Check className="size-3.5" /> : null}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{v.name}</span>
                      <span className="block truncate text-xs text-muted-foreground tabular">{[BODIES[bodyOf(v)].label, FUELS[v.fuelType], v.plate, `${count(v._id)} fill-ups`].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                  <Button variant="ghost" size="icon" asChild><Link to={`/vehicles/${v._id}`} aria-label={`Change ${v.name}`}><Pencil className="size-4" /></Link></Button>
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
                  <span className="min-w-0 truncate text-sm text-muted-foreground">{v.name} · {count(v._id)} fill-ups</span>
                  <Button variant="outline" size="sm" onClick={() => run(() => setArchived({ id: v._id, archived: false }))}>Bring back</Button>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </Page>
    </>
  );
}
