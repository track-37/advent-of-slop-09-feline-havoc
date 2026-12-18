// Per-face voxel mesher with per-vertex ambient occlusion (Minecraft-style
// "smooth lighting"). Every visible face becomes one quad; AO comes from the
// three neighbours around each face corner (two edges + one corner) on the
// neighbour plane. Quads are split into opaque / transparent / full-bright
// buckets so the scene can use three materials.

import * as THREE from 'three';
import { BLOCKS, isTransparent } from './blocks';
import { tileUV } from './atlas';
import type { VoxelWorld } from './world';

// Face table: normal, the two tangent axes used for AO, and for each of the
// four loop vertices its offset from the block's min corner plus the (su, sv)
// signs that locate its three AO neighbours.
interface FaceDef {
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  verts: Array<{ off: [number, number, number]; su: number; sv: number }>;
}

const FACES: FaceDef[] = [
  {
    // +x
    n: [1, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, 1],
    verts: [
      { off: [1, 0, 0], su: -1, sv: -1 },
      { off: [1, 1, 0], su: 1, sv: -1 },
      { off: [1, 1, 1], su: 1, sv: 1 },
      { off: [1, 0, 1], su: -1, sv: 1 },
    ],
  },
  {
    // -x
    n: [-1, 0, 0],
    u: [0, 1, 0],
    v: [0, 0, 1],
    verts: [
      { off: [0, 0, 0], su: -1, sv: -1 },
      { off: [0, 0, 1], su: -1, sv: 1 },
      { off: [0, 1, 1], su: 1, sv: 1 },
      { off: [0, 1, 0], su: 1, sv: -1 },
    ],
  },
  {
    // +y
    n: [0, 1, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    verts: [
      { off: [0, 1, 0], su: -1, sv: -1 },
      { off: [0, 1, 1], su: -1, sv: 1 },
      { off: [1, 1, 1], su: 1, sv: 1 },
      { off: [1, 1, 0], su: 1, sv: -1 },
    ],
  },
  {
    // -y
    n: [0, -1, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    verts: [
      { off: [0, 0, 0], su: -1, sv: -1 },
      { off: [1, 0, 0], su: 1, sv: -1 },
      { off: [1, 0, 1], su: 1, sv: 1 },
      { off: [0, 0, 1], su: -1, sv: 1 },
    ],
  },
  {
    // +z
    n: [0, 0, 1],
    u: [1, 0, 0],
    v: [0, 1, 0],
    verts: [
      { off: [0, 0, 1], su: -1, sv: -1 },
      { off: [1, 0, 1], su: 1, sv: -1 },
      { off: [1, 1, 1], su: 1, sv: 1 },
      { off: [0, 1, 1], su: -1, sv: 1 },
    ],
  },
  {
    // -z
    n: [0, 0, -1],
    u: [1, 0, 0],
    v: [0, 1, 0],
    verts: [
      { off: [0, 0, 0], su: -1, sv: -1 },
      { off: [0, 1, 0], su: -1, sv: 1 },
      { off: [1, 1, 0], su: 1, sv: 1 },
      { off: [1, 0, 0], su: 1, sv: -1 },
    ],
  },
];

const AO_LEVELS = [0.55, 0.72, 0.86, 1.0];

class Bucket {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  get empty(): boolean {
    return this.indices.length === 0;
  }

  toGeometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

function occludes(world: VoxelWorld, x: number, y: number, z: number): boolean {
  const id = world.get(x, y, z);
  if (id === 0) return false;
  return !isTransparent(id);
}

export interface ChunkGeometry {
  opaque: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
  basic: THREE.BufferGeometry | null;
}

export function buildChunkGeometry(world: VoxelWorld, bounds: {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
}): ChunkGeometry {
  const opaque = new Bucket();
  const transparent = new Bucket();
  const basic = new Bucket();

  for (let y = bounds.y0; y < bounds.y1; y++) {
    for (let z = bounds.z0; z < bounds.z1; z++) {
      for (let x = bounds.x0; x < bounds.x1; x++) {
        const id = world.get(x, y, z);
        if (id === 0) continue;
        const def = BLOCKS[id];
        if (def === undefined) continue;
        const bucket = def.emissive ? basic : def.transparent ? transparent : opaque;
        const tiles = typeof def.tiles === 'number' ? [def.tiles, def.tiles, def.tiles, def.tiles, def.tiles, def.tiles] : def.tiles;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f] as FaceDef;
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          const neighbour = world.get(nx, ny, nz);
          // Cull against solid neighbours; glass only shows against air.
          if (neighbour !== 0) {
            if (!isTransparent(neighbour)) continue;
            if (isTransparent(id)) continue; // glass-glass: no interior faces
          }

          const tile = tiles[f] ?? 0;
          const { u0, v0, u1, v1 } = tileUV(tile);
          const uvLoop: Array<[number, number]> = [
            [u0, v0],
            [u0, v1],
            [u1, v1],
            [u1, v0],
          ];

          // per-vertex AO + tint
          const ao: number[] = [0, 0, 0, 0];
          const bright: number[] = [1, 1, 1, 1];
          for (let k = 0; k < 4; k++) {
            const vert = face.verts[k] as { off: [number, number, number]; su: number; sv: number };
            if (def.emissive) {
              bright[k] = 1;
              continue;
            }
            const s1 = occludes(world, nx + vert.su * face.u[0], ny + vert.su * face.u[1], nz + vert.su * face.u[2]) ? 1 : 0;
            const s2 = occludes(world, nx + vert.sv * face.v[0], ny + vert.sv * face.v[1], nz + vert.sv * face.v[2]) ? 1 : 0;
            const c = occludes(
              world,
              nx + vert.su * face.u[0] + vert.sv * face.v[0],
              ny + vert.su * face.u[1] + vert.sv * face.v[1],
              nz + vert.su * face.u[2] + vert.sv * face.v[2],
            ) ? 1 : 0;
            const level = s1 !== 0 && s2 !== 0 ? 0 : 3 - (s1 + s2 + c);
            ao[k] = level;
            bright[k] = AO_LEVELS[level] as number;
          }

          // subtle per-block tint so large surfaces do not read as one flat colour
          const h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
          const tint = def.emissive ? 1 : 0.955 + (((h >>> 0) % 101) / 100) * 0.09;

          const base = bucket.positions.length / 3;
          for (let k = 0; k < 4; k++) {
            const vert = face.verts[k] as { off: [number, number, number]; su: number; sv: number };
            bucket.positions.push(x + vert.off[0], y + vert.off[1], z + vert.off[2]);
            bucket.normals.push(face.n[0], face.n[1], face.n[2]);
            const uv = uvLoop[k] as [number, number];
            bucket.uvs.push(uv[0], uv[1]);
            const b = bright[k] as number;
            bucket.colors.push(b * tint, b * tint, b * tint);
          }
          // flip the split diagonal when AO would otherwise show a seam
          if ((ao[0] as number) + (ao[2] as number) > (ao[1] as number) + (ao[3] as number)) {
            bucket.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          } else {
            bucket.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
  }

  return {
    opaque: opaque.empty ? null : opaque.toGeometry(),
    transparent: transparent.empty ? null : transparent.toGeometry(),
    basic: basic.empty ? null : basic.toGeometry(),
  };
}