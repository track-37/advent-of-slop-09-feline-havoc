// The things that fall: christmas-tree ornaments with a real cat swat
// (test tap -> suspense wobble -> flick), simple fall/bounce physics, glass
// shattering into shards, and a pounce that can bat a falling ornament
// mid-air. Score is counted here; the HUD reads it.

import * as THREE from 'three';

export type OrnamentKind = 'glass' | 'wood' | 'gold';
export type OrnamentState = 'hung' | 'wobble' | 'falling' | 'rest' | 'shattered' | 'carried';

export interface Ornament {
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  kind: OrnamentKind;
  points: number;
  home: THREE.Vector3;
  state: OrnamentState;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  wobbleT: number;
  wobbles: number;
}

interface Shard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

const RADIUS = 0.13;
const FLOOR_Y = 1.0;

const GLASS_COLORS = [0xd94040, 0x3f6fb0, 0xc8ccd4, 0x3f8a4f];
const WOOD_COLORS = [0x8a5a33, 0x6e4a2c, 0xa5764a];

// hand-placed hang points on the tree's OUTER faces (see cabin.ts), so the
// baubles read against the foliage instead of buried in it
const HANGS: Array<[number, number, number, OrnamentKind]> = [
  [14.8, 2.5, 3.5, 'glass'],
  [14.8, 2.5, 5.5, 'wood'],
  [20.2, 2.5, 3.5, 'glass'],
  [20.2, 2.5, 5.5, 'gold'],
  [16.0, 2.5, 1.8, 'wood'],
  [18.0, 2.5, 7.2, 'glass'],
  [15.8, 3.5, 4.5, 'glass'],
  [19.2, 3.5, 4.5, 'wood'],
  [17.0, 3.5, 2.8, 'gold'],
  [17.0, 3.5, 6.2, 'glass'],
  [15.8, 4.5, 4.0, 'wood'],
  [18.2, 4.5, 4.0, 'glass'],
  [17.0, 4.5, 2.8, 'glass'],
  [17.0, 4.5, 6.2, 'wood'],
  [17.0, 5.5, 4.85, 'gold'],
];

const POINTS: Record<OrnamentKind, number> = { glass: 15, wood: 5, gold: 25 };

export class Objects {
  readonly group = new THREE.Group();
  readonly ornaments: Ornament[] = [];
  private readonly shards: Shard[] = [];
  private readonly shardMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly capMat = new THREE.MeshLambertMaterial({ color: 0xb8963a });
  score = 0;
  knocked = 0;
  /** set when the player bats a falling ornament mid-air */
  midAirSwats = 0;
  /** sound events, drained by main each frame */
  readonly events: string[] = [];
  comboMult = 1;
  comboT = 0;
  private target: Ornament | null = null;
  private highlight: THREE.MeshLambertMaterial | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    // tree topper: a gold star, decoration rather than score
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.3),
      new THREE.MeshLambertMaterial({ color: 0xe8c04a, emissive: 0x6a4c10 }),
    );
    star.position.set(17.5, 7.3, 4.5);
    star.scale.set(1, 1.35, 1);
    this.group.add(star);
    let gi = 0;
    let wi = 0;
    for (const [x, y, z, kind] of HANGS) {
      const color =
        kind === 'glass'
          ? (GLASS_COLORS[gi++ % GLASS_COLORS.length] as number)
          : kind === 'wood'
            ? (WOOD_COLORS[wi++ % WOOD_COLORS.length] as number)
            : 0xd9a92f;
      const mat = new THREE.MeshLambertMaterial({ color });
      if (kind === 'glass') mat.emissive.setHex(color).multiplyScalar(0.16);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 10, 8), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      // metal cap so it reads as hung, not floating
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.042, 0.05, 6),
        this.capMat,
      );
      cap.position.y = RADIUS + 0.015;
      mesh.add(cap);
      this.group.add(mesh);
      this.ornaments.push({
        mesh,
        mat,
        kind,
        points: POINTS[kind],
        home: new THREE.Vector3(x, y, z),
        state: 'hung',
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        wobbleT: 0,
        wobbles: 0,
      });
    }
  }

  /** Head position used for reach and mid-air swats. */
  headPos(catPos: THREE.Vector3, facing: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(catPos.x + Math.sin(facing) * 0.3, catPos.y + 0.5, catPos.z + Math.cos(facing) * 0.3);
    return out;
  }

  /** Nearest reachable hung/wobbling ornament, or null. */
  findTarget(catPos: THREE.Vector3, facing: number): Ornament | null {
    const head = this.headPos(catPos, facing, new THREE.Vector3());
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    let best: Ornament | null = null;
    let bestD = 1.05;
    for (const o of this.ornaments) {
      if (o.state !== 'hung' && o.state !== 'wobble') continue;
      const d = o.mesh.position.distanceTo(head);
      if (d > bestD) continue;
      // prefer things in front of the cat
      const dx = o.mesh.position.x - head.x;
      const dz = o.mesh.position.z - head.z;
      const len = Math.hypot(dx, dz) || 1;
      const dot = (dx / len) * fx + (dz / len) * fz;
      if (dot < -0.2 && d > 0.5) continue;
      best = o;
      bestD = d;
    }
    return best;
  }

  /** One action press: swat the target, or null if nothing is in reach. */
  swat(target: Ornament | null, facing: number): 'wobble' | 'knock' | null {
    if (target === null) return null;
    if (target.state === 'hung') {
      target.state = 'wobble';
      target.wobbleT = 0;
      target.wobbles = 1;
      this.events.push('tick');
      return 'wobble';
    }
    // swatting a wobbling ornament knocks it off
    this.knock(target, facing, 1.6);
    return 'knock';
  }

  private knock(o: Ornament, facing: number, speed: number): void {
    o.state = 'falling';
    o.vel.set(Math.sin(facing) * speed, 0.6, Math.cos(facing) * speed);
    o.spin.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    this.knocked++;
    // chained knocks within three seconds stack a multiplier, up to x5
    this.comboMult = this.comboT > 0 ? Math.min(5, this.comboMult + 1) : 1;
    this.comboT = 3;
    this.score += o.points * this.comboMult;
    this.events.push(`knock:${o.kind}`);
  }

  /** Pounce bat: knock any falling ornament near the head away mid-air. */
  midAirBat(catPos: THREE.Vector3, facing: number): boolean {
    const head = this.headPos(catPos, facing, new THREE.Vector3());
    for (const o of this.ornaments) {
      if (o.state !== 'falling') continue;
      if (o.mesh.position.distanceTo(head) < 0.65) {
        o.vel.set(Math.sin(facing) * 2.6, 1.4, Math.cos(facing) * 2.6);
        this.midAirSwats++;
        return true;
      }
    }
    return false;
  }

  update(dt: number): void {
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.comboMult = 1;
    }
    // ornaments
    for (const o of this.ornaments) {
      if (o.state === 'carried' || o.state === 'shattered') continue;
      if (o.state === 'hung' || o.state === 'wobble') {
        if (o.state === 'wobble') {
          o.wobbleT += dt;
          const decay = Math.max(0, 1 - o.wobbleT / 1.4);
          const sway = Math.sin(o.wobbleT * 16) * 0.06 * decay;
          o.mesh.position.set(o.home.x + sway, o.home.y, o.home.z + sway * 0.6);
          o.mesh.rotation.z = sway * 4;
          // a long-enough suspense can drop on its own: the tree shivers
          if (o.wobbleT > 1.4) {
            if (Math.random() < 0.18) {
              this.knock(o, Math.random() * Math.PI * 2, 0.4);
            } else {
              o.state = 'hung';
              o.mesh.position.copy(o.home);
              o.mesh.rotation.z = 0;
            }
          }
        }
      } else if (o.state === 'falling') {
        o.vel.y -= 18 * dt;
        o.mesh.position.addScaledVector(o.vel, dt);
        o.mesh.rotation.x += o.spin.x * dt;
        o.mesh.rotation.y += o.spin.y * dt;
        o.mesh.rotation.z += o.spin.z * dt;
        const restY = FLOOR_Y + RADIUS;
        if (o.mesh.position.y <= restY) {
          o.mesh.position.y = restY;
          if (o.kind === 'glass' && o.vel.y < -2.5) {
            this.shatter(o);
            continue;
          }
          if (Math.abs(o.vel.y) > 1.2) {
            o.vel.y = -o.vel.y * 0.35;
            o.vel.x *= 0.6;
            o.vel.z *= 0.6;
            o.spin.multiplyScalar(0.5);
            this.events.push(`bounce:${o.kind}`);
          } else {
            o.state = 'rest';
            o.vel.set(0, 0, 0);
          }
        }
        // keep it inside the room
        o.mesh.position.x = THREE.MathUtils.clamp(o.mesh.position.x, 1.2, 20.8);
        o.mesh.position.z = THREE.MathUtils.clamp(o.mesh.position.z, 1.2, 16.8);
      }
      // rest: nothing; carried: handled by the cat round
    }

    // shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      if (s === undefined) continue;
      s.life -= dt;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shards.splice(i, 1);
        continue;
      }
      s.vel.y -= 16 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      if (s.mesh.position.y < FLOOR_Y + 0.03) {
        s.mesh.position.y = FLOOR_Y + 0.03;
        s.vel.y = -s.vel.y * 0.3;
        s.vel.x *= 0.7;
        s.vel.z *= 0.7;
      }
      const k = Math.min(1, s.life / 0.4);
      s.mesh.scale.setScalar(k);
    }
  }

  private shatter(o: Ornament): void {
    o.state = 'shattered';
    o.mesh.visible = false;
    this.events.push('shatter');
    const color = o.mat.color.getHex();
    for (let i = 0; i < 10; i++) {
      const mat = this.shardMat.clone();
      mat.color.setHex(color);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), mat);
      m.position.copy(o.mesh.position);
      this.group.add(m);
      this.shards.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.2,
          1.2 + Math.random() * 2.2,
          (Math.random() - 0.5) * 3.2,
        ),
        spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0.9 + Math.random() * 0.5,
      });
    }
    // non-glass that came to rest still scores when knocked
    if (o.kind !== 'glass') this.score += 0;
  }

  setTargetHighlight(o: Ornament | null): void {
    if (this.highlight !== null) {
      this.highlight.emissive.setHex(0x000000);
      this.highlight = null;
    }
    if (o !== null) {
      o.mat.emissive.setHex(0x2a2008);
      this.highlight = o.mat;
    }
  }
}