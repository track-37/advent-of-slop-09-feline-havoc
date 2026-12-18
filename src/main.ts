// Feline havoc — round 1: the voxel engine, the log-cabin living room, and
// the cat. Timer, destruction and the escape chain arrive in later rounds.

import * as THREE from 'three';
import { buildAtlas } from './atlas';
import { buildCabin, buildDecor, ROOM } from './cabin';
import { Cat } from './cat';
import type { CatInput } from './cat';
import { Input } from './input';
import { buildChunkGeometry } from './mesher';
import { VoxelWorld } from './world';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

// --- renderer / scene -------------------------------------------------------
const container = document.createElement('div');
container.style.cssText = 'position:fixed;inset:0;overflow:hidden;background:#14101c;';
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
scene.background = new THREE.Color(0x38466b); // dusk sky, seen through the window

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);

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

// --- lights -------------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0x5a6b8f, 0x6b4a2c, 1.0);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xbfd0e8, 2.2);
sun.position.set(11, 9, -7);
sun.target.position.set(11, 1, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14;
sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14;
sun.shadow.camera.bottom = -14;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 45;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

const fireLight = new THREE.PointLight(0xff8a3a, 14, 9, 2);
fireLight.position.set(2.6, 1.6, 9.5);
scene.add(fireLight);

const lampLight = new THREE.PointLight(0xffb066, 30, 15, 2);
lampLight.position.set(11, 7.3, 8.5);
scene.add(lampLight);

// --- cat + input ---------------------------------------------------------------
const cat = new Cat();
cat.pos.set(12, 1, 6.8); // north of the coffee table, open rug
cat.facing = 0; // face the camera at spawn: the opening shot is the cat's face
scene.add(cat.group);

const input = new Input();
input.attach();

// --- camera rig -------------------------------------------------------------------
let camYaw = 0; // start looking north: window, tree and fire in one frame
let camPitch = 0.26;
let camDist = 5.0;
let userOrbitAt = -10;
const camTarget = new THREE.Vector3().copy(cat.pos).add(new THREE.Vector3(0, 0.75, 0));
const camPos = new THREE.Vector3();

let dragging = false;
let lastPX = 0;
let lastPY = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastPX = e.clientX;
  lastPY = e.clientY;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // inactive pointer: ignore, drag just will not capture
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastPX;
  const dy = e.clientY - lastPY;
  lastPX = e.clientX;
  lastPY = e.clientY;
  camYaw -= dx * 0.005;
  camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.12, 1.25);
  userOrbitAt = elapsed;
});
const endDrag = (): void => {
  dragging = false;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.002, 3, 6.5);
  },
  { passive: false },
);

function solidAtWorld(x: number, y: number, z: number): boolean {
  return world.solidAt(Math.floor(x), Math.floor(y), Math.floor(z));
}

function updateCamera(dt: number): void {
  // auto-follow behind the cat when it moves and the player has not orbited
  const hSpeed = Math.hypot(cat.vel.x, cat.vel.z);
  if (hSpeed > 0.4 && elapsed - userOrbitAt > 2.5) {
    const target = cat.facing + Math.PI;
    let d = target - camYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const max = 1.6 * dt;
    camYaw += Math.abs(d) <= max ? d : Math.sign(d) * max;
  }

  const desiredTarget = new THREE.Vector3(cat.pos.x, cat.pos.y + 0.75, cat.pos.z);
  camTarget.lerp(desiredTarget, 1 - Math.exp(-10 * dt));

  const cp = Math.cos(camPitch);
  const dirX = Math.sin(camYaw) * cp;
  const dirZ = Math.cos(camYaw) * cp;
  const dirY = Math.sin(camPitch);

  // pull the camera in when a wall is between it and the cat
  let dist = camDist;
  const step = 0.2;
  for (let t = camDist; t > 1.2; t -= step) {
    const px = camTarget.x + dirX * t;
    const py = camTarget.y + dirY * t;
    const pz = camTarget.z + dirZ * t;
    if (solidAtWorld(px, py, pz)) {
      dist = Math.max(1.2, t - step);
      break;
    }
  }

  camPos.set(camTarget.x + dirX * dist, camTarget.y + dirY * dist, camTarget.z + dirZ * dist);
  camera.position.lerp(camPos, firstFrame ? 1 : 1 - Math.exp(-12 * dt));
  firstFrame = false;
  camera.lookAt(camTarget);
}
let firstFrame = true;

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
      WASD / arrows — walk &nbsp;·&nbsp; Space — jump &nbsp;·&nbsp; Shift — sneak<br>
      drag — look around &nbsp;·&nbsp; scroll — zoom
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

// --- resize ---------------------------------------------------------------------------
function resize(): void {
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
resize();
new ResizeObserver(resize).observe(container);
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);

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
    if (dt > 0.05) dt = 0.05;
    elapsed += dt;

    const ci: CatInput = started
      ? { ...input.axes(), jump: input.consumeJump(), sneak: input.sneak }
      : { x: 0, z: 0, jump: false, sneak: false };
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 12) {
      cat.update(STEP, ci, world, camYaw);
      acc -= STEP;
      guard++;
    }
    if (guard >= 12) acc = 0;

    updateCamera(dt);

    // fireplace flicker
    fireLight.intensity = 1.5 + Math.sin(elapsed * 13) * 0.14 + Math.sin(elapsed * 7.3) * 0.1;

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
  scene,
  camera,
  renderer,
  state: () => cat.state(),
  begin,
};