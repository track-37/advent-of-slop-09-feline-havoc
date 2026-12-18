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

const objects = new Objects(scene);
const escape = new Escape(scene);
const sound = new Sound();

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

// the kitchen gets its own pendant so the fish is visible from the doorway
const kitchenLight = new THREE.PointLight(0xffc080, 14, 11, 2);
kitchenLight.position.set(26, 7.2, 13.5);
scene.add(kitchenLight);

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
/** debug framing for screenshots: setView / clearView on window.__feline */
let camOverride: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
let userOrbitAt = -10;
const camTarget = new THREE.Vector3().copy(cat.pos).add(new THREE.Vector3(0, 0.75, 0));
const camPos = new THREE.Vector3();

let dragging = false;
let lastPX = 0;
let lastPY = 0;
let downPX = 0;
let downPY = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  lastPX = downPX = e.clientX;
  lastPY = downPY = e.clientY;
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
const endDrag = (e: PointerEvent): void => {
  // a tap that did not travel is an action press (swat / pounce)
  if (dragging && Math.hypot(e.clientX - downPX, e.clientY - downPY) < 6) input.queueAction();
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
  if (camOverride !== null) {
    camera.position.copy(camOverride.pos);
    camera.lookAt(camOverride.target);
    return;
  }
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
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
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

    const ci: CatInput = started
      ? { ...input.axes(), jump: input.consumeJump(), sneak: input.sneak }
      : { x: 0, z: 0, jump: false, sneak: false };
    acc += dt;
    let guard = 0;
    while (acc >= STEP && guard < 30) {
      cat.update(STEP, ci, world, camYaw);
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
  objects,
  escape,
  input,
  scene,
  camera,
  renderer,
  state: () => cat.state(),
  begin,
  setView: (p: number[], t: number[]) => {
    camOverride = { pos: new THREE.Vector3(p[0] as number, p[1] as number, p[2] as number), target: new THREE.Vector3(t[0] as number, t[1] as number, t[2] as number) };
  },
  clearView: () => {
    camOverride = null;
  },
};