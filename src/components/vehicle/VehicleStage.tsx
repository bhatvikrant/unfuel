/**
 * A vehicle's 3D model, turnable by a drag. The 3D engine (stage.ts, three.js) is fetched the first time a
 * model is shown, and the shape's model file beside it (models.ts): no other screen fetches either, and no
 * other shape's file is fetched. Neither holds the screen up: it is drawn and answers before they arrive.
 */
import { useEffect, useRef, useState } from "react";
import { BODIES, PRIMER, SEAT, type Body } from "@convex/lib/vehicles";
import { cn } from "@/lib/utils";
import { modelFile } from "./models";
import type { Stage } from "./stage";

type Props = {
  body: Body;
  color?: string;
  /** A two-wheeler's seat; black when it has none. */
  seat?: string;
  plate?: string;
  /** Which end the camera turns to show. */
  face?: "front" | "rear";
  /** Each new number plays one slow full turn. */
  spin?: number;
  className?: string;
};

export function VehicleStage({ body, color = PRIMER, seat = SEAT, plate = "", face, spin, className }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  /** The shape whose model is on the stage: until it is this one, the picture is still on its way. */
  const [shown, setShown] = useState<Body>();
  // asked for now, while the engine is being fetched, not once it has arrived
  useEffect(() => { void modelFile(body); }, [body]);

  useEffect(() => {
    let gone = false;
    void import("./stage")
      .then(({ createStage }) => {
        if (gone || !canvas.current) return;
        stage.current = createStage(canvas.current, { still: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onShow: setShown });
        setState("ready");
      })
      // no WebGL on this device, or the engine could not be fetched: the screen works without the model
      .catch(() => { if (!gone) setState("failed"); });
    return () => { gone = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  useEffect(() => { if (state === "ready") stage.current?.set({ body, color, seat, plate }); }, [state, body, color, seat, plate]);
  // Both wait for the stage: on a slow connection the engine can arrive after the step that asks for the turn.
  // The first "front" is not sent: the camera starts there, and sending it would stop the idle turn.
  const faced = useRef(false);
  useEffect(() => {
    if (state !== "ready" || !face || (face === "front" && !faced.current)) return;
    faced.current = true;
    stage.current?.face(face);
  }, [state, face]);
  useEffect(() => { if (state === "ready" && spin) stage.current?.spin(); }, [state, spin]);

  if (state === "failed") return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)}>{BODIES[body].label}</div>;
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-busy={shown !== body}
      aria-label={`A ${BODIES[body].noun} in 3D. Drag to turn it.`}
      className={cn("block size-full cursor-grab transition-opacity duration-500 ease-out active:cursor-grabbing", state === "ready" ? "opacity-100" : "opacity-0", className)}
    />
  );
}
