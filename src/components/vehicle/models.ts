/**
 * The vehicles' model files (public/models, credited in its LICENSE.txt): one per shape, fetched once,
 * when that shape is shown or the add-a-vehicle steps offer it (pages/VehicleFlow.tsx). Kept apart from the 3D engine (stage.ts) so a screen can ask
 * for its model while the engine is still on its way: the two arrive side by side, not one after the other.
 */
import type { Body } from "@convex/lib/vehicles";

const files = new Map<Body, Promise<ArrayBuffer>>();
/**
 * How many times a file has changed since it was first served. A device keeps a model under its address
 * for good (vite.config.ts), so a changed file is asked for under a new one: raise its number with the file.
 */
const CHANGED: Partial<Record<Body, number>> = { cruiser: 1, hatchback: 1, sedan: 1 };

export function modelFile(body: Body) {
  let file = files.get(body);
  if (!file) {
    file = fetch(`/models/${body}.glb${CHANGED[body] ? `?v=${CHANGED[body]}` : ""}`).then((r) => {
      if (!r.ok) throw new Error(`The ${body} model answered ${r.status}`);
      return r.arrayBuffer();
    });
    // a fetch that failed is forgotten, so the next time the model is asked for it is fetched again
    file.catch(() => files.delete(body));
    files.set(body, file);
  }
  return file;
}
