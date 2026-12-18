// Flat-array voxel world with dirty-chunk tracking. Chunk size 16; the cabin
// is small enough that a whole world is a handful of chunks, and a knocked-out
// block only remeshes its own chunk.

import { Block, isSolid } from './blocks';

export const CHUNK = 16;

export class VoxelWorld {
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly data: Uint8Array;
  readonly dirty = new Set<number>();
  private readonly chunksX: number;
  private readonly chunksY: number;
  private readonly chunksZ: number;

  constructor(w: number, h: number, d: number) {
    this.w = w;
    this.h = h;
    this.d = d;
    this.data = new Uint8Array(w * h * d);
    this.chunksX = Math.ceil(w / CHUNK);
    this.chunksY = Math.ceil(h / CHUNK);
    this.chunksZ = Math.ceil(d / CHUNK);
  }

  idx(x: number, y: number, z: number): number {
    return x + this.w * (z + this.d * y);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d;
  }

  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return Block.Air;
    const id = this.data[this.idx(x, y, z)];
    return id === undefined ? Block.Air : id;
  }

  solidAt(x: number, y: number, z: number): boolean {
    return isSolid(this.get(x, y, z));
  }

  set(x: number, y: number, z: number, id: number): void {
    if (!this.inBounds(x, y, z)) return;
    const i = this.idx(x, y, z);
    if (this.data[i] === id) return;
    this.data[i] = id;
    this.markDirtyAround(x, y, z);
  }

  /** Mark the chunk containing (x,y,z) dirty — and the neighbour chunk when the
   *  block sits on a chunk border, because AO reads one block outside. */
  private markDirtyAround(x: number, y: number, z: number): void {
    this.dirty.add(this.chunkIndex(x, y, z));
    const cx = Math.floor(x / CHUNK);
    const cy = Math.floor(y / CHUNK);
    const cz = Math.floor(z / CHUNK);
    if (x % CHUNK === 0 && cx > 0) this.dirty.add(this.chunkIndex(cx - 1, cy, cz));
    if (x % CHUNK === CHUNK - 1 && cx < this.chunksX - 1) this.dirty.add(this.chunkIndex(cx + 1, cy, cz));
    if (y % CHUNK === 0 && cy > 0) this.dirty.add(this.chunkIndex(cx, cy - 1, cz));
    if (y % CHUNK === CHUNK - 1 && cy < this.chunksY - 1) this.dirty.add(this.chunkIndex(cx, cy + 1, cz));
    if (z % CHUNK === 0 && cz > 0) this.dirty.add(this.chunkIndex(cx, cy, cz - 1));
    if (z % CHUNK === CHUNK - 1 && cz < this.chunksZ - 1) this.dirty.add(this.chunkIndex(cx, cy, cz + 1));
  }

  chunkIndex(cx: number, cy: number, cz: number): number {
    return cx + this.chunksX * (cz + this.chunksZ * cy);
  }

  chunkBounds(ci: number): { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number } {
    const cy = Math.floor(ci / (this.chunksX * this.chunksZ));
    const rem = ci - cy * this.chunksX * this.chunksZ;
    const cz = Math.floor(rem / this.chunksX);
    const cx = rem - cz * this.chunksX;
    return {
      x0: cx * CHUNK,
      y0: cy * CHUNK,
      z0: cz * CHUNK,
      x1: Math.min(this.w, (cx + 1) * CHUNK),
      y1: Math.min(this.h, (cy + 1) * CHUNK),
      z1: Math.min(this.d, (cz + 1) * CHUNK),
    };
  }

  get chunkCount(): number {
    return this.chunksX * this.chunksY * this.chunksZ;
  }
}