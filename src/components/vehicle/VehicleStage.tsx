/** A vehicle's 3D model, turnable by a drag. The 3D engine (stage.ts, three.js) is fetched the first time a model is shown. */
import { useEffect, useRef, useState } from "react";
import { BODIES, type Body } from "@convex/lib/vehicles";
import { cn } from "@/lib/utils";
import type { Stage } from "./stage";

/** What a vehicle wears before it has a colour: bare silver. */
const PRIMER = "#b9bcc0";

type Props = {
  body: Body;
  color?: string;
  plate?: string;
  /** Which end the camera turns to show. */
  face?: "front" | "rear";
  /** Each new number plays one slow full turn. */
  spin?: number;
  className?: string;
};

export function VehicleStage({ body, color = PRIMER, plate = "", face, spin, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let gone = false;
    void import("./stage")
      .then(({ createStage }) => {
        if (gone || !canvas.current) return;
        stage.current = createStage(canvas.current, { still: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
        setState("ready");
      })
      // no WebGL on this device, or the engine could not be fetched: the screen works without the model
      .catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  useEffect(() => { if (state === "ready") stage.current?.set({ body, color, plate }); }, [state, body, color, plate]);
  useEffect(() => { if (face) stage.current?.face(face); }, [face]);
  useEffect(() => { if (spin) stage.current?.spin(); }, [spin]);

  if (state === "failed") return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)}>{BODIES[body].label}</div>;
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`A ${BODIES[body].noun} in 3D. Drag to turn it.`}
      className={cn("block size-full cursor-grab transition-opacity duration-500 ease-out active:cursor-grabbing", state === "ready" ? "opacity-100" : "opacity-0", className)}
    />
  );
}
