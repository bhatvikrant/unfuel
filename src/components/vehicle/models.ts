/**
 * The vehicles' model files (public/models, credited in its LICENSE.txt): one per shape, fetched only
 * when that shape is shown, and once. Kept apart from the 3D engine (stage.ts) so a screen can ask
 * for its model while the engine is still on its way: the two arrive side by side, not one after the other.
 */
import type { Body } from "@convex/lib/vehicles";

const files = new Map<Body, Promise<ArrayBuffer>>();

export function modelFile(body: Body) {
  let file = files.get(body);
  if (!file) {
    file = fetch(`/models/${body}.glb`).then((r) => {
      if (!r.ok) throw new Error(`The ${body} model answered ${r.status}`);
      return r.arrayBuffer();
    });
    // a fetch that failed is forgotten, so the next time the model is asked for it is fetched again
    file.catch(() => files.delete(body));
    files.set(body, file);
  }
  return file;
}
