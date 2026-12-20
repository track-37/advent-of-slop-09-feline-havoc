// Feline havoc — round 1: the voxel engine, the log-cabin living room, and
// the cat. Timer, destruction and the escape chain arrive in later rounds.

import * as THREE from 'three';
import { buildAtlas } from './atlas';
import { buildCabin, buildDecor, ROOM } from './cabin';
import { Cat } from './cat';
import type { CatInput } from './cat';
import { Input } from './input';
import { buildChunkGeometry } from './mesher';
import { Objects } from './objects';
import { Escape } from './escape';
import { Sound } from './audio';
import { VoxelWorld } from './world';
import { findPath, standY } from './path';
import type { Ornament, Toppler } from './objects';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

// --- renderer / scene -------------------------------------------------------
const container = document.createElement('div');
container.style.cssText = 'position:fixed;inset:0;overflow:hidden;background:#000;';
app.appendChild(container);

const canvas = document.createElement('canvas');
canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
container.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000); // pure black void around the dollhouse

// Fixed orientation: 45° yaw, ~37° elevation — the dollhouse corner view.
// Dragging pans the camera along its own screen axes (clamped); wheel or a
// two-finger pinch zooms the orthographic frustum.
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 250);
const CAM_TARGET = new THREE.Vector3(15.5, 2.2, 8.5);
const CAM_YAW = Math.PI / 4; // screen-relative WASD maps to this fixed view
const CAM_R = new THREE.Vector3(0.7071, 0, -0.7071); // screen right
const CAM_U = new THREE.Vector3(-0.4255, 0.7986, -0.4255); // screen up
const CAM_BASE = CAM_TARGET.clone();
{
  const el = (37 * Math.PI) / 180;
  const off = new THREE.Vector3(
    Math.cos(el) * 0.7071,
    Math.sin(el),
    Math.cos(el) * 0.7071,
  ).multiplyScalar(70);
  CAM_BASE.add(off);
  camera.position.copy(CAM_BASE);
  camera.lookAt(CAM_TARGET);
}
let zoom = 1;
let panX = 0;
let panY = 0;
let halfW = 18;
let halfH = 14.5;

/** The view centre may travel across the whole cutaway footprint at any zoom,
 *  so every corner stays reachable when zoomed in; with no margin the limit
 *  still keeps half the room on screen, so the void never takes the frame. */
function clampPan(): void {
  const mx = 17;
  const my = 13.8;
  panX = THREE.MathUtils.clamp(panX, -mx, mx);
  panY = THREE.MathUtils.clamp(panY, -my, my);
}

function applyCamera(): void {
  camera.position.copy(CAM_BASE).addScaledVector(CAM_R, panX).addScaledVector(CAM_U, panY);
}

function updateView(): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;
  const aspect = w / h;
  halfH = Math.max(14.5, 18.5 / aspect) / zoom;
  halfW = halfH * aspect;
  clampPan();
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
  applyCamera();
}

function panBy(dx: number, dy: number): void {
  const wpp = (2 * halfH) / Math.max(1, canvas.clientHeight);
  panX -= dx * wpp;
  panY += dy * wpp;
  clampPan();
  applyCamera();
}

function setZoom(z: number): void {
  zoom = THREE.MathUtils.clamp(z, 1, 2.5);
  updateView();
}

// --- world -------------------------------------------------------------------
const world = new VoxelWorld(ROOM.w, ROOM.h, ROOM.d);
buildCabin(world);

const atlasTex = new THREE.CanvasTexture(buildAtlas());
atlasTex.magFilter = THREE.NearestFilter;
atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
atlasTex.colorSpace = THREE.SRGBColorSpace;
atlasTex.anisotropy = 4;

const opaqueMat = new THREE.MeshLambertMaterial({ map: atlasTex, vertexColors: true });
const transparentMat = new THREE.MeshLambertMaterial({
  map: atlasTex,
  vertexColors: true,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
});
const basicMat = new THREE.MeshBasicMaterial({ map: atlasTex });

interface ChunkMeshes {
  opaque: THREE.Mesh | null;
  transparent: THREE.Mesh | null;
  basic: THREE.Mesh | null;
}
const chunkMeshes = new Map<number, ChunkMeshes>();

function rebuildChunk(ci: number): void {
  const old = chunkMeshes.get(ci);
  if (old !== undefined) {
    for (const m of [old.opaque, old.transparent, old.basic]) {
      if (m !== null) {
        scene.remove(m);
        m.geometry.dispose();
      }
    }
  }
  const bounds = world.chunkBounds(ci);
  const geo = buildChunkGeometry(world, bounds);
  const entry: ChunkMeshes = { opaque: null, transparent: null, basic: null };
  if (geo.opaque !== null) {
    const m = new THREE.Mesh(geo.opaque, opaqueMat);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    entry.opaque = m;
  }
  if (geo.transparent !== null) {
    const m = new THREE.Mesh(geo.transparent, transparentMat);
    m.receiveShadow = true;
    scene.add(m);
    entry.transparent = m;
  }
  if (geo.basic !== null) {
    const m = new THREE.Mesh(geo.basic, basicMat);
    scene.add(m);
    entry.basic = m;
  }
  chunkMeshes.set(ci, entry);
}

for (let ci = 0; ci < world.chunkCount; ci++) rebuildChunk(ci);
world.dirty.clear();

scene.add(buildDecor(scene));

const objects = new Objects(scene);
const escape = new Escape(scene);
const sound = new Sound();

// --- lights -------------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0x5a6b8f, 0x6b4a2c, 2.4);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xbfd0e8, 3.0);
sun.position.set(11, 9, -7);
sun.target.position.set(11, 1, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -20;
sun.shadow.camera.right = 20;
sun.shadow.camera.top = 20;
sun.shadow.camera.bottom = -20;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

const fireLight = new THREE.PointLight(0xff8a3a, 30, 10, 2);
fireLight.position.set(2.6, 1.6, 9.5);
scene.add(fireLight);

const lampLight = new THREE.PointLight(0xffb066, 100, 20, 2);
lampLight.position.set(13, 5.5, 9);
scene.add(lampLight);

// the doorway stub gets its own light so the bar and pegs read as the lock
const doorLight = new THREE.PointLight(0xffc080, 26, 11, 2);
doorLight.position.set(19.5, 4.2, 13.5);
scene.add(doorLight);

// the kitchen gets its own pendant so the fish is visible from the doorway
const kitchenLight = new THREE.PointLight(0xffc080, 55, 14, 2);
kitchenLight.position.set(26, 4.5, 13.5);
scene.add(kitchenLight);

// --- cat + input ---------------------------------------------------------------
const cat = new Cat();
cat.pos.set(13.5, 1, 11); // open rug, clear of the table from the iso camera
cat.facing = Math.PI / 4; // face the camera at spawn: the opening shot is the cat's face
scene.add(cat.group);

const input = new Input();
input.attach();

// --- tap-to-move: raycast the tap into the voxel world, A* the cat there -----
const raycaster = new THREE.Raycaster();
let downX = 0;
let downY = 0;
const activePointers = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
let multiTouch = false;
const twoPointers = (): { ax: number; ay: number; bx: number; by: number } | null => {
  const v = [...activePointers.values()];
  const a = v[0];
  const b = v[1];
  if (a === undefined || b === undefined) return null;
  return { ax: a.x, ay: a.y, bx: b.x, by: b.y };
};
canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    downX = e.clientX;
    downY = e.clientY;
    multiTouch = false;
  } else if (activePointers.size === 2) {
    multiTouch = true;
    const t = twoPointers();
    if (t !== null) pinchDist = Math.hypot(t.ax - t.bx, t.ay - t.by);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const prev = activePointers.get(e.pointerId);
  if (prev === undefined) return;
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    panBy(dx, dy); // drag to pan; a tap never travels this far
  } else if (activePointers.size === 2) {
    const t = twoPointers();
    if (t !== null) {
      const d = Math.hypot(t.ax - t.bx, t.ay - t.by);
      if (pinchDist > 0 && d > 0) setZoom((zoom * d) / pinchDist);
      pinchDist = d;
    }
  }
});
const endPointer = (e: PointerEvent): void => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinchDist = 0;
  if (activePointers.size > 0) return;
  // a tap that did not travel sends the cat; a drag or pinch does nothing
  if (!started || multiTouch) return;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
  tapToPath(e.clientX, e.clientY);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.0012));
  },
  { passive: false },
);

// --- tap-to-act: tapping an object walks the cat over and acts on arrival ----
type Pending =
  | { kind: 'orn'; o: Ornament; spot: THREE.Vector3; holdT: number }
  | { kind: 'pickup'; o: Ornament; spot: THREE.Vector3 }
  | { kind: 'topple'; t: Toppler; spot: THREE.Vector3 }
  | { kind: 'bar'; spot: THREE.Vector3; jumpArmed: boolean }
  | { kind: 'stash'; spot: THREE.Vector3 };
let pending: Pending | null = null;

const isDesc = (o: THREE.Object3D, root: THREE.Object3D): boolean => {
  let p: THREE.Object3D | null = o;
  while (p !== null) {
    if (p === root) return true;
    p = p.parent;
  }
  return false;
};

/** standable column within one tile of (x,z), preferring a height that puts
 *  the cat's head near the ornament's height */
function standSpotNear(
  x: number,
  z: number,
  nearY: number,
): { col: [number, number]; y: number; score: number } | null {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  let best: { col: [number, number]; y: number; score: number } | null = null;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const y = standY(world, cx + dx, cz + dz);
      if (y <= 0) continue;
      const score = Math.abs(y - (nearY - 1.2)) + Math.hypot(dx, dz) * 0.3;
      if (best === null || score < best.score) best = { col: [cx + dx, cz + dz], y, score };
    }
  }
  return best;
}

function tapToPath(cx: number, cy: number): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const ndc = new THREE.Vector2(
    ((cx - rect.left) / rect.width) * 2 - 1,
    -((cy - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  pending = null;
  const from = { x: cat.pos.x, y: cat.pos.y, z: cat.pos.z };

  // interactive meshes first: the bar, the fish, the stash, the ornaments
  const targets: THREE.Object3D[] = [];
  if (escape.barState === 'pegged') targets.push(escape.bar);
  if (!escape.fishTaken) targets.push(escape.fish);
  targets.push(escape.stashBox);
  for (const o of objects.ornaments) {
    if (o.state === 'hung' || o.state === 'wobble' || o.state === 'rest') targets.push(o.mesh);
  }
  for (const t of objects.topplers) {
    if (t.state === 'standing') targets.push(t.group);
  }
  for (const hit of raycaster.intersectObjects(targets, true)) {
    const o = hit.object;
    if (o === escape.bar) {
      // the cat-tree platform edge is exactly bar height: no timing needed;
      // if that is out of reach, fall back to a jump-swat on the floor
      let path = findPath(world, from, { x: 19, y: 3, z: 13 });
      let spot = new THREE.Vector3(19.5, 3, 13.5);
      if (path === null || path.length === 0) {
        path = findPath(world, from, { x: 20, y: 1, z: 13 });
        spot = new THREE.Vector3(20.5, 1, 13.5);
      }
      if (path !== null && path.length > 0) {
        cat.setPath(path);
        pending = { kind: 'bar', spot, jumpArmed: false };
      }
      return;
    }
    if (isDesc(o, escape.fish)) {
      let path = findPath(world, from, { x: 28, y: 4, z: 13 });
      if (path === null || path.length === 0) {
        // door still shut: walk the cat to the doorway so the lock is visible
        path = findPath(world, from, { x: 20, y: 1, z: 13 });
      }
      if (path !== null && path.length > 0) cat.setPath(path);
      return;
    }
    if (isDesc(o, escape.stashBox)) {
      for (const [sx, sz] of [[13, 2], [14, 2], [13, 3], [14, 3], [12, 2], [14, 4]] as const) {
        const y = standY(world, sx, sz);
        if (y <= 0) continue;
        const path = findPath(world, from, { x: sx, y, z: sz });
        if (path !== null && path.length > 0) {
          cat.setPath(path);
          pending = { kind: 'stash', spot: new THREE.Vector3(sx + 0.5, y, sz + 0.5) };
          return;
        }
      }
      return;
    }
    const orn = objects.ornaments.find((q) => q.mesh === o || q.mesh === o.parent);
    if (orn !== undefined && (orn.state === 'hung' || orn.state === 'wobble' || orn.state === 'rest')) {
      const sp = standSpotNear(orn.mesh.position.x, orn.mesh.position.z, orn.mesh.position.y);
      if (sp !== null) {
        const path = findPath(world, from, { x: sp.col[0], y: sp.y, z: sp.col[1] });
        if (path !== null && path.length > 0) {
          cat.setPath(path);
          pending =
            orn.state === 'rest'
              ? { kind: 'pickup', o: orn, spot: new THREE.Vector3(sp.col[0] + 0.5, sp.y, sp.col[1] + 0.5) }
              : { kind: 'orn', o: orn, spot: new THREE.Vector3(sp.col[0] + 0.5, sp.y, sp.col[1] + 0.5), holdT: 0 };
        }
      }
      return;
    }
    const top = objects.topplers.find((q) => q.group === o || isDesc(o, q.group));
    if (top !== undefined && top.state === 'standing') {
      const sp = standSpotNear(top.group.position.x, top.group.position.z, 1.2);
      if (sp !== null) {
        const path = findPath(world, from, { x: sp.col[0], y: sp.y, z: sp.col[1] });
        if (path !== null && path.length > 0) {
          cat.setPath(path);
          pending = { kind: 'topple', t: top, spot: new THREE.Vector3(sp.col[0] + 0.5, sp.y, sp.col[1] + 0.5) };
        }
      }
      return;
    }
    // first hit is not interactive: fall through and walk to it
    break;
  }

  // march the ray through the voxel grid: the first solid cell is the tap
  const ro = raycaster.ray.origin;
  const rd = raycaster.ray.direction;
  let hx = -1;
  let hy = -1;
  let hz = -1;
  for (let t = 0; t < 160; t += 0.05) {
    const bx = Math.floor(ro.x + rd.x * t);
    const by = Math.floor(ro.y + rd.y * t);
    const bz = Math.floor(ro.z + rd.z * t);
    if (world.solidAt(bx, by, bz)) {
      hx = bx;
      hy = by;
      hz = bz;
      break;
    }
  }
  if (hx < 0) return; // tapped the sky
  const path = findPath(world, from, { x: hx, y: hy + 1, z: hz });
  if (path !== null && path.length > 0) cat.setPath(path);
}

/** Arrived at a tapped object's spot: perform the action it stands for. */
function runPending(p: Pending, dt: number): void {
  if (p.kind === 'orn') {
    const o = p.o;
    if (o.state === 'shattered' || o.state === 'falling' || o.state === 'rest') {
      pending = null;
      return;
    }
    cat.facing = Math.atan2(o.mesh.position.x - cat.pos.x, o.mesh.position.z - cat.pos.z);
    if (o.state === 'hung') {
      objects.swat(o, cat.facing); // the test tap: wobble
      p.holdT = 0.55;
    } else if (o.state === 'wobble') {
      p.holdT -= dt;
      if (p.holdT <= 0) {
        objects.swat(o, cat.facing); // the second beat: knock
        pending = null;
      }
    }
    return;
  }
  if (p.kind === 'pickup') {
    const o = p.o;
    if (o.state !== 'rest' || escape.carried !== null) {
      pending = null;
      return;
    }
    cat.facing = Math.atan2(o.mesh.position.x - cat.pos.x, o.mesh.position.z - cat.pos.z);
    o.state = 'carried';
    escape.carried = { mesh: o.mesh, points: o.points, name: o.kind };
    sound.purr();
    pending = null;
    return;
  }
  if (p.kind === 'topple') {
    const t = p.t;
    if (t.state !== 'standing') {
      pending = null;
      return;
    }
    cat.facing = Math.atan2(t.group.position.x - cat.pos.x, t.group.position.z - cat.pos.z);
    objects.knockToppler(t);
    pending = null;
    return;
  }
  if (p.kind === 'bar') {
    if (escape.barState !== 'pegged') {
      pending = null;
      return;
    }
    cat.facing = Math.PI / 2; // face the stub
    if (cat.pos.y < 2.5) {
      // floor spot: jump, then swat at the top of the arc
      if (!p.jumpArmed && cat.grounded) {
        p.jumpArmed = true;
        input.queueJump();
      }
      if (p.jumpArmed && !cat.grounded && cat.pos.y > 2.4) {
        escape.swatBar(cat.facing);
        pending = null;
      }
    } else if (escape.barTargetable(objects.headPos(cat.pos, cat.facing, new THREE.Vector3()))) {
      escape.swatBar(cat.facing);
      pending = null;
    }
    return;
  }
  // stash
  if (escape.carried === null) {
    pending = null;
    return;
  }
  if (escape.carryAction(cat) === 'stashed') sound.purr();
  pending = null;
}

// --- overlay ------------------------------------------------------------------------
const overlay = document.createElement('div');
overlay.style.cssText = [
  'position:fixed;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;',
  'background:rgba(14,10,16,0.55);font-family:system-ui,sans-serif;color:#f0e6d2;',
  'transition:opacity 0.5s ease;',
].join('');
overlay.innerHTML = `
  <div style="max-width:34rem;margin:1rem;padding:1.6rem 1.8rem;background:rgba(26,20,16,0.92);
              border:1px solid rgba(217,169,47,0.25);border-radius:12px;text-align:center;">
    <h1 style="margin:0 0 0.4rem;font-size:2rem;letter-spacing:0.02em;">Feline havoc</h1>
    <p style="margin:0 0 1rem;line-height:1.5;color:#d8c9ae;">
      The humans come home in five minutes. The fish is in the kitchen.<br>
      You are the cat. Make a mess on the way.
    </p>
    <p style="margin:0 0 1.2rem;font-size:0.85rem;color:#a99878;line-height:1.6;">
      tap anything — the cat walks over and acts: ornaments, the drop bar,<br>
      the fish, resting baubles, the stash box &nbsp;·&nbsp; drag — pan · scroll / pinch — zoom<br>
      WASD / Space / E still work &nbsp;·&nbsp; H — sniff for a hint
    </p>
    <button id="begin" style="font:inherit;font-weight:700;padding:0.6rem 1.6rem;border-radius:8px;
            border:none;background:#b8232f;color:#f6ecd6;cursor:pointer;">Begin the havoc</button>
  </div>`;
container.appendChild(overlay);

let started = false;
function begin(): void {
  if (started) return;
  started = true;
  input.enabled = true;
  sound.unlock();
  overlay.style.opacity = '0';
  overlay.style.pointerEvents = 'none';
  window.setTimeout(() => {
    overlay.style.display = 'none';
  }, 550);
}
const beginBtn = overlay.querySelector<HTMLButtonElement>('#begin');
if (beginBtn !== null) beginBtn.addEventListener('click', begin);
overlay.addEventListener('pointerdown', begin);
window.addEventListener('keydown', (e) => {
  if (!started && (e.code === 'Space' || e.code === 'Enter')) begin();
});
// any first gesture unlocks audio, even before the button
window.addEventListener(
  'pointerdown',
  () => {
    sound.unlock();
  },
  { once: true },
);

// --- hint pill ("cat instinct") --------------------------------------------------
const hintBtn = document.createElement('button');
hintBtn.textContent = 'sniff · H';
hintBtn.style.cssText = [
  'position:fixed;top:48px;left:50%;transform:translateX(-50%);z-index:19;',
  'padding:0.3rem 0.9rem;border-radius:999px;border:1px solid rgba(217,169,47,0.35);',
  'background:rgba(26,20,16,0.8);color:#e2ab2f;font:700 0.75rem/1.2 system-ui,sans-serif;',
  'cursor:pointer;touch-action:none;',
].join('');
hintBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  input.queueHint();
});
container.appendChild(hintBtn);

// --- touch controls (coarse pointers only) ------------------------------------
const coarse = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (coarse) {
  const ui = document.createElement('div');
  ui.style.cssText =
    'position:fixed;inset:0;z-index:19;pointer-events:none;font-family:system-ui,sans-serif;';
  ui.innerHTML = `
    <div id="stick" style="position:absolute;left:22px;bottom:26px;width:128px;height:128px;border-radius:50%;background:rgba(26,20,16,0.55);border:2px solid rgba(217,169,47,0.35);pointer-events:auto;touch-action:none;">
      <div id="knob" style="position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(217,169,47,0.75);"></div>
    </div>
    <button id="act" style="position:absolute;right:26px;bottom:34px;width:92px;height:92px;border-radius:50%;border:2px solid rgba(217,169,47,0.4);background:rgba(184,35,47,0.85);color:#f6ecd6;font:700 1rem system-ui;pointer-events:auto;touch-action:none;">swat</button>
    <button id="jmp" style="position:absolute;right:44px;bottom:140px;width:72px;height:72px;border-radius:50%;border:2px solid rgba(217,169,47,0.4);background:rgba(26,20,16,0.7);color:#f0e6d2;font:700 0.85rem system-ui;pointer-events:auto;touch-action:none;">jump</button>
    <button id="snk" style="position:absolute;right:132px;bottom:44px;width:60px;height:60px;border-radius:50%;border:2px solid rgba(217,169,47,0.4);background:rgba(26,20,16,0.7);color:#f0e6d2;font:700 0.75rem system-ui;pointer-events:auto;touch-action:none;">sneak</button>`;
  container.appendChild(ui);

  const stickEl = ui.querySelector<HTMLElement>('#stick');
  const knobEl = ui.querySelector<HTMLElement>('#knob');
  if (stickEl !== null && knobEl !== null) {
    let stickId = -1;
    const moveStick = (e: PointerEvent): void => {
      const r = stickEl.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const rad = r.width / 2;
      let dx = (e.clientX - cx) / rad;
      let dy = (e.clientY - cy) / rad;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      input.setTouch(dx, -dy);
      knobEl.style.transform = `translate(${dx * rad * 0.55}px, ${dy * rad * 0.55}px)`;
    };
    const endStick = (e: PointerEvent): void => {
      if (e.pointerId !== stickId) return;
      stickId = -1;
      input.setTouch(0, 0);
      knobEl.style.transform = '';
    };
    stickEl.addEventListener('pointerdown', (e) => {
      stickId = e.pointerId;
      try {
        stickEl.setPointerCapture(e.pointerId);
      } catch {
        // inactive pointer
      }
      moveStick(e);
    });
    stickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === stickId) moveStick(e);
    });
    stickEl.addEventListener('pointerup', endStick);
    stickEl.addEventListener('pointercancel', endStick);
  }

  const actEl = ui.querySelector<HTMLButtonElement>('#act');
  const jmpEl = ui.querySelector<HTMLButtonElement>('#jmp');
  const snkEl = ui.querySelector<HTMLButtonElement>('#snk');
  actEl?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.queueAction();
  });
  jmpEl?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.queueJump();
  });
  snkEl?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    input.setSneak(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
    snkEl?.addEventListener(ev, () => input.setSneak(false));
  }
}

// --- resize ---------------------------------------------------------------------------
function resize(): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  updateView();
}
resize();
new ResizeObserver(resize).observe(container);
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);

// --- HUD ------------------------------------------------------------------------
const hud = document.createElement('div');
hud.id = 'hud';
hud.style.cssText = [
  'position:fixed;top:10px;left:10px;z-index:20;',
  'background:rgba(26,20,16,0.85);border:1px solid rgba(217,169,47,0.25);border-radius:8px;',
  'padding:0.35rem 0.7rem;font:700 0.8125rem/1.2 system-ui,sans-serif;color:#f0e6d2;',
  'letter-spacing:0.02em;pointer-events:none;',
].join('');
container.appendChild(hud);
// on narrow screens the badge nav spans the full width: drop the HUD below it
const hudStyle = document.createElement('style');
hudStyle.textContent = '@media (max-width: 700px) { #hud { top: 48px; } }';
container.appendChild(hudStyle);
let hudLast = '';
let prevTime = 300;
function playEvent(e: string): void {
  if (e === 'tick') sound.tick();
  else if (e === 'shatter') sound.shatter();
  else if (e === 'creak') sound.creak();
  else if (e === 'thudBig') sound.thudBig();
  else if (e === 'win') sound.fanfare();
  else if (e === 'timeout') {
    sound.cue('door');
    sound.thudBig();
  } else if (e.startsWith('knock:')) sound.whoosh();
  else if (e.startsWith('bounce:')) {
    const kind = e.slice(7) as 'glass' | 'wood' | 'gold';
    if (kind !== 'glass') sound.bounce(kind);
  }
}
function fmtClock(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
function updateHud(): void {
  const total = Math.max(0, objects.score + escape.bonus);
  const combo = objects.comboT > 0 && objects.comboMult > 1 ? ` ×${objects.comboMult}` : '';
  const s = `⏱ ${fmtClock(escape.timeLeft)} · ${objects.knocked}/${objects.ornaments.length}${combo} · score ${total}`;
  if (s !== hudLast) {
    hudLast = s;
    hud.textContent = s;
  }
  const t = escape.timeLeft;
  hud.style.color = t > 180 ? '#f0e6d2' : t > 60 ? '#e2ab2f' : t > 20 ? '#ff8a3a' : '#ff5040';
}

function nearestResting(objects: Objects, head: THREE.Vector3) {
  let best: (typeof objects.ornaments)[number] | null = null;
  let bd = 0.85;
  for (const o of objects.ornaments) {
    if (o.state !== 'rest') continue;
    const d = o.mesh.position.distanceTo(head);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

/** One action press, in priority order: stash/drop, swat, bar, pick up, pounce. */
function doAction(): void {
  const head = objects.headPos(cat.pos, cat.facing, new THREE.Vector3());
  if (escape.carried !== null) {
    const r = escape.carryAction(cat);
    if (r === 'stashed') sound.purr();
    return;
  }
  const target = objects.findTarget(cat.pos, cat.facing);
  if (target !== null) {
    const r = objects.swat(target, cat.facing);
    return;
  }
  if (escape.barTargetable(head)) {
    escape.swatBar(cat.facing);
    return;
  }
  const rest = nearestResting(objects, head);
  if (rest !== null) {
    rest.state = 'carried';
    escape.carried = { mesh: rest.mesh, points: rest.points, name: rest.kind };
    return;
  }
  cat.pounce();
  sound.whoosh();
}

// --- ending card -------------------------------------------------------------------
const endOverlay = document.createElement('div');
endOverlay.style.cssText = [
  'position:fixed;inset:0;z-index:21;display:none;align-items:center;justify-content:center;',
  'background:rgba(10,8,12,0.72);font-family:system-ui,sans-serif;color:#f0e6d2;',
].join('');
container.appendChild(endOverlay);
let endShown = false;
function showEnding(): void {
  if (endShown || escape.ended === null) return;
  endShown = true;
  const win = escape.ended === 'win';
  const total = Math.max(0, objects.score + escape.bonus);
  endOverlay.innerHTML = `
    <div style="max-width:32rem;margin:1rem;padding:1.6rem 1.8rem;background:rgba(26,20,16,0.95);
                border:1px solid rgba(217,169,47,0.25);border-radius:12px;text-align:center;">
      <h1 style="margin:0 0 0.5rem;font-size:1.7rem;">${win ? 'The fish. At last.' : 'Caught mid-swat.'}</h1>
      <p style="margin:0 0 1rem;line-height:1.5;color:#d8c9ae;">
        ${win
          ? 'The humans came home to an open door, a dropped bar and a very clean plate.'
          : 'The humans came home. The cat was mid-air, mid-mischief. The fish stays on the counter as a cautionary tale.'}
      </p>
      <p style="margin:0 0 0.4rem;font-size:0.85rem;color:#a99878;">
        ${win ? `${fmtClock(300 - escape.timeLeft)} on the clock` : 'five minutes up'}
        · ornaments ${objects.knocked}/${objects.ornaments.length}
        · stashed ${escape.stashed}
        · mid-air swats ${objects.midAirSwats}
      </p>
      <p style="margin:0 0 1.2rem;font-size:1.4rem;font-weight:700;color:#e2ab2f;">score ${total}</p>
      <button id="again" style="font:inherit;font-weight:700;padding:0.6rem 1.6rem;border-radius:8px;
              border:none;background:#b8232f;color:#f6ecd6;cursor:pointer;">Run it again</button>
    </div>`;
  endOverlay.style.display = 'flex';
  const again = endOverlay.querySelector<HTMLButtonElement>('#again');
  if (again !== null) again.addEventListener('click', () => location.reload());
}

// --- loop --------------------------------------------------------------------------------
const STEP = 1 / 120;
let elapsed = 0;
let last = performance.now();
let acc = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  try {
    let dt = (now - last) / 1000;
    last = now;
    // clamp for tab-switch spikes; the fixed substep and the guard below keep
    // catch-up bounded, so slow devices still run near real time
    if (dt > 0.25) dt = 0.25;
    elapsed += dt;

    if (started) {
      const ax = input.axes();
      if (Math.hypot(ax.x, ax.z) > 0.05) pending = null; // the player takes over
    }
    const ci: CatInput = started
      ? { ...input.axes(), jump: input.consumeJump(), sneak: input.sneak }
      : { x: 0, z: 0, jump: false, sneak: false };
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 30) {
      cat.update(STEP, ci, world, CAM_YAW);
      if (started && escape.ended === null && input.consumeAction()) doAction();
      acc -= STEP;
      guard++;
    }
    if (guard >= 30) acc = 0;

    // --- objects + escape: targeting, physics, clock ---
    escape.update(dt, cat, world, started);
    const target = objects.findTarget(cat.pos, cat.facing);
    objects.setTargetHighlight(target);
    if (cat.pounceT > 0) objects.midAirBat(cat.pos, cat.facing);
    objects.update(dt);
    // tap-to-act: once the cat arrives at the spot a tap named, act on it
    if (pending !== null && started && escape.ended === null) {
      const spot = pending.spot;
      const d = Math.hypot(cat.pos.x - spot.x, cat.pos.z - spot.z);
      if (cat.path === null) {
        if (d < 0.5 && Math.abs(cat.pos.y - spot.y) < 0.7) runPending(pending, dt);
        else pending = null; // path abandoned, or the target stopped existing
      }
    }
    if (started && escape.ended === null && input.consumeHint()) {
      escape.hint();
      escape.bonus -= 10; // instinct is not free
      sound.sniff();
    }
    for (const e of objects.events.splice(0)) playEvent(e);
    for (const e of escape.events.splice(0)) playEvent(e);
    const tl = escape.timeLeft;
    if (prevTime > 60 && tl <= 60) sound.cue('car');
    if (prevTime > 30 && tl <= 30) sound.cue('steps');
    if (prevTime > 10 && tl <= 10) sound.cue('door');
    prevTime = tl;
    sound.updateMusic(Math.min(2, Math.floor(objects.knocked / 6) + (objects.comboMult > 1 ? 1 : 0)));
    updateHud();
    showEnding();

    // fireplace flicker
    fireLight.intensity = 30 + Math.sin(elapsed * 13) * 3 + Math.sin(elapsed * 7.3) * 2;

    // remesh knocked-out chunks
    if (world.dirty.size > 0) {
      for (const ci2 of world.dirty) rebuildChunk(ci2);
      world.dirty.clear();
    }

    renderer.render(scene, camera);
  } catch (err) {
    const w = window as unknown as { lastFrameError?: string };
    w.lastFrameError = err instanceof Error ? (err.stack ?? err.message) : String(err);
  }
}
requestAnimationFrame(frame);

// --- debug handle (headless tests) ------------------------------------------------------
const w = window as unknown as {
  __feline?: Record<string, unknown>;
};
w.__feline = {
  world,
  cat,
  objects,
  escape,
  input,
  scene,
  camera,
  renderer,
  state: () => cat.state(),
  begin,
  /** debug: raw pathfinder for headless route tests */
  findPath: (from: { x: number; y: number; z: number }, goal: { x: number; y: number; z: number }) =>
    findPath(world, from, goal),
  /** world -> client pixels, for headless tap tests */
  w2s: (x: number, y: number, z: number): { x: number; y: number } => {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    return {
      x: r.left + ((v.x + 1) / 2) * r.width,
      y: r.top + ((1 - v.y) / 2) * r.height,
    };
  },
};