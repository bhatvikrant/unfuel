/**
 * Choosing which vehicle the app shows: a menu of the rider's vehicles, opened from whatever is
 * passed as its trigger (the foot of the sidebar, the name on Home). The choice is kept with the
 * account (settings.currentVehicleId), so it is the same on the next visit and on another device.
 */
import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { PRIMER } from "@convex/lib/vehicles";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useMutation } from "@/lib/convex";
import { errorText } from "@/lib/format";
import { useFuel } from "@/lib/fuel";
import { cn } from "@/lib/utils";

/** A vehicle's paint as a dot: enough to tell two of them apart at a glance. */
export function PaintDot({ color, className }: { color?: string; className?: string }) {
  return <span aria-hidden="true" style={{ background: color ?? PRIMER }} className={cn("size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_18%,transparent)]", className)} />;
}

export function VehicleMenu({ children, ...content }: { children: ReactNode } & Pick<ComponentProps<typeof DropdownMenuContent>, "side" | "align">) {
  const f = useFuel();
  const setCurrent = useMutation(api.settings.update);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent {...content} className="w-64 max-w-[calc(100vw-2rem)]">
        <DropdownMenuRadioGroup value={f.vehicle?._id} onValueChange={(id) => void setCurrent({ currentVehicleId: id as Id<"vehicles"> }).catch((e) => toast.error(errorText(e)))}>
          {f.vehicles.filter((v) => !v.deletedAt).map((v) => (
            <DropdownMenuRadioItem key={v._id} value={v._id} className="gap-2.5 py-1.5">
              <PaintDot color={v.color} />
              <span className="min-w-0">
                <span className="line-clamp-2 break-words">{v.name}</span>
                {v.plate ? <span className="block truncate text-xs text-muted-foreground tabular">{v.plate}</span> : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/vehicles">Manage vehicles</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
