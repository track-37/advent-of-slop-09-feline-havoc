// The log cabin, authored as voxel data, cut away for a fixed isometric view:
// north and west walls stand full height (window, fireplace), south and east
// walls are cut to stubs, no ceiling. Living room x 1..20, z 1..16; kitchen
// x 22..29, z 11..16. Floor top at y=1.

import * as THREE from 'three';
import { Block } from './blocks';
import type { VoxelWorld } from './world';

export const ROOM = { w: 31, h: 10, d: 18 };

const STUB = 2; // cutaway stub height: blocks y 1..STUB

function box(world: VoxelWorld, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void {
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) world.set(x, y, z, id);
}

export function buildCabin(world: VoxelWorld): void {
  // floor
  box(world, 0, 0, 0, 30, 0, ROOM.d - 1, Block.Planks);

  // full walls: north (living) and west (fireplace side)
  box(world, 0, 1, 0, 21, 8, 0, Block.Log);
  box(world, 0, 1, 0, 0, 8, ROOM.d - 1, Block.Log);
  // kitchen north back wall
  box(world, 21, 1, 10, 30, 8, 10, Block.Log);
  // corner posts
  for (const [cx, cz] of [[0, 0], [21, 0], [0, ROOM.d - 1], [30, 10]] as const) {
    box(world, cx, 1, cz, cx, 8, cz, Block.LogEnd);
  }

  // cutaway stubs: south and east, clean tops
  box(world, 0, 1, ROOM.d - 1, 30, STUB, ROOM.d - 1, Block.Log);
  box(world, 21, 1, 0, 21, STUB, ROOM.d - 1, Block.Log);
  // kitchen east stays a stub: the far side of the kitchen must stay open
  box(world, 30, 1, 10, 30, STUB, ROOM.d - 1, Block.Log);

  // north window: glass + frame
  box(world, 9, 3, 0, 13, 6, 0, Block.Glass);
  box(world, 8, 2, 0, 14, 2, 0, Block.WoodDark);
  box(world, 8, 7, 0, 14, 7, 0, Block.WoodDark);
  box(world, 8, 3, 0, 8, 6, 0, Block.WoodDark);
  box(world, 14, 3, 0, 14, 6, 0, Block.WoodDark);
  box(world, 11, 3, 0, 11, 6, 0, Block.WoodDark);

  // kitchen door in the east stub: a painted panel at stub height so the
  // doorway reads as an object, dark posts at the jambs, and the drop bar
  // mounting across the stub top above it
  box(world, 21, 1, 12, 21, STUB, 14, Block.Door);
  box(world, 21, 1, 11, 21, STUB, 11, Block.WoodDark);
  box(world, 21, 1, 15, 21, STUB, 15, Block.WoodDark);

  // west fireplace: stone breast, hearth, embers, mantel
  box(world, 1, 1, 7, 1, 9, 11, Block.Stone);
  box(world, 1, 1, 8, 1, 3, 10, Block.StoneDark);
  world.set(1, 1, 9, Block.Ember);
  world.set(1, 1, 10, Block.Ember);
  box(world, 1, 4, 6, 2, 4, 12, Block.WoodDark);
  box(world, 1, 5, 7, 1, 9, 11, Block.Stone);

  // bookshelf on the north wall, west of the window, front facing the view
  box(world, 2, 1, 1, 7, 7, 1, Block.Wood);
  box(world, 2, 4, 1, 7, 4, 1, Block.Wood);
  const bookTiles = [Block.BookRed, Block.BookGreen, Block.BookGold, Block.BookBlue];
  for (const y of [2, 3, 5, 6]) {
    for (let x = 2; x <= 7; x++) {
      world.set(x, y, 1, bookTiles[(y * 3 + x) % 4] as number);
    }
  }

  // sofa on the north wall, east of the window, facing into the room
  box(world, 15, 1, 2, 20, 1, 2, Block.Sofa); // seat
  box(world, 15, 2, 1, 20, 4, 1, Block.Sofa); // back
  box(world, 15, 2, 2, 15, 3, 2, Block.Sofa); // arm
  box(world, 20, 2, 2, 20, 3, 2, Block.Sofa); // arm

  // coffee table, middle of the rug
  box(world, 10, 2, 8, 12, 2, 9, Block.WoodDark);
  box(world, 10, 1, 8, 10, 1, 8, Block.Wood);
  box(world, 12, 1, 8, 12, 1, 8, Block.Wood);
  box(world, 10, 1, 9, 10, 1, 9, Block.Wood);
  box(world, 12, 1, 9, 12, 1, 9, Block.Wood);

  // christmas tree, south-west corner
  world.set(3, 1, 14, Block.Trunk);
  world.set(3, 2, 14, Block.Trunk);
  box(world, 1, 2, 12, 5, 2, 16, Block.Leaves);
  world.set(1, 2, 12, Block.Air);
  world.set(5, 2, 12, Block.Air);
  world.set(1, 2, 16, Block.Air);
  world.set(5, 2, 16, Block.Air);
  box(world, 2, 3, 13, 4, 3, 15, Block.Leaves);
  box(world, 2, 4, 14, 4, 4, 14, Block.Leaves);
  world.set(3, 4, 13, Block.Leaves);
  world.set(3, 4, 15, Block.Leaves);
  world.set(3, 5, 14, Block.Leaves);

  // cat tree, south-east corner: a post with a platform on top. The platform
  // top sits one jump (2 blocks) above the floor, and stops short of the door
  // stub so the bar's brass pegs stay clear of it.
  box(world, 18, 1, 14, 19, 1, 15, Block.Wood);
  box(world, 16, 2, 13, 19, 2, 16, Block.Wood);

  // kitchen: counter along the east stub, crates to climb it. The crates sit
  // flush against the counter (x 25..26 vs counter x 27..29) so crate-top to
  // counter-top is a one-block step, not a three-block leap over the gap.
  box(world, 27, 1, 11, 29, 3, 15, Block.Counter);
  box(world, 25, 1, 12, 26, 2, 13, Block.Crate);
  box(world, 25, 1, 14, 26, 2, 15, Block.PresentRed);
}

// Non-voxel dressing: the rug, the snowy world outside the window.
export function buildDecor(scene: THREE.Scene): THREE.Group {
  const g = new THREE.Group();

  // rug: thin slab with its own canvas texture (field + border)
  const rugCanvas = document.createElement('canvas');
  rugCanvas.width = 256;
  rugCanvas.height = 192;
  const rc = rugCanvas.getContext('2d');
  if (rc !== null) {
    rc.fillStyle = '#8e2f33';
    rc.fillRect(0, 0, 256, 192);
    for (let i = 0; i < 900; i++) {
      rc.fillStyle = i % 2 === 0 ? '#7c282c' : '#a03a3c';
      rc.fillRect(Math.floor(Math.random() * 256), Math.floor(Math.random() * 192), 2, 2);
    }
    rc.strokeStyle = '#d9a92f';
    rc.lineWidth = 6;
    rc.strokeRect(10, 10, 236, 172);
    rc.strokeStyle = '#5f1f22';
    rc.lineWidth = 3;
    rc.strokeRect(20, 20, 216, 152);
    rc.fillStyle = '#d9a92f';
    rc.beginPath();
    rc.moveTo(128, 56);
    rc.lineTo(176, 96);
    rc.lineTo(128, 136);
    rc.lineTo(80, 96);
    rc.closePath();
    rc.fill();
    rc.fillStyle = '#8e2f33';
    rc.beginPath();
    rc.moveTo(128, 72);
    rc.lineTo(160, 96);
    rc.lineTo(128, 120);
    rc.lineTo(96, 96);
    rc.closePath();
    rc.fill();
  }
  const rugTex = new THREE.CanvasTexture(rugCanvas);
  rugTex.colorSpace = THREE.SRGBColorSpace;
  rugTex.anisotropy = 4;
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.06, 7),
    new THREE.MeshLambertMaterial({ map: rugTex }),
  );
  rug.position.set(12, 1.03, 9.5);
  rug.receiveShadow = true;
  g.add(rug);

  // snow outside: a small patch confined to the window's view cone, so nothing
  // pokes over the wall silhouette against the pure black backdrop
  const snow = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshLambertMaterial({ color: 0xdfe9f2 }),
  );
  snow.rotation.x = -Math.PI / 2;
  snow.position.set(11, 0.98, -3.5);
  snow.receiveShadow = true;
  g.add(snow);

  // a few low pines, also inside the window's view cone
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3d25 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x1d4a28 });
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xeef4f8 });
  for (const [px, pz, s] of [[12, -2.5, 1.0], [13.5, -3, 0.9], [14.5, -2, 0.8]] as const) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.22 * s, 1.2 * s, 6), trunkMat);
    trunk.position.y = 0.6 * s;
    tree.add(trunk);
    for (let i = 0; i < 3; i++) {
      const r = (1.5 - i * 0.38) * s;
      const h = 1.5 * s;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), pineMat);
      cone.position.y = (1.4 + i * 1.05) * s;
      cone.castShadow = true;
      tree.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 7), snowMat);
      cap.position.y = (1.4 + i * 1.05) * s + h * 0.32;
      tree.add(cap);
    }
    tree.position.set(px, 1, pz);
    g.add(tree);
  }

  return g;
}