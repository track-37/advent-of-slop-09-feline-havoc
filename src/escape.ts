// The escape: a drop-bar across the kitchen door, the fish on the counter,
// a cardboard stash box by the sofa, and the five-minute clock. Knocking the
// bar off drops the door; reaching the fish wins; the clock running out is
// the humans coming home.

import * as THREE from 'three';
import type { VoxelWorld } from './world';
import { Block } from './blocks';
import type { Cat } from './cat';

export type Ending = null | 'win' | 'timeout';

const BAR_HOME = new THREE.Vector3(20.75, 3.55, 13.5);
const FISH_HOME = new THREE.Vector3(28, 4.25, 13);
const STASH = new THREE.Vector3(13.5, 1.0, 2.5);

export class Escape {
  readonly group = new THREE.Group();
  readonly bar: THREE.Mesh;
  private readonly barVel = new THREE.Vector3();
  barState: 'pegged' | 'falling' | 'dropped' = 'pegged';
  doorOpen = false;

  readonly fish: THREE.Group;
  fishTaken = false;

  readonly stashBox: THREE.Group;
  private stashCount = 0;

  carried: { mesh: THREE.Object3D; points: number; name: string } | null = null;

  timeLeft = 300;
  ended: Ending = null;
  /** score added by the escape itself (bar, fish, stash) */
  bonus = 0;
  /** sound events, drained by main each frame */
  readonly events: string[] = [];
  /** "cat instinct": seconds of highlight left on the next goal */
  hintT = 0;
  private t = 0;
  private readonly barMat: THREE.MeshLambertMaterial;
  private readonly pegMat: THREE.MeshLambertMaterial;
  private readonly cardMat: THREE.MeshLambertMaterial;
  private readonly fishMats: THREE.MeshLambertMaterial[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    // drop bar across the door, resting on two brass pegs
    const barMat = new THREE.MeshLambertMaterial({ color: 0x9a6a3a });
    this.barMat = barMat;
    this.bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 3.4), barMat);
    this.bar.position.copy(BAR_HOME);
    this.bar.castShadow = true;
    this.group.add(this.bar);
    const pegMat = new THREE.MeshLambertMaterial({ color: 0xb8963a });
    this.pegMat = pegMat;
    for (const z of [12.2, 14.8]) {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), pegMat);
      peg.position.set(20.75, 3.2, z);
      this.group.add(peg);
    }

    // the fish: a whole one, on a plate, on the counter
    this.fish = new THREE.Group();
    const fishMat = new THREE.MeshLambertMaterial({ color: 0x8fb8c9 });
    const bellyMat = new THREE.MeshLambertMaterial({ color: 0xd8e6ea });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.2), fishMat);
    this.fish.add(body);
    const belly = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.16), bellyMat);
    belly.position.y = -0.06;
    this.fish.add(belly);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.04), fishMat);
    tail.position.set(-0.32, 0.02, 0);
    tail.rotation.z = 0.5;
    this.fish.add(tail);
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.36, 0.05, 12),
      new THREE.MeshLambertMaterial({ color: 0xf0ead8 }),
    );
    plate.position.y = -0.12;
    this.fish.add(plate);
    this.fish.position.copy(FISH_HOME);
    this.fish.traverse((o) => {
      o.castShadow = true;
      const m = o as THREE.Mesh;
      if (m.isMesh === true) this.fishMats.push(m.material as THREE.MeshLambertMaterial);
    });
    this.group.add(this.fish);

    // cardboard stash box by the sofa
    this.stashBox = new THREE.Group();
    const cardMat = new THREE.MeshLambertMaterial({ color: 0xc7a06a });
    this.cardMat = cardMat;
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.9), cardMat);
    bottom.position.y = 0.03;
    this.stashBox.add(bottom);
    const wallGeoX = new THREE.BoxGeometry(0.06, 0.5, 0.9);
    const wallGeoZ = new THREE.BoxGeometry(1.2, 0.5, 0.06);
    for (const [geo, x, z] of [
      [wallGeoX, -0.57, 0],
      [wallGeoX, 0.57, 0],
      [wallGeoZ, 0, -0.42],
      [wallGeoZ, 0, 0.42],
    ] as const) {
      const w = new THREE.Mesh(geo, cardMat);
      w.position.set(x, 0.28, z);
      this.stashBox.add(w);
    }
    this.stashBox.position.copy(STASH);
    this.stashBox.traverse((o) => {
      o.castShadow = true;
      o.receiveShadow = true;
    });
    this.group.add(this.stashBox);
  }

  /** Is the bar within a cat's reach of the head? */
  barTargetable(head: THREE.Vector3): boolean {
    return this.barState === 'pegged' && this.bar.position.distanceTo(head) < 1.25;
  }

  swatBar(facing: number): void {
    if (this.barState !== 'pegged') return;
    this.barState = 'falling';
    this.barVel.set(-Math.sin(facing) * 0.6, 0.2, -Math.cos(facing) * 0.6);
    this.events.push('creak');
  }

  headPos(cat: Cat, out: THREE.Vector3): THREE.Vector3 {
    out.set(
      cat.pos.x + Math.sin(cat.facing) * 0.3,
      cat.pos.y + 0.5,
      cat.pos.z + Math.cos(cat.facing) * 0.3,
    );
    return out;
  }

  /** Action press while carrying: stash at the box, or drop at the feet. */
  carryAction(cat: Cat): 'stashed' | 'dropped' | null {
    if (this.carried === null) return null;
    const d = this.stashBox.position.distanceTo(new THREE.Vector3(cat.pos.x, 1, cat.pos.z));
    const mesh = this.carried.mesh;
    if (d < 1.4) {
      this.bonus += this.carried.points * 2;
      this.stashCount++;
      mesh.position.set(
        STASH.x + (Math.random() - 0.5) * 0.7,
        1.35 + this.stashCount * 0.05,
        STASH.z + (Math.random() - 0.5) * 0.5,
      );
      mesh.rotation.set(0, Math.random() * Math.PI, 0);
      this.carried = null;
      return 'stashed';
    }
    mesh.position.set(cat.pos.x + Math.sin(cat.facing) * 0.4, 1.13, cat.pos.z + Math.cos(cat.facing) * 0.4);
    mesh.rotation.set(0, Math.random() * Math.PI, 0);
    this.carried = null;
    return 'dropped';
  }

  /** "cat instinct": glow the next goal for a few seconds */
  hint(): void {
    this.hintT = 3;
  }

  private setGoalGlow(on: boolean): void {
    const glow = 0x3a2c0c;
    // one goal at a time: the bar while it stands, the fish once it does not
    const barOn = on && this.barState === 'pegged';
    const fishOn = on && this.barState !== 'pegged' && !this.fishTaken;
    this.barMat.emissive.setHex(barOn ? glow : 0x000000);
    for (const m of this.fishMats) m.emissive.setHex(fishOn ? glow : 0x000000);
  }

  update(dt: number, cat: Cat, world: VoxelWorld, started: boolean): void {
    this.t += dt;
    // objective readability: a slow idle pulse on what matters (the bar and
    // its pegs while they stand, the fish, the stash while carrying), with the
    // hint glow overriding it while it lasts
    if (this.hintT > 0) {
      this.setGoalGlow(true);
      this.hintT -= dt;
      if (this.hintT <= 0) this.setGoalGlow(false);
    } else {
      const k = 0.1 + 0.1 * (0.5 + 0.5 * Math.sin(this.t * 2.6));
      if (this.barState === 'pegged') {
        this.barMat.emissive.setRGB(k * 1.1, k * 0.8, k * 0.25);
        this.pegMat.emissive.setRGB(k * 0.9, k * 0.7, k * 0.2);
      } else {
        this.barMat.emissive.setRGB(0, 0, 0);
        this.pegMat.emissive.setRGB(0, 0, 0);
      }
      if (!this.fishTaken) {
        for (const m of this.fishMats) m.emissive.setRGB(k * 0.6, k * 0.75, k * 0.85);
      }
      if (this.carried !== null) {
        const k2 = 0.12 + 0.12 * (0.5 + 0.5 * Math.sin(this.t * 4));
        this.cardMat.emissive.setRGB(k2 * 1.2, k2 * 0.9, k2 * 0.3);
      }
    }
    if (this.ended !== null) return;

    // the clock
    if (started) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.ended = 'timeout';
        this.events.push('timeout');
        return;
      }
    }

    // the bar
    if (this.barState === 'falling') {
      this.barVel.y -= 18 * dt;
      this.bar.position.addScaledVector(this.barVel, dt);
      if (this.bar.position.y <= 1.15) {
        this.bar.position.y = 1.15;
        this.barState = 'dropped';
        this.doorOpen = true;
        this.bonus += 50;
        this.events.push('thudBig');
        // the door itself comes down: swap its voxels for air
        for (let y = 1; y <= 6; y++)
          for (let z = 12; z <= 14; z++) world.set(21, y, z, Block.Air);
      }
    }

    // carried item rides in the mouth
    if (this.carried !== null) {
      const m = this.carried.mesh;
      m.position.set(
        cat.pos.x + Math.sin(cat.facing) * 0.34,
        cat.pos.y + 0.52,
        cat.pos.z + Math.cos(cat.facing) * 0.34,
      );
    }

    // the fish: touch it and the run is won
    if (!this.fishTaken) {
      const head = this.headPos(cat, new THREE.Vector3());
      if (head.distanceTo(this.fish.position) < 0.95) {
        this.fishTaken = true;
        this.fish.visible = false;
        this.bonus += 200 + Math.floor(this.timeLeft) * 2;
        this.ended = 'win';
        this.events.push('win');
      }
    }
  }

  get stashed(): number {
    return this.stashCount;
  }
}