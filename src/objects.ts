// The things that fall: christmas-tree ornaments with a real cat swat
// (test tap -> suspense wobble -> flick), simple fall/bounce physics, glass
// shattering into shards, and a pounce that can bat a falling ornament
// mid-air. Score is counted here; the HUD reads it.

import * as THREE from 'three';

export type OrnamentKind = 'glass' | 'wood' | 'gold';
export type OrnamentState = 'hung' | 'wobble' | 'falling' | 'rest' | 'shattered' | 'carried';
export type TopplerKind = 'lamp' | 'books' | 'plant' | 'blocks';

export interface Toppler {
  kind: TopplerKind;
  group: THREE.Group;
  points: number;
  state: 'standing' | 'toppling' | 'down';
  /** horizontal axis the pile falls around: up x fall-direction */
  axis: THREE.Vector3;
  angle: number;
  vel: number;
  light: THREE.PointLight | null;
  /** book pile: individual volumes that scatter on the knock */
  parts: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; rest: boolean }>;
}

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

// hand-placed hang points on the south-west tree's OUTER faces (see cabin.ts)
const HANGS: Array<[number, number, number, OrnamentKind]> = [
  [0.85, 2.5, 13, 'glass'],
  [0.85, 2.5, 15, 'wood'],
  [6.15, 2.5, 13, 'glass'],
  [6.15, 2.5, 15, 'gold'],
  [2, 2.5, 11.85, 'wood'],
  [4, 2.5, 16.85, 'glass'],
  [1.85, 3.5, 14, 'glass'],
  [5.15, 3.5, 14, 'wood'],
  [3, 3.5, 12.85, 'gold'],
  [3, 3.5, 15.15, 'glass'],
  [1.85, 4.5, 14, 'wood'],
  [5.15, 4.5, 14, 'glass'],
  [3, 4.5, 12.85, 'glass'],
  [3, 4.5, 15.15, 'wood'],
  [3, 5.5, 15.15, 'gold'],
];

const POINTS: Record<OrnamentKind, number> = { glass: 15, wood: 5, gold: 25 };

export class Objects {
  readonly group = new THREE.Group();
  readonly ornaments: Ornament[] = [];
  readonly topplers: Toppler[] = [];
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
    star.position.set(3.5, 6.4, 14.5);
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
    this.buildTopplers();
  }

  /** Three props that score nothing until they fall over: a tall lamp in the
   *  south-east corner (its light dies with it), a pile of books by the
   *  bookshelf, and a potted plant under the window. */
  private buildTopplers(): void {
    const shadow = (g: THREE.Group): void => {
      g.traverse((o) => {
        o.castShadow = true;
      });
    };

    const lamp = new THREE.Group();
    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.07, 10),
      new THREE.MeshLambertMaterial({ color: 0x4a3626 }),
    );
    lampBase.position.y = 0.035;
    const lampPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.04, 1.7, 8),
      new THREE.MeshLambertMaterial({ color: 0x6e5a3a }),
    );
    lampPole.position.y = 0.9;
    // a large white shroud, so the lamp reads against the log wall
    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.55, 0.5, 12, 1, true),
      new THREE.MeshLambertMaterial({ color: 0xf2ede2, emissive: 0x8a7a58, side: THREE.DoubleSide }),
    );
    lampShade.position.y = 1.85;
    const lampLight = new THREE.PointLight(0xffe0b0, 12, 8, 2);
    lampLight.position.y = 1.8;
    lamp.add(lampBase, lampPole, lampShade, lampLight);
    lamp.position.set(1.5, 1, 1.5); // the corner with the bookcase
    shadow(lamp);
    this.group.add(lamp);
    this.topplers.push({
      kind: 'lamp',
      group: lamp,
      points: 20,
      state: 'standing',
      axis: new THREE.Vector3(1, 0, 0),
      angle: 0,
      vel: 0,
      light: lampLight,
      parts: [],
    });

    const books = new THREE.Group();
    const bookCols = [0xb0413e, 0x3f6b4a, 0xc2953c, 0x3f5a7d, 0x8e3330];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.52 - i * 0.03, 0.09, 0.38 - i * 0.02),
        new THREE.MeshLambertMaterial({ color: bookCols[i % 5] as number }),
      );
      m.position.y = 0.045 + i * 0.09;
      m.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.18;
      books.add(m);
    }
    books.position.set(11.5, 3, 8.5); // on the coffee table
    shadow(books);
    this.group.add(books);
    this.topplers.push({
      kind: 'books',
      group: books,
      points: 10,
      state: 'standing',
      axis: new THREE.Vector3(1, 0, 0),
      angle: 0,
      vel: 0,
      light: null,
      parts: [],
    });

    const plant = new THREE.Group();
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.12, 0.28, 10),
      new THREE.MeshLambertMaterial({ color: 0xb0563a }),
    );
    pot.position.y = 0.14;
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10),
      new THREE.MeshLambertMaterial({ color: 0x3a2a1a }),
    );
    soil.position.y = 0.28;
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x2e6b34 });
    for (const [lx, ly, lz, r] of [[0, 0.62, 0, 0.26], [0.14, 0.5, 0.08, 0.16], [-0.12, 0.52, -0.06, 0.15]] as const) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leafMat);
      leaf.position.set(lx, ly, lz);
      plant.add(leaf);
    }
    plant.add(pot, soil);
    plant.position.set(8, 1, 2);
    plant.scale.setScalar(2); // doubled, per playtest: it read as a pebble
    shadow(plant);
    this.group.add(plant);
    this.topplers.push({
      kind: 'plant',
      group: plant,
      points: 15,
      state: 'standing',
      axis: new THREE.Vector3(1, 0, 0),
      angle: 0,
      vel: 0,
      light: null,
      parts: [],
    });

    // the kids' toy block set, left on the floor east of the rug: a small
    // tower plus a few loose ones, all scatterable
    const blocks = new THREE.Group();
    const blockCols = [0xb0413e, 0x3f5a7d, 0xc2953c, 0x2f6b45, 0xb0413e, 0x3f5a7d];
    const tower: Array<[number, number, number]> = [
      [0, 0.09, 0],
      [0.02, 0.27, -0.01],
      [-0.01, 0.45, 0.02],
    ];
    const loose: Array<[number, number, number]> = [
      [0.38, 0.09, 0.22],
      [-0.32, 0.09, -0.26],
      [0.16, 0.09, -0.42],
    ];
    for (let i = 0; i < 6; i++) {
      const [bx, by, bz] = (i < 3 ? tower : loose)[i - (i < 3 ? 0 : 3)] as [number, number, number];
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 0.18),
        new THREE.MeshLambertMaterial({ color: blockCols[i] as number }),
      );
      m.position.set(bx, by, bz);
      m.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.2;
      blocks.add(m);
    }
    blocks.position.set(14.5, 1, 11.5);
    shadow(blocks);
    this.group.add(blocks);
    this.topplers.push({
      kind: 'blocks',
      group: blocks,
      points: 5,
      state: 'standing',
      axis: new THREE.Vector3(1, 0, 0),
      angle: 0,
      vel: 0,
      light: null,
      parts: [],
    });
  }

  /** A prop falls away from the room's centre (into the open floor, never
   *  through a stub wall); it scores on the knock. The book pile instead
   *  scatters: each volume is reparented to the scene and flies. */
  knockToppler(t: Toppler): void {
    if (t.state !== 'standing') return;
    t.state = 'toppling';
    this.score += t.points;
    this.events.push('knock:wood');
    if (t.kind === 'books' || t.kind === 'blocks') {
      for (const child of [...t.group.children]) {
        const mesh = child as THREE.Mesh;
        this.group.attach(mesh); // keep the world transform, move to scene level
        const away = mesh.position.clone().sub(t.group.position);
        away.y = 0;
        if (away.lengthSq() < 0.001) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        away.normalize();
        const r = Math.random();
        t.parts.push({
          mesh,
          vel: new THREE.Vector3(away.x * (1.6 + r), 2.2 + r * 1.4, away.z * (1.6 + r)),
          spin: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10),
          rest: false,
        });
      }
      t.group.visible = false;
      return;
    }
    t.vel = 0.6;
    const p = t.group.position;
    let fx = 12 - p.x;
    let fz = 9 - p.z;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len;
    fz /= len;
    t.axis.set(fz, 0, -fx); // up x fall direction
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
    let bestD = 1.15;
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

  /** A tap on a hung ornament goes straight to shards: no wobble, no fall. */
  smash(o: Ornament): void {
    if (o.state !== 'hung' && o.state !== 'wobble') return;
    this.knocked++;
    this.comboMult = this.comboT > 0 ? Math.min(5, this.comboMult + 1) : 1;
    this.comboT = 3;
    this.score += o.points * this.comboMult;
    this.shatter(o);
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
    // toppled props: accelerate onto their side, then lie still
    for (const t of this.topplers) {
      if (t.state !== 'toppling') continue;
      if (t.parts.length > 0) {
        // scattered volumes: ballistic, bounce, then rest on the floor
        let settled = true;
        for (const part of t.parts) {
          if (part.rest) continue;
          settled = false;
          part.vel.y -= 18 * dt;
          part.mesh.position.addScaledVector(part.vel, dt);
          part.mesh.rotation.x += part.spin.x * dt;
          part.mesh.rotation.y += part.spin.y * dt;
          part.mesh.rotation.z += part.spin.z * dt;
          const restY = 1.05;
          if (part.mesh.position.y <= restY) {
            part.mesh.position.y = restY;
            if (Math.abs(part.vel.y) > 1.2) {
              part.vel.y = -part.vel.y * 0.35;
              part.vel.x *= 0.6;
              part.vel.z *= 0.6;
              part.spin.multiplyScalar(0.5);
            } else {
              part.rest = true;
              part.vel.set(0, 0, 0);
            }
          }
          part.mesh.position.x = THREE.MathUtils.clamp(part.mesh.position.x, 1.2, 29.8);
          part.mesh.position.z = THREE.MathUtils.clamp(part.mesh.position.z, 1.2, 16.8);
        }
        if (settled) {
          t.state = 'down';
          this.events.push('thudBig');
        }
        continue;
      }
      t.vel += 9 * dt;
      t.angle += t.vel * dt;
      const flat = Math.PI / 2 - 0.06;
      if (t.angle >= flat) {
        t.angle = flat;
        t.state = 'down';
        if (t.light !== null) t.light.intensity = 0;
        this.events.push('thudBig');
      }
      t.group.quaternion.setFromAxisAngle(t.axis, t.angle);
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