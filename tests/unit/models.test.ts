/**
 * The vehicles' model files (public/models) against what the stage reads from them by name
 * (src/components/vehicle/stage.ts). A rider's colour must reach every model: a file whose bodywork
 * is not named Paint_… would show its maker's colour whatever the rider chose. And against what a
 * rider's phone can fetch and draw without waiting: a file is held to a size and a count of triangles.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { BODIES } from "@convex/lib/vehicles";

type Gltf = { asset: { copyright?: string }; accessors: { count: number }[]; materials: { name: string }[]; meshes: { primitives: { material: number; indices: number }[] }[] };

/** The materials a model's shapes are made of, the credit it carries, and how heavy it is. */
function read(body: string) {
  const file = readFileSync(new URL(`../../public/models/${body}.glb`, import.meta.url));
  // a .glb is a 12-byte header, then its description as JSON behind that part's length and tag
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) as Gltf;
  const shapes = gltf.meshes.flatMap((m) => m.primitives);
  return {
    used: shapes.map((p) => gltf.materials[p.material].name),
    credit: gltf.asset.copyright ?? "",
    bytes: file.length,
    triangles: shapes.reduce((sum, p) => sum + gltf.accessors[p.indices].count / 3, 0),
  };
}

test.each(Object.keys(BODIES))("the %s model takes the rider's colour and plate, and credits its maker", (body) => {
  const { used, credit } = read(body);
  expect(used.some((name) => name.startsWith("Paint_"))).toBe(true);
  expect(used.filter((name) => name === "Plate")).toHaveLength(1);
  expect(used.some((name) => /^Seat(_|$)/.test(name))).toBe(true);
  // bodywork under any other name would keep its own colour: the one such part these files had is gone
  expect(used.filter((name) => /^Frame_(?!Black)/.test(name))).toEqual([]);
  // and a tyre is black on every vehicle: the cruiser's came with white walls
  expect(used).not.toContain("Tyre_White");
  expect(credit).toContain("vinish.dev");
});

// the heaviest is the hatchback: 1.16 MB and 113,000 triangles. A new file past these was not compressed (public/models/LICENSE.txt has the command).
test.each(Object.keys(BODIES))("the %s model is light enough to fetch and draw on a phone", (body) => {
  const { bytes, triangles } = read(body);
  expect(bytes).toBeLessThan(1_300_000);
  expect(triangles).toBeLessThan(125_000);
});
