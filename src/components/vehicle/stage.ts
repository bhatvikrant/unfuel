/**
 * The stage a vehicle stands on: one model at a time, lit like a product shot, painted the rider's
 * colour, wearing their plate, turned by a drag. Plain three.js, loaded only by the screens that
 * show a model (VehicleStage.tsx). Draws only when something has changed.
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BODIES, SEAT, type Body } from "@convex/lib/vehicles";
import { modelFile } from "./models";

/** `seat`: a two-wheeler's; a car's seats stay as they were made. */
export type Look = { body: Body; color: string; seat: string; plate: string };
export type Stage = ReturnType<typeof createStage>;

const rad = THREE.MathUtils.degToRad;
const easeOut = (t: number) => 1 - (1 - t) ** 5;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Where the camera rests: off the front corner on the exhaust side, a little above. And where it goes to show the plate. */
const FRONT = { theta: rad(-38), phi: rad(74) }, REAR = { theta: rad(-150), phi: rad(76) };

// The models (models.ts fetches their files), read once each.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const read = new Map<Body, Promise<THREE.Group>>();

/** Where a two-wheeler's front plate hangs, which its file leaves out: how high, how far forward, and how far its top leans back. */
const FRONT_PLATES: Partial<Record<Body, [y: number, z: number, lean: number]>> = {
  scooter: [0.78, 0.52, 0.3], commuter: [0.72, 0.62, 0.3], cruiser: [0.735, 0.68, 0.4], sport: [0.96, 0.79, 0.7], adventure: [0.8, 0.66, 0.3],
};
const LONG = { w: 0.2, h: 0.06 };
const longPlate = new THREE.PlaneGeometry(LONG.w, LONG.h), plateBack = new THREE.BoxGeometry(LONG.w + 0.012, LONG.h + 0.012, 0.01);
const backing = new THREE.MeshStandardMaterial({ color: 0x2c2c2f, roughness: 0.55, metalness: 0.3 });

/**
 * A model from its file, in the rider's paint. The files' maker names every material: painted bodywork
 * is Paint_<colour>, and all of it takes the rider's colour, so no panel is left in one the rider did
 * not choose (tests/unit/models.test.ts holds every file to this). A two-wheeler's seat, Seat_<colour>,
 * takes `seat` the same way and keeps its grain. The number plate is Plate.
 */
async function build(body: Body, paint: THREE.Material, seat: THREE.Color) {
  if (!read.has(body)) read.set(body, modelFile(body).then((file) => loader.parseAsync(file, "")).then((f) => f.scene));
  // a model that failed is forgotten, so the next time it is asked for it is tried again
  const g = (await read.get(body)!.catch((e: unknown) => { read.delete(body); throw e; })).clone(true);
  g.updateMatrixWorld(true);
  const plates: THREE.Mesh[] = [], seats: THREE.Material[] = [], bike = BODIES[body].wheels === 2;
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    const name = (o.material as THREE.Material).name;
    if (name.startsWith("Paint_")) o.material = paint;
    if (bike && name.startsWith("Seat_")) {
      // the file's seat is a picture of leather in one colour: the picture goes, its grain stays, and the colour is the stage's
      const own = (o.material as THREE.MeshStandardMaterial).clone();
      own.map = null;
      own.color = seat;
      seats.push(o.material = own);
    }
    if (name !== "Plate") return;
    // The file's plate shows a made-up number, cut from a sheet of them: the rider's is drawn over that
    // patch of the sheet. A car's two plates are one shape, so only the end the first corner is at is measured.
    const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, v = new THREE.Vector3(), one = new THREE.Box3(), patch = new THREE.Box2();
    const front = v.fromBufferAttribute(p, 0).applyMatrix4(o.matrixWorld).z > 0;
    for (let i = 0; i < p.count; i++) {
      patch.expandByPoint(new THREE.Vector2().fromBufferAttribute(uv, i));
      if (v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).z > 0 === front) one.expandByPoint(v);
    }
    one.getSize(v);
    o.userData = { aspect: v.x / Math.hypot(v.y, v.z), patch: [patch.min.x, patch.min.y, patch.max.x - patch.min.x, patch.max.y - patch.min.y] };
    o.material = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    plates.push(o);
  });
  const spot = FRONT_PLATES[body];
  if (spot) {
    const plate = new THREE.Mesh(longPlate, new THREE.MeshStandardMaterial({ roughness: 0.55 })), back = new THREE.Mesh(plateBack, backing);
    plate.position.set(0, spot[0], spot[1]);
    plate.rotation.x = -spot[2];
    back.position.z = -0.007;
    plate.add(back);
    // a plane counts up from its bottom edge, where a model file counts down from its top
    plate.userData = { aspect: LONG.w / LONG.h, patch: [0, 1, 1, -1] };
    g.add(plate);
    plates.push(plate);
  }
  g.userData = { plates, seats };
  return g;
}

/** A plate as text on white: one line where it is wide, two where it is not (a two-wheeler's). It fills `patch` of the texture: the left, top, width and height the model's plate reads from. */
function drawPlate(text: string, aspect: number, [left, top, wide, high]: number[]) {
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
  // a model file counts down from the top of a picture, as the canvas does
  texture.flipY = false;
  texture.repeat.set(1 / wide, 1 / high);
  texture.offset.set(-left / wide, -top / high);
  return texture;
}

/** `still`: the rider asked for reduced motion, so nothing turns or eases on its own. `onShow`: a shape's model is on the stage. */
export function createStage(canvas: HTMLCanvasElement, { still, onShow }: { still: boolean; onShow?: (body: Body) => void }) {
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

  const paint = new THREE.MeshPhysicalMaterial({ color: 0x888888, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 });
  const seat = new THREE.Color(SEAT);
  const look: Partial<Look> = {};
  /** The vehicle on stage: its size, and half its footprint's diagonal. */
  const size = new THREE.Vector3(1, 1, 1);
  let holder: THREE.Group | null = null, plates: THREE.Mesh[] = [], seats: THREE.Material[] = [], across = 1, dist = 5, token = 0, dirty = true, gone = false, raf = 0, last = 0, idle = 0;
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
      mat.map = drawPlate(look.plate, p.userData.aspect, p.userData.patch);
      mat.needsUpdate = true;
    }
    dirty = true;
  }

  function clear() {
    if (!holder) return;
    scene.remove(holder);
    // the shapes belong to the model's file, which is kept; only the plates' own material was made for this one
    for (const p of plates) { (p.material as THREE.MeshStandardMaterial).map?.dispose(); (p.material as THREE.Material).dispose(); }
    for (const s of seats) s.dispose();
    holder = null;
    seats = [];
    plates = [];
  }

  async function show(body: Body) {
    const mine = ++token;
    let model: THREE.Group;
    try {
      model = await build(body, paint, seat);
      // its shaders are made ready off to the side, so the frame that first draws it does not stall on them
      await renderer.compileAsync(model, camera, scene);
    } catch { if (mine === token) look.body = undefined; return; }
    if (mine !== token || gone) { for (const s of model.userData.seats as THREE.Material[]) s.dispose(); return; }
    const first = !holder;
    clear();
    // measured from the shapes themselves: the boxes around a model's turned parts reach below its tyres, and it would stand in the air above its shadow
    const box = new THREE.Box3().setFromObject(model, true), centre = box.getCenter(new THREE.Vector3());
    box.getSize(size);
    model.position.set(-centre.x, -box.min.y, -centre.z);
    holder = new THREE.Group();
    holder.add(model);
    scene.add(holder);
    plates = model.userData.plates as THREE.Mesh[];
    seats = model.userData.seats as THREE.Material[];
    wearPlates();
    onShow?.(body);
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
      for (const [key, color] of [["color", paint.color], ["seat", seat]] as const) {
        if (next[key] === look[key]) continue;
        const from = color.clone(), to = new THREE.Color(next[key]), first = look[key] === undefined;
        look[key] = next[key];
        animate(key, first ? 0 : 320, (t) => color.lerpColors(from, to, t));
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
      paint.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      room.texture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
