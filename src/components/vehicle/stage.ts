/**
 * The stage a vehicle stands on: one model at a time, lit like a product shot, painted the rider's
 * colour, wearing their plate, turned by a drag. Plain three.js, loaded only by the screens that
 * show a model (VehicleStage.tsx). Draws only when something has changed.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BODIES, type Body } from "@convex/lib/vehicles";
import { buildBike, type Mats } from "./bikes";

export type Look = { body: Body; color: string; plate: string };
export type Stage = ReturnType<typeof createStage>;
type Plate = { anchor: THREE.Object3D; width: number; height: number };

const rad = THREE.MathUtils.degToRad;
const easeOut = (t: number) => 1 - (1 - t) ** 5;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Where the camera rests: off the front corner on the exhaust side, a little above. And where it goes to show the plate. */
const FRONT = { theta: rad(-38), phi: rad(74) }, REAR = { theta: rad(-150), phi: rad(76) };

function materials(): Mats {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x888888, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c2c2f, roughness: 0.55, metalness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc6c9ce, roughness: 0.3, metalness: 1 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x1d1c1b, roughness: 0.78 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0d1115, roughness: 0.08, metalness: 0.2, clearcoat: 1 }),
    visor: new THREE.MeshPhysicalMaterial({ color: 0x1a2026, roughness: 0.05, transparent: true, opacity: 0.5 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0cc, emissiveIntensity: 0.55, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xb3150f, emissive: 0x8a0d08, emissiveIntensity: 0.5, roughness: 0.3 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xe08a12, emissive: 0x9a5200, emissiveIntensity: 0.45, roughness: 0.3 }),
  };
}

// The cars' files, fetched once each. Quaternius names a car's paint after the colour it shipped in.
const loader = new GLTFLoader();
const files = new Map<Body, Promise<THREE.Group>>();
const PAINT = new Set(["Blue", "LightBlue", "White"]);

async function buildCar(body: Body, m: Mats) {
  if (!files.has(body)) files.set(body, loader.loadAsync(`/models/${body}.glb`).then((f) => f.scene));
  // a fetch that failed is forgotten, so the next time the car is asked for it is fetched again
  const g = (await files.get(body)!.catch((e: unknown) => { files.delete(body); throw e; })).clone(true);
  g.updateMatrixWorld(true);
  const plates: Plate[] = [];
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    const name = (o.material as THREE.Material).name, onWheel = /Wheel/.test(`${o.parent?.name} ${o.name}`);
    o.material = PAINT.has(name) ? m.paint : name === "Windows" ? m.glass : name === "Black" ? m.tyre : name === "Headlights" ? m.lamp : name === "TailLights" ? m.tail : name === "Grey" && onWheel ? m.metal : m.dark;
    if (name !== "Grey" || onWheel) return;
    // the grey panels on the bumpers are where the plates go: one in front, one behind
    const front = new THREE.Box3(), back = new THREE.Box3(), p = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      (v.z > 0 ? front : back).expandByPoint(v);
    }
    for (const [b, facing] of [[front, 1], [back, -1]] as const) {
      if (b.isEmpty()) continue;
      const anchor = new THREE.Object3D(), c = b.getCenter(v);
      anchor.position.set(c.x, c.y, (facing > 0 ? b.max.z : b.min.z) + facing * 0.006);
      anchor.rotation.y = facing > 0 ? 0 : Math.PI;
      g.add(anchor);
      plates.push({ anchor, width: (b.max.x - b.min.x) * 0.94, height: (b.max.y - b.min.y) * 0.9 });
    }
  });
  g.userData.plates = plates;
  return g;
}

/** A plate as text on white: one line where it is wide, two where it is not (a two-wheeler's). */
function drawPlate(text: string, aspect: number) {
  const canvas = document.createElement("canvas"), h = 256, w = Math.round(h * aspect);
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!, edge = h * 0.035;
  c.fillStyle = "#f6f5f0";
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "#141414";
  c.lineWidth = edge;
  c.strokeRect(edge * 1.5, edge * 1.5, w - edge * 3, h - edge * 3);
  const words = text.split(" ");
  let lines = [text];
  if (aspect < 2.6 && text.length > 4) {
    // split at the space, or the middle, that leaves the two lines closest in length
    const cuts = words.length > 1 ? words.slice(1).map((_, i) => words.slice(0, i + 1).join(" ").length) : [Math.ceil(text.length / 2)];
    const cut = cuts.reduce((best, x) => (Math.abs(x - text.length / 2) < Math.abs(best - text.length / 2) ? x : best));
    lines = [text.slice(0, cut).trim(), text.slice(cut).trim()];
  }
  let px = (h * 0.7) / lines.length;
  const font = () => { c.font = `700 ${px}px "Geist Variable", system-ui, sans-serif`; };
  font();
  const widest = Math.max(...lines.map((l) => c.measureText(l).width));
  if (widest > w * 0.84) { px *= (w * 0.84) / widest; font(); }
  c.fillStyle = "#141414";
  c.textAlign = "center";
  c.textBaseline = "middle";
  lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * px * 1.08 + px * 0.04));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** `still`: the rider asked for reduced motion, so nothing turns or eases on its own. */
export function createStage(canvas: HTMLCanvasElement, { still }: { still: boolean }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = room.texture;

  // one light from above, mostly for the soft shadow that sits the vehicle on the page
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-1.5, 9, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(sun, floor);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = controls.enableZoom = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = rad(62);
  controls.maxPolarAngle = rad(86);
  controls.autoRotateSpeed = 0.9;
  // a finger moving up or down scrolls the page; across, it turns the model
  canvas.style.touchAction = "pan-y";

  camera.position.setFromSphericalCoords(1, FRONT.phi, FRONT.theta);
  controls.autoRotate = !still;

  const m = materials();
  const paint = m.paint as THREE.MeshPhysicalMaterial;
  const look: Partial<Look> = {};
  /** The vehicle on stage: its size, and half its footprint's diagonal. */
  const size = new THREE.Vector3(1, 1, 1);
  let holder: THREE.Group | null = null, plates: THREE.Mesh[] = [], across = 1, dist = 5, token = 0, dirty = true, gone = false, raf = 0, last = 0, idle = 0;
  /** Running animations, by what they move: a new one for the same thing replaces the old. */
  const moving = new Map<string, (now: number) => boolean>();

  function animate(key: string, ms: number, step: (t: number) => void) {
    if (still || ms <= 0) { moving.delete(key); step(1); dirty = true; return; }
    const start = performance.now();
    moving.set(key, (now) => { const t = Math.min(1, (now - start) / ms); step(t); return t < 1; });
  }

  const angles = () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  function place(theta: number, phi: number) {
    camera.position.setFromSphericalCoords(dist, phi, theta).add(controls.target);
    camera.lookAt(controls.target);
  }
  /**
   * Far enough back that the vehicle fits whichever way it is turned, in a wide or a tall frame:
   * across, it is at most as wide as its footprint's diagonal; up and down, its height plus what
   * the footprint adds when seen from as far above as the camera may go. Then a little more, since
   * the near end looms.
   */
  function fit(now = angles()) {
    const v = rad(camera.fov) / 2, h = Math.atan(Math.tan(v) * camera.aspect), top = controls.minPolarAngle;
    const tall = (size.y * Math.sin(top)) / 2 + across * Math.cos(top);
    dist = Math.max(across / Math.tan(h), tall / Math.tan(v)) * 1.06 + across * 0.3;
    place(now.theta, now.phi);
  }
  function turnTo(to: { theta: number; phi: number }, ms: number, full = false) {
    const from = angles();
    // the short way round, unless a whole turn is what was asked for
    const by = full ? Math.PI * 2 : THREE.MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    controls.autoRotate = false;
    animate("camera", ms, (t) => place(from.theta + by * easeInOut(t), from.phi + (to.phi - from.phi) * easeInOut(t)));
  }

  function wearPlates() {
    for (const p of plates) {
      p.visible = !!look.plate;
      if (!look.plate) continue;
      const mat = p.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.map = drawPlate(look.plate, p.userData.aspect);
      mat.needsUpdate = true;
    }
    dirty = true;
  }

  function clear() {
    if (!holder) return;
    scene.remove(holder);
    for (const p of plates) { p.geometry.dispose(); (p.material as THREE.MeshStandardMaterial).map?.dispose(); (p.material as THREE.Material).dispose(); }
    // a car's shapes belong to its file, which is kept; a bike's were made for this one
    if (holder.userData.own) holder.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    holder = null;
    plates = [];
  }

  async function show(body: Body) {
    const mine = ++token, bike = BODIES[body].wheels === 2;
    let model: THREE.Group;
    try { model = bike ? buildBike(body, m) : await buildCar(body, m); } catch { if (mine === token) look.body = undefined; return; }
    if (mine !== token || gone) return;
    const first = !holder;
    clear();
    const box = new THREE.Box3().setFromObject(model), centre = box.getCenter(new THREE.Vector3());
    box.getSize(size);
    model.position.set(-centre.x, -box.min.y, -centre.z);
    holder = new THREE.Group();
    holder.userData.own = bike;
    holder.add(model);
    scene.add(holder);
    plates = (model.userData.plates as Plate[]).map(({ anchor, width, height }) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ roughness: 0.55 }));
      mesh.userData.aspect = width / height;
      anchor.add(mesh);
      return mesh;
    });
    wearPlates();
    // the camera keeps the angle it had, about the new vehicle's middle
    const was = angles();
    across = Math.hypot(size.x, size.z) / 2;
    controls.target.set(0, size.y * 0.46, 0);
    fit(was);
    // the new model turns in to face the way the last one did
    const group = holder;
    animate("model", first ? 900 : 650, (t) => { group.rotation.y = (1 - easeOut(t)) * -0.7; group.scale.setScalar(0.92 + 0.08 * easeOut(t)); });
  }

  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    // seconds since the last frame, so the idle turn is as slow on a 120 Hz screen as on a 60 Hz one
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // one lap of the idle turn, then it rests: nothing is drawn again until something changes
    if (controls.autoRotate && (idle += dt) > 60 / controls.autoRotateSpeed) controls.autoRotate = false;
    for (const [key, step] of moving) { if (!step(now)) moving.delete(key); dirty = true; }
    if (controls.update(dt) || dirty) { renderer.render(scene, camera); dirty = false; }
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fit();
    dirty = true;
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  // a hand on the model stops whatever the stage was doing with the camera
  controls.addEventListener("start", () => { controls.autoRotate = false; moving.delete("camera"); });
  resize();
  raf = requestAnimationFrame(tick);

  return {
    set(next: Look) {
      if (next.body !== look.body) { look.body = next.body; void show(next.body); }
      if (next.color !== look.color) {
        const from = paint.color.clone(), to = new THREE.Color(next.color), first = look.color === undefined;
        look.color = next.color;
        animate("paint", first ? 0 : 320, (t) => paint.color.lerpColors(from, to, t));
      }
      if (next.plate !== look.plate) { look.plate = next.plate; wearPlates(); }
    },
    /** Turn to show the front or the back (where the plate is). */
    face(side: "front" | "rear") { turnTo(side === "rear" ? REAR : FRONT, 900); },
    /** One slow full turn, ending where it began: the reveal. */
    spin() { turnTo(FRONT, 300); if (!still) setTimeout(() => { if (!gone) turnTo(angles(), 3200, true); }, 320); },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      watcher.disconnect();
      controls.dispose();
      clear();
      for (const mat of Object.values(m)) mat.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      room.texture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
