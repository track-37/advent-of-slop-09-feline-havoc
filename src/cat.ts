// The orange tabby: a box rig with smooth procedural animation, AABB physics
// against the voxel world, and a pacer gait (real cats move same-side pairs
// together). Feet sit at group origin; the model faces +Z.

import * as THREE from 'three';
import type { VoxelWorld } from './world';

const COL = {
  orange: 0xc9762b,
  dark: 0x9a5520,
  cream: 0xead9bd,
  pink: 0xd98f8f,
  amber: 0xd9a13a,
};

const matCache = new Map<number, THREE.MeshLambertMaterial>();
function mat(color: number): THREE.MeshLambertMaterial {
  let m = matCache.get(color);
  if (m === undefined) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
}

function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.castShadow = true;
  return m;
}

export interface CatInput {
  /** -1..1 strafe, camera-relative */
  x: number;
  /** -1..1 forward, camera-relative */
  z: number;
  jump: boolean;
  sneak: boolean;
}

export interface CatState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  grounded: boolean;
  speed: number;
  facing: number;
}

const WALK = 2.3;
const SNEAK = 1.05;
const GRAVITY = 22;
// double-height jump (user ask): height = v^2 / 2g = 2.49 blocks
const JUMP_V = 10.46;
const COYOTE = 0.1;
const JUMP_BUFFER = 0.14;

// collision box half-extents and height
const HX = 0.17;
const HZ = 0.17;
const CH = 0.52;

export class Cat {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly tailSegs: THREE.Group[] = [];
  private readonly earL: THREE.Mesh;
  private readonly earR: THREE.Mesh;

  pos = new THREE.Vector3(11.5, 1.0, 9.5);
  vel = new THREE.Vector3();
  grounded = true;
  /** pounce state: lunge window and cooldown */
  pounceT = 0;
  pounceCd = 0;
  facing = Math.PI; // face the room (south) at spawn
  private gait = 0;
  private coyote = 0;
  private jumpBuf = 0;
  private squash = 0;
  private idleTime = 0;
  private idleHeadTarget = 0;
  private idleHeadTimer = 3;
  private earTwitch = 0;
  private earTimer = 2.5;

  constructor() {
    const g = this.group;
    g.add(this.body);

    // torso
    const torso = box(0.3, 0.26, 0.5, COL.orange);
    torso.position.set(0, 0.42, -0.02);
    this.body.add(torso);
    const chest = box(0.24, 0.18, 0.16, COL.cream);
    chest.position.set(0, 0.36, 0.2);
    this.body.add(chest);
    // tabby stripes on the back
    for (const z of [-0.14, -0.02, 0.1]) {
      const s = box(0.31, 0.045, 0.055, COL.dark);
      s.position.set(0, 0.555, z);
      this.body.add(s);
    }

    // head
    this.headGroup.position.set(0, 0.56, 0.24);
    this.body.add(this.headGroup);
    const head = box(0.26, 0.24, 0.22, COL.orange);
    this.headGroup.add(head);
    const muzzle = box(0.13, 0.09, 0.07, COL.cream);
    muzzle.position.set(0, -0.05, 0.13);
    this.headGroup.add(muzzle);
    const nose = box(0.045, 0.03, 0.025, COL.pink);
    nose.position.set(0, -0.02, 0.165);
    this.headGroup.add(nose);
    for (const sx of [-1, 1]) {
      const eye = box(0.05, 0.055, 0.02, COL.amber);
      eye.position.set(sx * 0.075, 0.02, 0.112);
      this.headGroup.add(eye);
    }
    this.earL = box(0.075, 0.1, 0.035, COL.orange);
    this.earL.position.set(-0.085, 0.155, -0.01);
    this.earL.rotation.z = 0.18;
    this.headGroup.add(this.earL);
    this.earR = box(0.075, 0.1, 0.035, COL.orange);
    this.earR.position.set(0.085, 0.155, -0.01);
    this.earR.rotation.z = -0.18;
    this.headGroup.add(this.earR);

    // legs: hips at front/back, same-side pairs share a gait phase (pace)
    const hips: Array<[number, number, number]> = [
      [-0.105, 0.35, 0.16], // front left
      [0.105, 0.35, 0.16], // front right
      [-0.105, 0.35, -0.18], // back left
      [0.105, 0.35, -0.18], // back right
    ];
    for (const [hx, hy, hz] of hips) {
      const hip = new THREE.Group();
      hip.position.set(hx, hy, hz);
      const leg = box(0.085, 0.3, 0.095, COL.orange);
      leg.position.set(0, -0.15, 0);
      hip.add(leg);
      const paw = box(0.085, 0.06, 0.1, COL.cream);
      paw.position.set(0, -0.32, 0.005);
      hip.add(paw);
      this.body.add(hip);
      this.legs.push(hip);
    }

    // tail: three chained segments
    let parent: THREE.Object3D = this.body;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0.48 : 0, i === 0 ? -0.27 : -0.14);
      const m = box(0.07, 0.07, 0.14, i === 2 ? COL.dark : COL.orange);
      m.position.set(0, 0, -0.07);
      seg.add(m);
      parent.add(seg);
      this.tailSegs.push(seg);
      parent = seg;
    }
  }

  /** Collision test of the cat box at (px,py,pz). The epsilon keeps a box
   *  resting exactly on a voxel top from counting that voxel as overlapping. */
  private collides(world: VoxelWorld, px: number, py: number, pz: number): boolean {
    const EPS = 0.001;
    const x0 = Math.floor(px - HX + EPS);
    const x1 = Math.floor(px + HX - EPS);
    const y0 = Math.floor(py + EPS);
    const y1 = Math.floor(py + CH - EPS);
    const z0 = Math.floor(pz - HZ + EPS);
    const z1 = Math.floor(pz + HZ - EPS);
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) if (world.solidAt(x, y, z)) return true;
    return false;
  }

  private moveAxis(world: VoxelWorld, axis: 'x' | 'y' | 'z', delta: number): void {
    const p = this.pos;
    const old = p[axis];
    p[axis] = old + delta;
    if (!this.collides(world, p.x, p.y, p.z)) return;

    // horizontal step assist: cats step onto one-block ledges when grounded
    if (axis !== 'y' && this.grounded) {
      const raisedY = Math.floor(p.y) + 1;
      if (raisedY - p.y <= 1.05) {
        const oldY = p.y;
        p.y = raisedY;
        if (!this.collides(world, p.x, p.y, p.z)) return; // stepped up cleanly
        p.y = oldY;
      }
    }

    p[axis] = old;
    if (axis === 'y') {
      if (delta < 0) {
        this.grounded = true;
        this.vel.y = 0;
        // snap to the top of the block we landed on: the penetrated position
        // tells us which layer we fell into, not the reverted one
        const penetrated = old + delta;
        p.y = Math.floor(penetrated) + 1;
        if (this.collides(world, p.x, p.y, p.z)) p.y = old; // rare: keep old
      } else {
        this.vel.y = 0;
      }
    } else if (axis === 'x') {
      this.vel.x = 0;
    } else {
      this.vel.z = 0;
    }
  }

  /** A lunge: horizontal burst, small hop if grounded. Returns false on cooldown. */
  pounce(): boolean {
    if (this.pounceCd > 0) return false;
    this.pounceCd = 0.7;
    this.pounceT = 0.35;
    this.vel.x += Math.sin(this.facing) * 4.2;
    this.vel.z += Math.cos(this.facing) * 4.2;
    if (this.grounded) this.vel.y += 2.0;
    return true;
  }

  update(dt: number, input: CatInput, world: VoxelWorld, cameraYaw: number): void {
    this.pounceT = Math.max(0, this.pounceT - dt);
    this.pounceCd = Math.max(0, this.pounceCd - dt);
    // --- desired velocity, camera-relative ---
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    // camera forward (three.js convention: yaw 0 looks down -Z)
    const fx = -sin;
    const fz = -cos;
    const rx = cos;
    const rz = -sin;
    let dx = fx * input.z + rx * input.x;
    let dz = fz * input.z + rz * input.x;
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }
    const speed = input.sneak ? SNEAK : WALK;
    const targetVx = dx * speed;
    const targetVz = dz * speed;
    const accel = this.grounded ? 20 : 7;
    const fric = this.grounded ? 16 : 1.5;
    const hasInput = len > 0.05;
    this.vel.x = approach(this.vel.x, hasInput ? targetVx : 0, (hasInput ? accel : fric) * dt);
    this.vel.z = approach(this.vel.z, hasInput ? targetVz : 0, (hasInput ? accel : fric) * dt);

    // --- jump: buffered + coyote ---
    this.coyote = this.grounded ? COYOTE : Math.max(0, this.coyote - dt);
    this.jumpBuf = input.jump ? JUMP_BUFFER : Math.max(0, this.jumpBuf - dt);
    if (this.jumpBuf > 0 && this.coyote > 0) {
      this.vel.y = JUMP_V;
      this.grounded = false;
      this.jumpBuf = 0;
      this.coyote = 0;
    }
    this.vel.y -= GRAVITY * dt;

    // --- integrate + collide ---
    const wasGrounded = this.grounded;
    this.grounded = false;
    this.moveAxis(world, 'x', this.vel.x * dt);
    this.moveAxis(world, 'z', this.vel.z * dt);
    this.moveAxis(world, 'y', this.vel.y * dt);
    if (!this.grounded && wasGrounded && this.vel.y <= 0) this.coyote = COYOTE;
    if (!wasGrounded && this.grounded) {
      const impact = -this.vel.y;
      if (impact > 3) this.squash = Math.min(0.3, impact * 0.03);
    }

    // --- facing ---
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (hSpeed > 0.25) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      this.facing = turnToward(this.facing, target, 11 * dt);
    }
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.facing;

    // --- animation ---
    this.animate(dt, hSpeed, input);
  }

  private animate(dt: number, hSpeed: number, input: CatInput): void {
    const moving = hSpeed > 0.15;
    this.gait += dt * (2.2 + hSpeed * 2.6);

    // legs: pace gait on the ground, tuck/spread in the air, reach on a pounce
    const amp = Math.min(1, hSpeed / WALK) * 0.55;
    for (let i = 0; i < 4; i++) {
      const leg = this.legs[i];
      if (leg === undefined) continue;
      let target: number;
      if (this.pounceT > 0) {
        target = i < 2 ? -1.25 : 0.75; // front paws reach, back paws trail
      } else if (!this.grounded) {
        target = i < 2 ? -0.85 : 0.65; // tuck front, trail back
        if (this.vel.y < -4) target = i < 2 ? -0.5 : 0.45; // falling: spread
      } else if (moving) {
        const phase = i === 0 || i === 3 ? 0 : Math.PI; // same-side pairs
        target = Math.sin(this.gait * 2 + phase) * amp;
      } else {
        target = 0;
      }
      leg.rotation.x = approach(leg.rotation.x, target, 14 * dt);
    }

    // body bob + landing squash
    this.squash = Math.max(0, this.squash - dt * 1.6);
    const bob = moving && this.grounded ? Math.sin(this.gait * 4) * 0.012 * Math.min(1, hSpeed / WALK) : 0;
    this.body.position.y = bob - this.squash * 0.25;
    this.body.scale.y = 1 - this.squash;
    this.body.scale.x = 1 + this.squash * 0.5;
    this.body.scale.z = 1 + this.squash * 0.5;
    this.body.rotation.x = !this.grounded ? THREE.MathUtils.clamp(-this.vel.y * 0.02, -0.18, 0.22) : 0;

    // tail: sway with movement, curl when idle
    const swayAmp = 0.12 + Math.min(0.25, hSpeed * 0.07);
    for (let i = 0; i < this.tailSegs.length; i++) {
      const seg = this.tailSegs[i];
      if (seg === undefined) continue;
      const wave = Math.sin(this.gait * 1.6 - i * 0.7) * swayAmp;
      seg.rotation.y = approach(seg.rotation.y, wave, 10 * dt);
      seg.rotation.x = approach(seg.rotation.x, i === 0 ? -0.25 : 0.12, 6 * dt);
    }

    // idle behaviour: slow head turns and ear twitches
    this.idleTime = moving ? 0 : this.idleTime + dt;
    if (this.idleTime > 1.5) {
      this.idleHeadTimer -= dt;
      if (this.idleHeadTimer <= 0) {
        this.idleHeadTarget = (Math.random() - 0.5) * 0.9;
        this.idleHeadTimer = 2.5 + Math.random() * 3;
      }
    } else {
      this.idleHeadTarget = 0;
    }
    this.headGroup.rotation.y = approach(this.headGroup.rotation.y, this.idleHeadTarget, 3 * dt);
    this.headGroup.rotation.x = approach(this.headGroup.rotation.x, input.sneak ? 0.18 : 0, 6 * dt);

    this.earTimer -= dt;
    if (this.earTimer <= 0) {
      this.earTwitch = 0.18;
      this.earTimer = 2 + Math.random() * 4;
    }
    this.earTwitch = Math.max(0, this.earTwitch - dt);
    const tw = this.earTwitch > 0 ? Math.sin(this.earTwitch * 40) * 0.2 : 0;
    if (this.earL !== undefined) this.earL.rotation.x = tw;
    if (this.earR !== undefined) this.earR.rotation.x = -tw;
  }

  state(): CatState {
    return {
      pos: this.pos.clone(),
      vel: this.vel.clone(),
      grounded: this.grounded,
      speed: Math.hypot(this.vel.x, this.vel.z),
      facing: this.facing,
    };
  }
}

function approach(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  if (Math.abs(d) <= maxDelta) return target;
  return current + Math.sign(d) * maxDelta;
}

function turnToward(current: number, target: number, maxDelta: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  if (Math.abs(d) <= maxDelta) return target;
  return current + Math.sign(d) * maxDelta;
}