// The log-cabin living room, authored as voxel data. Interior is x 1..20,
// z 1..16, floor top at y=1, walls y 1..8, ceiling at y=9. World is 22x10x18.

import * as THREE from 'three';
import { Block } from './blocks';
import type { VoxelWorld } from './world';

export const ROOM = { w: 31, h: 10, d: 18 };

function box(world: VoxelWorld, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): void {
  for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) world.set(x, y, z, id);
}

export function buildCabin(world: VoxelWorld): void {
  // floor + ceiling
  box(world, 0, 0, 0, 30, 0, ROOM.d - 1, Block.Planks);
  box(world, 0, 9, 0, 21, 9, ROOM.d - 1, Block.PlanksDark);
  box(world, 21, 9, 10, 30, 9, ROOM.d - 1, Block.PlanksDark);
  box(world, 1, 8, 5, 20, 8, 5, Block.WoodDark);
  box(world, 1, 8, 11, 20, 8, 11, Block.WoodDark);

  // walls (y 1..8)
  box(world, 0, 1, 0, 21, 8, 0, Block.Log); // north (living room)
  box(world, 0, 1, ROOM.d - 1, 30, 8, ROOM.d - 1, Block.Log); // south
  box(world, 0, 1, 0, 0, 8, ROOM.d - 1, Block.Log); // west
  box(world, 21, 1, 0, 21, 8, ROOM.d - 1, Block.Log); // living-room east / kitchen west
  box(world, 30, 1, 10, 30, 8, ROOM.d - 1, Block.Log); // kitchen east
  box(world, 21, 1, 10, 30, 8, 10, Block.Log); // kitchen north
  // corner posts
  for (const [cx, cz] of [[0, 0], [21, 0], [0, ROOM.d - 1], [30, ROOM.d - 1], [30, 10]] as const) {
    box(world, cx, 1, cz, cx, 8, cz, Block.LogEnd);
  }

  // north window: glass + frame
  box(world, 9, 3, 0, 13, 6, 0, Block.Glass);
  box(world, 8, 2, 0, 14, 2, 0, Block.WoodDark); // sill row
  box(world, 8, 7, 0, 14, 7, 0, Block.WoodDark); // head row
  box(world, 8, 3, 0, 8, 6, 0, Block.WoodDark);
  box(world, 14, 3, 0, 14, 6, 0, Block.WoodDark);
  // mullion
  box(world, 11, 3, 0, 11, 6, 0, Block.WoodDark);

  // south front door (decorative for now)
  box(world, 10, 1, ROOM.d - 1, 12, 6, ROOM.d - 1, Block.WoodDark);
  box(world, 9, 1, ROOM.d - 1, 9, 7, ROOM.d - 1, Block.WoodDark);
  box(world, 13, 1, ROOM.d - 1, 13, 7, ROOM.d - 1, Block.WoodDark);
  box(world, 9, 7, ROOM.d - 1, 13, 7, ROOM.d - 1, Block.WoodDark);

  // east kitchen door: solid below, glazed above so the fish is visible
  box(world, 21, 1, 12, 21, 3, 14, Block.WoodDark);
  box(world, 21, 4, 12, 21, 6, 14, Block.Glass);
  box(world, 21, 1, 11, 21, 7, 11, Block.WoodDark);
  box(world, 21, 1, 15, 21, 7, 15, Block.WoodDark);
  box(world, 21, 7, 11, 21, 7, 15, Block.WoodDark);

  // kitchen: counter along the east wall, crates to climb it, nothing else yet
  box(world, 27, 1, 11, 29, 3, 15, Block.Wood);
  box(world, 24, 1, 12, 25, 2, 13, Block.Wood);
  box(world, 24, 1, 14, 25, 2, 15, Block.PresentRed);

  // west fireplace: stone breast, hearth, embers, mantel
  box(world, 1, 1, 7, 1, 9, 11, Block.Stone);
  box(world, 1, 1, 8, 1, 3, 10, Block.StoneDark); // firebox
  world.set(1, 1, 9, Block.Ember);
  world.set(1, 1, 10, Block.Ember);
  box(world, 1, 4, 6, 2, 4, 12, Block.WoodDark); // mantel shelf
  // chimney breast above the mantel keeps the stone look
  box(world, 1, 5, 7, 1, 9, 11, Block.Stone);

  // east bookshelf: frame, shelves, books
  box(world, 20, 1, 4, 20, 7, 8, Block.Wood);
  box(world, 20, 4, 4, 20, 4, 8, Block.Wood); // middle shelf board
  const bookTiles = [Block.BookRed, Block.BookGreen, Block.BookGold, Block.BookBlue];
  for (const y of [2, 3, 5, 6]) {
    for (let z = 4; z <= 8; z++) {
      world.set(20, y, z, bookTiles[(y * 3 + z) % 4] as number);
    }
  }

  // sofa against the south wall, facing the fire
  box(world, 5, 1, 14, 10, 1, 15, Block.Sofa); // seat
  box(world, 5, 2, 16, 10, 4, 16, Block.Sofa); // back
  box(world, 5, 2, 14, 5, 3, 15, Block.Sofa); // arm
  box(world, 10, 2, 14, 10, 3, 15, Block.Sofa); // arm

  // coffee table
  box(world, 10, 2, 8, 12, 2, 9, Block.WoodDark);
  box(world, 10, 1, 8, 10, 1, 8, Block.Wood);
  box(world, 12, 1, 8, 12, 1, 8, Block.Wood);
  box(world, 10, 1, 9, 10, 1, 9, Block.Wood);
  box(world, 12, 1, 9, 12, 1, 9, Block.Wood);

  // christmas tree, north-east
  world.set(17, 1, 4, Block.Trunk);
  world.set(17, 2, 4, Block.Trunk);
  box(world, 15, 2, 2, 19, 2, 6, Block.Leaves);
  // carve the corners so the tiers read as branches, not a cake
  world.set(15, 2, 2, Block.Air);
  world.set(19, 2, 2, Block.Air);
  world.set(15, 2, 6, Block.Air);
  world.set(19, 2, 6, Block.Air);
  box(world, 16, 3, 3, 18, 3, 5, Block.Leaves);
  box(world, 16, 4, 4, 18, 4, 4, Block.Leaves);
  world.set(17, 4, 3, Block.Leaves);
  world.set(17, 4, 5, Block.Leaves);
  world.set(17, 5, 4, Block.Leaves);
  world.set(17, 6, 4, Block.Leaves);

  // cat tree, south-west
  box(world, 3, 1, 12, 4, 2, 13, Block.Wood);
  box(world, 2, 3, 11, 5, 3, 14, Block.WoodDark);
}

// Non-voxel dressing: the rug, the snowy world outside the window, and the
// hanging lamp. Lights live in main.ts.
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
    // speckle
    for (let i = 0; i < 900; i++) {
      rc.fillStyle = i % 2 === 0 ? '#7c282c' : '#a03a3c';
      rc.fillRect(Math.floor(Math.random() * 256), Math.floor(Math.random() * 192), 2, 2);
    }
    // border
    rc.strokeStyle = '#d9a92f';
    rc.lineWidth = 6;
    rc.strokeRect(10, 10, 236, 172);
    rc.strokeStyle = '#5f1f22';
    rc.lineWidth = 3;
    rc.strokeRect(20, 20, 216, 152);
    // centre diamond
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
  rug.position.set(12, 1.03, 9.5); // x 7..17, z 6..13
  rug.receiveShadow = true;
  g.add(rug);

  // snow outside
  const snow = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 24),
    new THREE.MeshLambertMaterial({ color: 0xdfe9f2 }),
  );
  snow.rotation.x = -Math.PI / 2;
  snow.position.set(11, 0.98, -12);
  snow.receiveShadow = true;
  g.add(snow);

  // a few pines outside the window
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a3d25 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x1d4a28 });
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xeef4f8 });
  for (const [px, pz, s] of [[-1.5, -4.5, 1.2], [7.5, -6.5, 1.6], [23, -5, 1.3], [16, -8.5, 1.8]] as const) {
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
      // snow cap
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 7), snowMat);
      cap.position.y = (1.4 + i * 1.05) * s + h * 0.32;
      tree.add(cap);
    }
    tree.position.set(px, 1, pz);
    g.add(tree);
  }

  // hanging lamp over the coffee table
  const lamp = new THREE.Group();
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4),
    new THREE.MeshLambertMaterial({ color: 0x2a2a30 }),
  );
  cord.position.y = 8.4;
  lamp.add(cord);
  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.34, 8, 1, true),
    new THREE.MeshLambertMaterial({ color: 0xb8862f, side: THREE.DoubleSide }),
  );
  shade.position.y = 7.72;
  lamp.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd98a }),
  );
  bulb.position.y = 7.6;
  lamp.add(bulb);
  lamp.position.set(11, 0, 8.5);
  g.add(lamp);

  // kitchen pendant
  const klamp = new THREE.Group();
  const kcord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 1.1, 4),
    new THREE.MeshLambertMaterial({ color: 0x2a2a30 }),
  );
  kcord.position.y = 8.45;
  klamp.add(kcord);
  const kshade = new THREE.Mesh(
    new THREE.ConeGeometry(0.36, 0.3, 8, 1, true),
    new THREE.MeshLambertMaterial({ color: 0x7a8a6a, side: THREE.DoubleSide }),
  );
  kshade.position.y = 7.82;
  klamp.add(kshade);
  const kbulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
  );
  kbulb.position.y = 7.7;
  klamp.add(kbulb);
  klamp.position.set(26, 0, 13.5);
  g.add(klamp);

  return g;
}