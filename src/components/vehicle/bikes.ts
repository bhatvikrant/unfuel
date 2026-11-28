/**
 * The two-wheelers, modelled here because no free set of them exists in one style (the cars are
 * Quaternius's CC0 models, public/models). Each is a side profile cut into slabs, on a shared chassis,
 * in metres: +Z is forward, +Y up, and the rider's right (the exhaust side) is -X.
 */
import * as THREE from "three";
import type { Body } from "@convex/lib/vehicles";

export type Mats = Record<"paint" | "tyre" | "dark" | "metal" | "seat" | "glass" | "visor" | "lamp" | "tail" | "amber", THREE.Material>;
/** A point of a side profile: how far forward, how high. */
type Pt = [z: number, y: number];

const HALF = Math.PI / 2;
const rad = THREE.MathUtils.degToRad;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (v: number, from: number, to: number) => THREE.MathUtils.smoothstep(v, from, to);
const UP = v3(0, 1, 0), ORIGIN = v3(0, 0, 0);

type SlabOptions = { round?: boolean; /** How far the edges are rounded off: small is a panel, large is a tank. */ bevel?: number; /** The width at a point, as a share of the full width. */ taper?: (z: number, y: number) => number };

function extrude(shape: THREE.Shape, width: number, mat: THREE.Material, o: SlabOptions = {}) {
  const b = Math.min(o.bevel ?? 0.016, width / 2.2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: b > 0.03 ? 4 : 2, curveSegments: 10 });
  geo.translate(0, 0, -(width - 2 * b) / 2);
  geo.rotateY(-HALF);
  if (o.taper) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * o.taper(p.getZ(i), p.getY(i)));
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/** A side profile given thickness across the bike. */
function slab(pts: Pt[], width: number, mat: THREE.Material, o: SlabOptions = {}) {
  const outline = o.round
    ? new THREE.CatmullRomCurve3(pts.map(([z, y]) => v3(z, y, 0)), true, "centripetal").getPoints(32).map((p) => new THREE.Vector2(p.x, p.y))
    : pts.map(([z, y]) => new THREE.Vector2(z, y));
  return extrude(new THREE.Shape(outline), width, mat, o);
}

/** A round bar from one point to another, of one thickness or widening to `rEnd`. */
function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, rEnd = r) {
  const d = new THREE.Vector3().subVectors(b, a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rEnd, r, d.length(), 14), mat);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** A tube through several points. */
const pipe = (pts: THREE.Vector3[], r: number, mat: THREE.Material) => pts.slice(1).map((p, i) => tube(pts[i], p, r, mat));

/** A silencer: a can that widens toward its end, closed with a dark tip. */
const silencer = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: Mats) => [tube(a, b, r * 0.8, m.metal, r), tube(b, b.clone().add(b.clone().sub(a).setLength(0.03)), r * 0.7, m.dark, r * 0.55)];

function box(x: number, y: number, z: number, mat: THREE.Material, at: THREE.Vector3, tilt = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat);
  mesh.position.copy(at);
  mesh.rotation.x = tilt;
  mesh.castShadow = true;
  return mesh;
}

/** A drum lying across the bike. */
function drum(r: number, width: number, mat: THREE.Material, at: THREE.Vector3, sides = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, width, sides), mat);
  mesh.rotation.z = HALF;
  mesh.position.copy(at);
  mesh.castShadow = true;
  return mesh;
}

/** A wheel: `wire` for thin spokes laced to the rim, else five cast ones. The brake disc is on the exhaust side. */
function wheel(r: number, w: number, z: number, m: Mats, wire = false) {
  const g = new THREE.Group();
  // a tyre is flatter across than a ring: its wall is `wall` high, its tread `w` wide
  const wall = w * 0.42, inner = r - wall * 1.9;
  const rubber = new THREE.TorusGeometry(r - wall, wall, 12, 40);
  rubber.scale(1, 1, w / 2 / wall);
  const band = new THREE.TorusGeometry(inner, w * 0.12, 8, 40);
  band.scale(1, 1, 2.4);
  const tyre = new THREE.Mesh(rubber, m.tyre), rim = new THREE.Mesh(band, m.metal);
  tyre.rotation.y = rim.rotation.y = HALF;
  tyre.castShadow = true;
  g.add(tyre, rim, drum(r * 0.16, w * 1.05, m.dark, ORIGIN, 14), drum(r * 0.42, 0.008, m.metal, v3(-w * 0.4, 0, 0), 24));
  const n = wire ? 18 : 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.add(box(wire ? 0.007 : w * 0.2, inner, wire ? 0.007 : 0.034, m.metal, v3(0, (Math.cos(a) * inner) / 2, (Math.sin(a) * inner) / 2), a));
  }
  g.position.set(0, r, z);
  return g;
}

/** A guard following a wheel, from one angle to another (0 points forward, 90 up). */
function fender(r: number, w: number, from: number, to: number, z: number, mat: THREE.Material, gap = 0.028) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r + gap + 0.018, rad(from), rad(to), false);
  s.absarc(0, 0, r + gap, rad(to), rad(from), true);
  const mesh = extrude(s, w + 0.045, mat, { bevel: 0.006 });
  mesh.position.set(0, r, z);
  return mesh;
}

/** A round headlamp facing forward. */
function lamp(r: number, at: THREE.Vector3, m: Mats, shell: THREE.Material = m.metal) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.6, r * 1.2, 20), shell);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.012, 20), m.lamp);
  body.rotation.x = lens.rotation.x = HALF;
  body.castShadow = true;
  lens.position.z = r * 0.6;
  g.add(body, lens);
  g.position.copy(at);
  return g;
}

/** A pair of turn signals on stalks, one each side. */
const blinkers = (m: Mats, x: number, y: number, z: number) => [1, -1].flatMap((s) => [tube(v3(s * x * 0.45, y, z), v3(s * x, y, z), 0.006, m.dark), box(0.04, 0.03, 0.045, m.amber, v3(s * x, y, z))]);

/** An air-cooled cylinder, finned, standing on the crankcase and leaning forward. */
function cylinder(m: Mats, at: THREE.Vector3, lean: number) {
  const g = new THREE.Group();
  g.add(box(0.12, 0.24, 0.12, m.dark, v3(0, 0.12, 0)), box(0.15, 0.05, 0.15, m.metal, v3(0, 0.26, 0)));
  for (let i = 0; i < 5; i++) g.add(box(0.165, 0.014, 0.165, m.metal, v3(0, 0.035 + i * 0.042, 0)));
  g.position.copy(at);
  g.rotation.x = lean;
  return g;
}

/**
 * Where a number plate hangs. The stage puts the plate itself on it. At the back it is the squarer
 * plate of two lines; at the front (`width` given) a long one of a single line. `tilt` leans its
 * top toward the bike.
 */
function plate(g: THREE.Group, y: number, z: number, m: Mats, tilt = 0.12, width?: number) {
  const anchor = new THREE.Object3D(), w = width ?? 0.2, h = width ? width * 0.3 : 0.14;
  anchor.position.set(0, y, z);
  anchor.rotation.set(-tilt, width ? 0 : Math.PI, 0, "YXZ");
  anchor.add(box(w + 0.01, h + 0.01, 0.012, m.dark, v3(0, 0, -0.008)));
  g.add(anchor);
  (g.userData.plates ??= []).push({ anchor, width: w, height: h });
}

type Chassis = {
  /** Wheelbase, then the front and rear wheels' radius and width. */
  wb: number; rf: number; rr: number; wf: number; wr: number;
  /** The fork: its lean in degrees and its length from the axle to the yoke. */
  rake: number; fork: number;
  /** The handlebar's ends: how far above the yoke, how far behind it, and half its width. */
  bar: [rise: number, back: number, half: number];
  /** Height of the crank, and of the frame under the seat. */
  engine: number; seat: number;
  /** Where the rider's feet rest: how far forward, how high. */
  pegs: Pt;
  wire?: boolean; mirrors?: boolean; shocks?: boolean;
};

/** Wheels, fork, frame, engine, chain, swingarm and handlebar: what every motorcycle here shares. */
function chassis(m: Mats, c: Chassis) {
  const g = new THREE.Group();
  const zf = c.wb / 2, zr = -zf, lean = rad(c.rake);
  const head = v3(0, c.rf + c.fork * Math.cos(lean), zf - c.fork * Math.sin(lean));
  const leg = c.wf / 2 + 0.032;
  g.add(wheel(c.rf, c.wf, zf, m, c.wire), wheel(c.rr, c.wr, zr, m, c.wire));
  g.add(box(leg * 2 + 0.05, 0.03, 0.075, m.dark, head, -lean), box(leg * 2 + 0.05, 0.03, 0.075, m.dark, v3(0, head.y - 0.17 * Math.cos(lean), head.z + 0.17 * Math.sin(lean)), -lean));
  g.add(tube(head, v3(0, c.engine - 0.08, 0.27), 0.022, m.dark), tube(head, v3(0, c.seat, -0.12), 0.026, m.dark), tube(v3(0, c.seat, -0.12), v3(0, c.engine - 0.06, -0.14), 0.022, m.dark));
  // engine: crankcase, its side covers, the cylinder; then the chain and its sprocket on the left
  g.add(box(0.2, 0.2, 0.34, m.dark, v3(0, c.engine, 0.05)), drum(0.1, 0.25, m.metal, v3(0, c.engine - 0.01, -0.01)), drum(0.07, 0.27, m.dark, v3(0, c.engine + 0.01, 0.15)), cylinder(m, v3(0, c.engine + 0.08, 0.1), 0.22));
  g.add(tube(v3(0.1, c.engine - 0.02, -0.1), v3(0.1, c.rr + 0.035, zr), 0.009, m.tyre), tube(v3(0.1, c.engine - 0.07, -0.1), v3(0.1, c.rr - 0.035, zr), 0.009, m.tyre), drum(c.rr * 0.33, 0.01, m.metal, v3(0.1, c.rr, zr)));
  const [rise, back, half] = c.bar;
  const end = v3(0, head.y + rise, head.z - back), axle = v3(0, c.rf, zf);
  for (const s of [1, -1]) {
    // fork: a bright tube down from the yoke into a thicker lower leg
    const top = v3(s * leg, head.y, head.z), foot = v3(s * leg, axle.y, axle.z);
    g.add(tube(foot, top, 0.019, m.metal), tube(foot, foot.clone().lerp(top, 0.45), 0.027, m.dark));
    g.add(tube(v3(s * 0.085, c.engine - 0.05, -0.12), v3(s * (c.wr / 2 + 0.035), c.rr, zr), 0.022, m.dark));
    g.add(tube(v3(s * 0.09, c.pegs[1], c.pegs[0]), v3(s * 0.2, c.pegs[1], c.pegs[0]), 0.012, m.dark));
    const mid = v3(s * half * 0.45, end.y, head.z - back * 0.25), tip = v3(s * half, end.y, end.z);
    g.add(...pipe([v3(s * 0.05, head.y + 0.02, head.z), mid, tip], 0.012, m.metal));
    g.add(tube(tip.clone().lerp(mid, 0.42), tip, 0.019, m.tyre));
    if (c.mirrors) g.add(tube(mid, v3(s * (half * 0.45 + 0.09), end.y + 0.1, mid.z + 0.02), 0.006, m.dark), box(0.09, 0.05, 0.015, m.dark, v3(s * (half * 0.45 + 0.11), end.y + 0.115, mid.z + 0.02)));
    if (c.shocks) {
      const low = v3(s * (c.wr / 2 + 0.05), c.rr + 0.03, zr + 0.05), high = v3(s * 0.13, c.seat, zr + 0.27);
      g.add(tube(low, high, 0.012, m.metal), tube(low.clone().lerp(high, 0.35), high, 0.026, m.dark));
    }
  }
  return { g, head, zf, zr };
}

function commuter(m: Mats) {
  const c: Chassis = { wb: 1.27, rf: 0.3, rr: 0.3, wf: 0.085, wr: 0.095, rake: 27, fork: 0.63, bar: [0.12, 0.1, 0.34], engine: 0.4, seat: 0.72, pegs: [-0.12, 0.33], mirrors: true, shocks: true };
  const { g, head, zf, zr } = chassis(m, c);
  g.add(
    slab([[0.37, 0.78], [0.3, 0.9], [0.12, 0.925], [-0.06, 0.87], [-0.09, 0.75], [0.1, 0.7], [0.31, 0.71]], 0.28, m.paint, { round: true, bevel: 0.075, taper: (z) => 0.72 + 0.28 * smooth(z, -0.1, 0.2) }),
    slab([[-0.03, 0.8], [-0.06, 0.86], [-0.62, 0.875], [-0.69, 0.84], [-0.64, 0.79], [-0.08, 0.77]], 0.25, m.seat, { bevel: 0.04 }),
    slab([[-0.06, 0.75], [-0.44, 0.77], [-0.5, 0.62], [-0.14, 0.56]], 0.26, m.paint, { bevel: 0.03 }),
    slab([[-0.42, 0.78], [-0.74, 0.825], [-0.79, 0.77], [-0.5, 0.66]], 0.21, m.paint, { bevel: 0.03, taper: (z) => 1 - 0.3 * smooth(-z, 0.5, 0.8) }),
    fender(c.rf, c.wf, 35, 150, zf, m.paint), fender(c.rr, c.wr, 30, 172, zr, m.dark),
    lamp(0.085, v3(0, head.y - 0.07, head.z + 0.13), m), drum(0.045, 0.15, m.dark, v3(0, head.y + 0.03, head.z + 0.08)),
    ...blinkers(m, 0.17, head.y - 0.08, head.z + 0.08), ...blinkers(m, 0.15, 0.75, -0.74),
    box(0.1, 0.045, 0.03, m.tail, v3(0, 0.79, -0.79)),
    // the rail a pillion holds
    tube(v3(-0.11, 0.875, -0.82), v3(0.11, 0.875, -0.82), 0.01, m.metal), tube(v3(0.11, 0.875, -0.82), v3(0.1, 0.82, -0.52), 0.01, m.metal), tube(v3(-0.11, 0.875, -0.82), v3(-0.1, 0.82, -0.52), 0.01, m.metal),
    ...pipe([v3(-0.09, 0.56, 0.2), v3(-0.12, 0.3, 0.2), v3(-0.14, 0.26, -0.12)], 0.02, m.metal), ...silencer(v3(-0.15, 0.26, -0.12), v3(-0.16, 0.37, -0.74), 0.052, m),
  );
  plate(g, 0.52, zr - 0.33, m);
  plate(g, 0.67, 0.5, m, 0.3, 0.22);
  return g;
}

function cruiser(m: Mats) {
  const c: Chassis = { wb: 1.5, rf: 0.33, rr: 0.31, wf: 0.1, wr: 0.15, rake: 33, fork: 0.68, bar: [0.2, 0.3, 0.39], engine: 0.4, seat: 0.62, pegs: [0.3, 0.3], wire: true, mirrors: true, shocks: true };
  const { g, head, zf, zr } = chassis(m, c);
  g.add(
    slab([[0.38, 0.8], [0.27, 0.92], [0.05, 0.91], [-0.2, 0.79], [-0.22, 0.71], [0, 0.67], [0.31, 0.7]], 0.31, m.paint, { round: true, bevel: 0.09, taper: (z) => 0.58 + 0.42 * smooth(z, -0.22, 0.2) }),
    slab([[-0.17, 0.74], [-0.22, 0.715], [-0.47, 0.7], [-0.6, 0.77], [-0.8, 0.79], [-0.83, 0.74], [-0.52, 0.64], [-0.2, 0.66]], 0.3, m.seat, { bevel: 0.05 }),
    slab([[-0.14, 0.64], [-0.38, 0.63], [-0.38, 0.5], [-0.16, 0.47]], 0.27, m.paint, { bevel: 0.03 }),
    fender(c.rf, c.wf, 30, 150, zf, m.paint), fender(c.rr, c.wr, 28, 176, zr, m.paint, 0.04),
    lamp(0.1, v3(0, head.y - 0.06, head.z + 0.15), m), drum(0.05, 0.1, m.metal, v3(0, head.y + 0.05, head.z + 0.06)),
    // the air filter, a bright drum on the right of the engine
    drum(0.075, 0.07, m.metal, v3(-0.14, 0.53, 0.02)),
    ...blinkers(m, 0.2, head.y - 0.1, head.z + 0.08), ...blinkers(m, 0.17, 0.57, zr - 0.16),
    box(0.09, 0.05, 0.03, m.tail, v3(0, 0.51, zr - 0.345)),
    ...pipe([v3(-0.09, 0.56, 0.2), v3(-0.13, 0.3, 0.22), v3(-0.16, 0.25, -0.1)], 0.024, m.metal), ...silencer(v3(-0.17, 0.25, -0.1), v3(-0.2, 0.3, -0.98), 0.056, m),
  );
  plate(g, 0.38, zr - 0.365, m, 0.05);
  plate(g, 0.71, 0.558, m, 0.4, 0.22);
  return g;
}

function sport(m: Mats) {
  const c: Chassis = { wb: 1.34, rf: 0.3, rr: 0.31, wf: 0.11, wr: 0.16, rake: 24, fork: 0.58, bar: [-0.01, 0.07, 0.29], engine: 0.42, seat: 0.76, pegs: [-0.22, 0.46] };
  const { g, zf, zr } = chassis(m, c);
  const nose = (z: number) => 1 - 0.62 * smooth(z, 0.38, 0.82);
  g.add(
    // the fairing in two parts, both keeping clear of the front wheel: the nose over it, the belly behind it
    slab([[0.82, 0.7], [0.74, 0.8], [0.62, 0.905], [0.42, 0.965], [0.32, 0.9], [0.3, 0.68], [0.4, 0.53], [0.5, 0.605], [0.61, 0.645], [0.73, 0.645]], 0.37, m.paint, { bevel: 0.05, taper: nose }),
    slab([[0.31, 0.7], [0.375, 0.47], [0.335, 0.3], [0.36, 0.17], [0.2, 0.15], [-0.1, 0.17], [-0.2, 0.28], [-0.17, 0.5], [-0.11, 0.66], [0, 0.745], [0.16, 0.765]], 0.31, m.paint, { bevel: 0.04, taper: (_, y) => 0.68 + 0.32 * smooth(y, 0.15, 0.45) }),
    slab([[0.73, 0.82], [0.5, 1.045], [0.44, 1.005], [0.6, 0.9]], 0.22, m.visor, { bevel: 0.008, taper: nose }),
    slab([[0.34, 0.9], [0.26, 0.985], [0.08, 0.995], [-0.1, 0.935], [-0.2, 0.835], [-0.18, 0.76], [0, 0.74], [0.3, 0.76]], 0.31, m.paint, { round: true, bevel: 0.08, taper: (z) => 0.56 + 0.44 * smooth(z, -0.2, 0.12) }),
    slab([[-0.16, 0.8], [-0.19, 0.85], [-0.44, 0.855], [-0.46, 0.8]], 0.24, m.seat, { bevel: 0.03 }),
    slab([[-0.4, 0.8], [-0.46, 0.87], [-0.84, 1.0], [-0.9, 0.985], [-0.86, 0.93], [-0.62, 0.82], [-0.44, 0.74]], 0.22, m.paint, { bevel: 0.035, taper: (z) => 1 - 0.6 * smooth(-z, 0.45, 0.9) }),
    slab([[-0.48, 0.888], [-0.5, 0.91], [-0.75, 0.995], [-0.77, 0.972]], 0.13, m.seat, { bevel: 0.012 }),
    fender(c.rf, c.wf, 40, 150, zf, m.paint), fender(c.rr, c.wr, 55, 150, zr, m.dark),
    box(0.06, 0.03, 0.09, m.lamp, v3(0.075, 0.745, 0.745), 0.35), box(0.06, 0.03, 0.09, m.lamp, v3(-0.075, 0.745, 0.745), 0.35),
    box(0.07, 0.03, 0.02, m.tail, v3(0, 0.975, -0.895)),
    ...silencer(v3(-0.14, 0.3, -0.05), v3(-0.18, 0.42, -0.52), 0.062, m),
    tube(v3(0, 0.86, -0.7), v3(0, 0.66, -0.93), 0.012, m.dark), ...blinkers(m, 0.1, 0.73, -0.86),
  );
  for (const s of [1, -1]) g.add(tube(v3(s * 0.12, 0.94, 0.5), v3(s * 0.26, 1.02, 0.48), 0.006, m.dark), box(0.09, 0.05, 0.015, m.dark, v3(s * 0.28, 1.03, 0.48)));
  plate(g, 0.62, -0.945, m, 0.3);
  plate(g, 0.605, 0.915, m, 0.6, 0.17);
  return g;
}

function adventure(m: Mats) {
  const c: Chassis = { wb: 1.46, rf: 0.345, rr: 0.32, wf: 0.09, wr: 0.13, rake: 27, fork: 0.8, bar: [0.16, 0.08, 0.41], engine: 0.5, seat: 0.8, pegs: [-0.14, 0.42], wire: true, mirrors: true };
  const { g, head, zr } = chassis(m, c);
  g.add(
    slab([[0.43, 0.92], [0.35, 1.04], [0.1, 1.07], [-0.1, 0.95], [-0.13, 0.8], [0.12, 0.74], [0.4, 0.76]], 0.34, m.paint, { bevel: 0.06, taper: (z) => 0.6 + 0.4 * smooth(z, -0.13, 0.2) }),
    slab([[0.88, 0.855], [0.5, 0.965], [0.42, 0.9], [0.46, 0.84], [0.8, 0.825]], 0.17, m.paint, { bevel: 0.02, taper: (z) => 1 - 0.6 * smooth(z, 0.5, 0.88) }),
    slab([[0.57, 0.99], [0.45, 1.27], [0.4, 1.26], [0.46, 1]], 0.3, m.visor, { bevel: 0.008, taper: (_, y) => 1 - 0.3 * smooth(y, 1, 1.27) }),
    slab([[-0.08, 0.9], [-0.12, 0.945], [-0.4, 0.925], [-0.46, 0.975], [-0.75, 0.985], [-0.79, 0.94], [-0.74, 0.9], [-0.12, 0.86]], 0.26, m.seat, { bevel: 0.04 }),
    slab([[-0.1, 0.86], [-0.72, 0.9], [-0.7, 0.82], [-0.3, 0.7], [-0.12, 0.72]], 0.25, m.paint, { bevel: 0.03 }),
    fender(c.rr, c.wr, 45, 172, zr, m.dark, 0.07),
    lamp(0.075, v3(0, head.y - 0.07, head.z + 0.17), m, m.dark),
    ...blinkers(m, 0.2, head.y - 0.12, head.z + 0.1), ...blinkers(m, 0.15, 0.86, -0.8),
    // a rack behind the seat, a plate under the engine, and bars around it
    box(0.24, 0.02, 0.26, m.dark, v3(0, 1.0, -0.9)), tube(v3(0.09, 0.9, -0.7), v3(0.09, 0.99, -0.86), 0.01, m.dark), tube(v3(-0.09, 0.9, -0.7), v3(-0.09, 0.99, -0.86), 0.01, m.dark),
    box(0.09, 0.04, 0.03, m.tail, v3(0, 0.9, -0.76)),
    box(0.24, 0.02, 0.42, m.metal, v3(0, 0.36, 0.1), -0.12),
    ...pipe([v3(-0.09, 0.66, 0.2), v3(-0.13, 0.42, 0.22), v3(-0.15, 0.42, -0.24)], 0.022, m.metal), ...silencer(v3(-0.16, 0.44, -0.24), v3(-0.2, 0.8, -0.74), 0.058, m),
    tube(v3(0, 0.74, zr + 0.28), v3(0, 0.36, zr + 0.42), 0.03, m.metal),
  );
  for (const s of [1, -1]) {
    g.add(...pipe([v3(s * 0.06, 0.86, 0.3), v3(s * 0.19, 0.66, 0.34), v3(s * 0.19, 0.46, 0.3), v3(s * 0.08, 0.4, 0.26)], 0.011, m.dark));
    g.add(box(0.05, 0.07, 0.1, m.dark, v3(s * 0.4, head.y + 0.16, head.z - 0.03)));
  }
  plate(g, 0.72, zr - 0.345, m, 0.25);
  plate(g, 0.76, 0.575, m, 0.3, 0.22);
  return g;
}

function scooter(m: Mats) {
  const g = new THREE.Group();
  const r = 0.22, w = 0.1, zf = 0.63, zr = -0.63;
  const top = (_: number, y: number) => 1 - 0.36 * smooth(y, 0.55, 0.97);
  g.add(
    wheel(r, w, zf, m), wheel(r, w, zr, m),
    // the apron and the body under the seat: their lower edges follow the wheels
    slab([[0.61, 0.5], [0.595, 0.64], [0.51, 0.9], [0.43, 0.975], [0.35, 0.94], [0.37, 0.62], [0.33, 0.34], [0.3, 0.24], [0.355, 0.2], [0.39, 0.355], [0.495, 0.46]], 0.44, m.paint, { bevel: 0.035, taper: top }),
    slab([[0.36, 0.3], [0.36, 0.215], [-0.2, 0.215], [-0.2, 0.3]], 0.37, m.dark, { bevel: 0.012 }),
    slab([[-0.18, 0.24], [-0.16, 0.6], [-0.24, 0.7], [-0.76, 0.73], [-0.92, 0.66], [-0.9, 0.54], [-0.84, 0.4], [-0.765, 0.455], [-0.63, 0.49], [-0.495, 0.455], [-0.4, 0.355], [-0.36, 0.24]], 0.41, m.paint, { bevel: 0.035, taper: (z) => 1 - 0.34 * smooth(-z, 0.5, 0.92) }),
    slab([[-0.17, 0.7], [-0.2, 0.765], [-0.7, 0.805], [-0.78, 0.775], [-0.76, 0.73], [-0.24, 0.7]], 0.31, m.seat, { bevel: 0.045, taper: (z) => 1 - 0.25 * smooth(-z, 0.5, 0.8) }),
    slab([[0.53, 0.97], [0.5, 1.07], [0.36, 1.09], [0.28, 1.03], [0.3, 0.95], [0.42, 0.93]], 0.32, m.paint, { round: true, bevel: 0.06 }),
    box(0.15, 0.065, 0.02, m.lamp, v3(0, 1.015, 0.525), -0.25),
    box(0.05, 0.03, 0.02, m.amber, v3(0.13, 0.74, 0.578), -0.3), box(0.05, 0.03, 0.02, m.amber, v3(-0.13, 0.74, 0.578), -0.3),
    fender(r, w, 25, 160, zf, m.paint),
    tube(v3(0, 0.5, 0.52), v3(0, 0.98, 0.37), 0.025, m.dark),
    box(0.16, 0.2, 0.42, m.dark, v3(0.08, 0.27, -0.44)),
    ...silencer(v3(-0.15, 0.25, -0.34), v3(-0.17, 0.33, -0.86), 0.056, m),
    box(0.15, 0.055, 0.03, m.tail, v3(0, 0.625, -0.915), 0.1), box(0.04, 0.045, 0.03, m.amber, v3(0.115, 0.625, -0.905), 0.1), box(0.04, 0.045, 0.03, m.amber, v3(-0.115, 0.625, -0.905), 0.1),
    tube(v3(-0.14, 0.775, -0.88), v3(0.14, 0.775, -0.88), 0.011, m.metal),
  );
  for (const s of [1, -1]) {
    g.add(tube(v3(s * 0.08, r, zf), v3(s * 0.08, 0.5, 0.52), 0.018, m.metal));
    g.add(tube(v3(s * 0.1, 1.03, 0.38), v3(s * 0.33, 1.03, 0.36), 0.012, m.dark), tube(v3(s * 0.21, 1.03, 0.37), v3(s * 0.33, 1.03, 0.36), 0.019, m.tyre));
    g.add(tube(v3(s * 0.15, 1.05, 0.4), v3(s * 0.24, 1.16, 0.4), 0.006, m.dark), box(0.09, 0.05, 0.015, m.dark, v3(s * 0.26, 1.175, 0.4)));
    g.add(tube(v3(s * 0.14, 0.775, -0.88), v3(s * 0.13, 0.76, -0.62), 0.011, m.metal));
  }
  plate(g, 0.5, -0.935, m, 0.06);
  plate(g, 0.575, 0.618, m, 0.08, 0.22);
  return g;
}

const BIKES: Partial<Record<Body, (m: Mats) => THREE.Group>> = { scooter, commuter, cruiser, sport, adventure };

export const buildBike = (body: Body, m: Mats) => (BIKES[body] ?? commuter)(m);
