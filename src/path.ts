// Tap-to-move: A* over the room's standable columns. A column is standable
// when the cat's feet have a resting height above its topmost block; edges
// allow walking (and one-block steps), a two-block jump-climb with headroom,
// and drops of up to six blocks. Diagonals need both side columns within one
// block of the source height, so the cat never cuts a corner through a gap.

import type { VoxelWorld } from './world';

export interface Waypoint {
  x: number;
  y: number;
  z: number;
}

/** The y the cat's feet rest at on column (x,z); -1 when the column has no
 *  floor (outside the cabin). */
export function standY(world: VoxelWorld, x: number, z: number): number {
  if (x < 0 || z < 0 || x >= world.w || z >= world.d) return -1;
  for (let y = world.h - 1; y >= 0; y--) {
    if (world.solidAt(x, y, z)) return y + 1;
  }
  return -1;
}

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function findPath(world: VoxelWorld, from: Waypoint, goal: Waypoint): Waypoint[] | null {
  const W = world.w;
  const D = world.d;
  // stand table: feet-resting y per column
  const stand = new Int16Array(W * D);
  for (let z = 0; z < D; z++) {
    for (let x = 0; x < W; x++) {
      stand[x + z * W] = standY(world, x, z);
    }
  }

  const inGrid = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < W && z < D;
  const standAt = (x: number, z: number): number => (inGrid(x, z) ? (stand[x + z * W] as number) : -1);

  // --- start / goal columns: the exact column when standable, else the
  // nearest standable column within two tiles, so a tap on a wall top still
  // sends the cat to its base ---
  const c0x = Math.floor(from.x);
  const c0z = Math.floor(from.z);
  const ownKey = c0x + c0z * W;
  const gcx = Math.floor(goal.x);
  const gcz = Math.floor(goal.z);

  const collect = (cx: number, cz: number, r: number): Array<[number, number, number]> => {
    const out: Array<[number, number, number]> = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const z = cz + dz;
        if (inGrid(x, z) && standAt(x, z) > 0) out.push([x, z, standAt(x, z) as number]);
      }
    }
    return out;
  };

  // exact column first; the two-tile ring is only a fallback, so a tap on a
  // reachable floor never settles for "near enough"
  const exactY = standAt(gcx, gcz);
  const goalSets: Array<Array<[number, number, number]>> = [];
  if (exactY > 0) goalSets.push([[gcx, gcz, exactY]]);
  const ring = collect(gcx, gcz, 2);
  if (ring.length > 0) goalSets.push(ring);
  if (goalSets.length === 0) return null;
  // already standing on the primary goal (exact column, or the ring when the
  // exact column is not standable)? then there is nothing to walk
  const primary = goalSets[0] as Array<[number, number, number]>;
  if (primary.some(([x, z]) => x + z * W === ownKey)) return [];

  const startCols: Array<[number, number]> = [];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = c0x + dx;
      const z = c0z + dz;
      if (inGrid(x, z) && standAt(x, z) > 0) startCols.push([x, z]);
    }
  }
  if (startCols.length === 0) return null;
  startCols.sort((a, b) => {
    const da = Math.hypot((a[0] as number) + 0.5 - from.x, (a[1] as number) + 0.5 - from.z);
    const db = Math.hypot((b[0] as number) + 0.5 - from.x, (b[1] as number) + 0.5 - from.z);
    return da - db;
  });

  const edgeOK = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    const dy = by - ay;
    if (dy > 2 || dy < -6) return false;
    if (dy === 2) {
      // jump-climb: the source column needs headroom for the leap
      if (world.solidAt(ax, ay + 1, az)) return false;
      if (world.solidAt(ax, ay + 2, az)) return false;
    }
    if (ax !== bx && az !== bz) {
      // diagonal: both side columns within one block of the source height
      const sy = standAt(ax + (bx - ax), az);
      const sz = standAt(ax, az + (bz - az));
      if (sy <= 0 || sz <= 0 || Math.abs(sy - ay) > 1 || Math.abs(sz - ay) > 1) return false;
    }
    return true;
  };

  const sCol = startCols[0] as [number, number];
  const sNode = (sCol[0] as number) + (sCol[1] as number) * W;

  const runAStar = (goalCols: Array<[number, number, number]>): Waypoint[] | null => {
    const N = W * D;
    const g = new Float32Array(N);
    g.fill(Infinity);
    const parent = new Int32Array(N);
    parent.fill(-1);
    const closed = new Uint8Array(N);
    const open: number[] = [];

    const h = (i: number): number => {
      const x = i % W;
      const z = Math.floor(i / W);
      const sy = stand[i] as number;
      let best = Infinity;
      for (const [gx, gz, gy] of goalCols) {
        const d = Math.abs(gx - x) + Math.abs(gz - z) + 0.5 * Math.abs(gy - sy);
        if (d < best) best = d;
      }
      return best;
    };

    g[sNode] = 0;
    open.push(sNode);

    let goalNode = -1;
    while (open.length > 0) {
      // pop the lowest f (linear scan: the grid is 31x18, no heap needed)
      let bi = 0;
      for (let i = 1; i < open.length; i++) {
        const a = open[i] as number;
        const b = open[bi] as number;
        if ((g[a] as number) + h(a) < (g[b] as number) + h(b)) bi = i;
      }
      const cur = open.splice(bi, 1)[0] as number;
      if ((closed[cur] as number) === 1) continue;
      closed[cur] = 1;
      if (goalKeysHit(goalCols, cur, W)) {
        goalNode = cur;
        break;
      }
      const cx = cur % W;
      const cz = Math.floor(cur / W);
      const cy = stand[cur] as number;
      for (const [dx, dz] of DIRS) {
        const nx = cx + (dx as number);
        const nz = cz + (dz as number);
        if (!inGrid(nx, nz)) continue;
        const nk = nx + nz * W;
        if ((closed[nk] as number) === 1) continue;
        const ny = standAt(nx, nz);
        if (ny <= 0) continue;
        if (!edgeOK(cx, cy, cz, nx, ny, nz)) continue;
        const diagonal = dx !== 0 && dz !== 0;
        const cost = 1 + (diagonal ? 0.4142 : 0) + Math.abs(ny - cy) * 0.5;
        const ng = (g[cur] as number) + cost;
        if (ng < (g[nk] as number)) {
          g[nk] = ng;
          parent[nk] = cur;
          open.push(nk);
        }
      }
    }

    if (goalNode === -1) return null;
    const out: Waypoint[] = [];
    let n = goalNode;
    while (n !== -1 && n !== sNode) {
      const x = n % W;
      const z = Math.floor(n / W);
      out.push({ x: (x as number) + 0.5, y: stand[n] as number, z: (z as number) + 0.5 });
      n = parent[n] as number;
    }
    out.reverse();
    return out;
  };

  for (const set of goalSets) {
    const path = runAStar(set);
    if (path !== null) return path;
  }
  return null;
}

function goalKeysHit(goalCols: Array<[number, number, number]>, node: number, W: number): boolean {
  const x = node % W;
  const z = Math.floor(node / W);
  for (const [gx, gz] of goalCols) {
    if (gx === x && gz === z) return true;
  }
  return false;
}