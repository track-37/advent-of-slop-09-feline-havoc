// Procedural 8x8 grid of 16px tiles on one 128x128 canvas. Everything is
// drawn at runtime; there are no image assets. Tile indices are referenced
// from src/blocks.ts.

export const ATLAS_TILES = 8;
export const TILE_PX = 16;
export const ATLAS_PX = ATLAS_TILES * TILE_PX; // 128

type Ctx = CanvasRenderingContext2D;

// Small deterministic RNG so the atlas is identical on every load.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function px(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function fill(ctx: Ctx, ox: number, oy: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(ox, oy, TILE_PX, TILE_PX);
}

function speckle(ctx: Ctx, ox: number, oy: number, seed: number, color: string, n: number): void {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    px(ctx, ox + Math.floor(r() * TILE_PX), oy + Math.floor(r() * TILE_PX), color);
  }
}

function hline(ctx: Ctx, ox: number, oy: number, y: number, color: string, x0 = 0, x1 = TILE_PX): void {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x0, oy + y, x1 - x0, 1);
}

function vline(ctx: Ctx, ox: number, oy: number, x: number, color: string, y0 = 0, y1 = TILE_PX): void {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y0, 1, y1 - y0);
}

// Each tile is drawn at grid (tx, ty); ty counts from the top of the canvas.
const painters: Record<number, (ctx: Ctx, ox: number, oy: number) => void> = {
  // 1: log wall, horizontal grain
  1: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#8a5a33');
    speckle(ctx, ox, oy, 11, '#7c4f2c', 26);
    speckle(ctx, ox, oy, 12, '#96653c', 18);
    hline(ctx, ox, oy, 3, '#6e4526');
    hline(ctx, ox, oy, 4, '#7c4f2c');
    hline(ctx, ox, oy, 9, '#6e4526');
    hline(ctx, ox, oy, 10, '#7c4f2c');
    hline(ctx, ox, oy, 14, '#6e4526', 0, 16);
  },
  // 2: log end, growth rings
  2: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#9c6b3d');
    const r = rng(21);
    for (let i = 0; i < 4; i++) {
      const inset = 2 + i * 2;
      ctx.strokeStyle = i % 2 === 0 ? '#7a4f2a' : '#8a5c33';
      ctx.strokeRect(ox + inset + 0.5, oy + inset + 0.5, TILE_PX - inset * 2 - 1, TILE_PX - inset * 2 - 1);
      void r;
    }
    px(ctx, ox + 8, oy + 8, '#5f3d20');
  },
  // 3: floor planks
  3: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#a0703f');
    speckle(ctx, ox, oy, 31, '#91633a', 22);
    speckle(ctx, ox, oy, 32, '#ad7c49', 14);
    vline(ctx, ox, oy, 0, '#6e4a28');
    vline(ctx, ox, oy, 5, '#7c5530');
    vline(ctx, ox, oy, 11, '#6e4a28');
    // grain
    hline(ctx, ox, oy, 4, '#91633a', 1, 5);
    hline(ctx, ox, oy, 9, '#91633a', 6, 11);
    hline(ctx, ox, oy, 13, '#91633a', 12, 16);
  },
  // 4: ceiling planks, darker
  4: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#6e4a2c');
    speckle(ctx, ox, oy, 41, '#63422a', 20);
    vline(ctx, ox, oy, 0, '#4f3520');
    vline(ctx, ox, oy, 7, '#5a3d25');
    vline(ctx, ox, oy, 13, '#4f3520');
  },
  // 5: stone
  5: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#8d8d94');
    const r = rng(51);
    for (let i = 0; i < 7; i++) {
      const bx = Math.floor(r() * 12);
      const by = Math.floor(r() * 12);
      const bw = 3 + Math.floor(r() * 4);
      const bh = 3 + Math.floor(r() * 4);
      ctx.fillStyle = r() > 0.5 ? '#7c7c85' : '#9a9aa1';
      ctx.fillRect(ox + bx, oy + by, bw, bh);
      ctx.strokeStyle = '#5f5f68';
      ctx.strokeRect(ox + bx + 0.5, oy + by + 0.5, bw - 1, bh - 1);
    }
  },
  // 6: hearth, dark stone
  6: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#4a4a52');
    speckle(ctx, ox, oy, 61, '#3f3f47', 24);
    speckle(ctx, ox, oy, 62, '#565660', 12);
  },
  // 7: firebrick
  7: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#5a3a30');
    hline(ctx, ox, oy, 5, '#3f2a22');
    hline(ctx, ox, oy, 11, '#3f2a22');
    vline(ctx, ox, oy, 4, '#3f2a22', 0, 5);
    vline(ctx, ox, oy, 10, '#3f2a22', 6, 11);
    vline(ctx, ox, oy, 6, '#3f2a22', 12, 16);
    speckle(ctx, ox, oy, 71, '#6b463a', 14);
  },
  // 8: glass (bright, mostly flat; transparency comes from the material)
  8: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#cfe4ee');
    ctx.fillStyle = '#e8f4fa';
    ctx.beginPath();
    ctx.moveTo(ox + 2, oy + 14);
    ctx.lineTo(ox + 10, oy + 2);
    ctx.lineTo(ox + 13, oy + 2);
    ctx.lineTo(ox + 5, oy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b8d4e2';
    ctx.fillRect(ox, oy, TILE_PX, 1);
    ctx.fillRect(ox, oy + 15, TILE_PX, 1);
  },
  // 9: snow
  9: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#eef4f8');
    speckle(ctx, ox, oy, 91, '#dde9f2', 20);
    speckle(ctx, ox, oy, 92, '#ffffff', 14);
  },
  // 10: christmas-tree leaves
  10: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#2e6b34');
    speckle(ctx, ox, oy, 101, '#245829', 30);
    speckle(ctx, ox, oy, 102, '#3a7d40', 22);
    speckle(ctx, ox, oy, 103, '#1d4a22', 10);
  },
  // 11: dark pine (outside)
  11: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#1d4a28');
    speckle(ctx, ox, oy, 111, '#163a1f', 26);
    speckle(ctx, ox, oy, 112, '#265c32', 14);
  },
  // 12: trunk bark
  12: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#6b4a2f');
    vline(ctx, ox, oy, 2, '#573d26');
    vline(ctx, ox, oy, 6, '#573d26');
    vline(ctx, ox, oy, 10, '#573d26');
    vline(ctx, ox, oy, 13, '#573d26');
    speckle(ctx, ox, oy, 121, '#7c5738', 12);
  },
  // 13: furniture wood
  13: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#a5764a');
    speckle(ctx, ox, oy, 131, '#96693f', 20);
    speckle(ctx, ox, oy, 132, '#b3835a', 12);
    hline(ctx, ox, oy, 6, '#96693f', 2, 14);
    hline(ctx, ox, oy, 12, '#96693f', 0, 9);
  },
  // 14: dark wood (doors, frames, beams)
  14: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#6e4a2c');
    speckle(ctx, ox, oy, 141, '#63422a', 18);
    hline(ctx, ox, oy, 4, '#5a3d25');
    hline(ctx, ox, oy, 10, '#5a3d25');
  },
  // 15: sofa fabric, woven red
  15: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#a33b3b');
    for (let y = 0; y < TILE_PX; y += 2) hline(ctx, ox, oy, y, '#963535');
    for (let x = 0; x < TILE_PX; x += 2) vline(ctx, ox, oy, x, '#ae4444');
    speckle(ctx, ox, oy, 151, '#8e2f2f', 10);
  },
  // 16-19: book spines
  16: (ctx, ox, oy) => books(ctx, ox, oy, '#b0413e', '#8e3330', '#d9a92f'),
  17: (ctx, ox, oy) => books(ctx, ox, oy, '#3f6b4a', '#325539', '#c2953c'),
  18: (ctx, ox, oy) => books(ctx, ox, oy, '#c2953c', '#a37c2f', '#8e3330'),
  19: (ctx, ox, oy) => books(ctx, ox, oy, '#3f5a7d', '#324863', '#c2953c'),
  // 20: gold
  20: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#d9a92f');
    speckle(ctx, ox, oy, 201, '#c2952a', 14);
    ctx.fillStyle = '#f0cd6e';
    ctx.fillRect(ox + 2, oy + 2, 5, 2);
    ctx.fillRect(ox + 9, oy + 8, 4, 2);
  },
  // 21: ember (full-bright)
  21: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#ff7a1e');
    speckle(ctx, ox, oy, 211, '#ffb03a', 26);
    speckle(ctx, ox, oy, 212, '#e85410', 16);
    speckle(ctx, ox, oy, 213, '#ffe08a', 8);
  },
  // 22: rug field (border drawn by the rug mesh material)
  22: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#8e2f33');
    speckle(ctx, ox, oy, 221, '#7c282c', 26);
    speckle(ctx, ox, oy, 222, '#a03a3c', 16);
    // simple diamond motif
    ctx.fillStyle = '#d9a92f';
    ctx.fillRect(ox + 7, oy + 3, 2, 2);
    ctx.fillRect(ox + 5, oy + 5, 2, 2);
    ctx.fillRect(ox + 9, oy + 5, 2, 2);
    ctx.fillRect(ox + 3, oy + 7, 2, 2);
    ctx.fillRect(ox + 11, oy + 7, 2, 2);
    ctx.fillRect(ox + 5, oy + 9, 2, 2);
    ctx.fillRect(ox + 9, oy + 9, 2, 2);
    ctx.fillRect(ox + 7, oy + 11, 2, 2);
  },
  // 23: present, red wrap
  23: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#b23a3a');
    speckle(ctx, ox, oy, 231, '#f0e2c8', 8);
    ctx.fillStyle = '#d9a92f';
    ctx.fillRect(ox + 7, oy, 2, TILE_PX);
    ctx.fillRect(ox, oy + 7, TILE_PX, 2);
  },
  // 24: present, green wrap
  24: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#2f6b45');
    speckle(ctx, ox, oy, 241, '#f0e2c8', 8);
    ctx.fillStyle = '#b23a3a';
    ctx.fillRect(ox + 7, oy, 2, TILE_PX);
    ctx.fillRect(ox, oy + 7, TILE_PX, 2);
  },
  // 25: ribbon
  25: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#d9a92f');
    hline(ctx, ox, oy, 4, '#c2952a');
    hline(ctx, ox, oy, 10, '#c2952a');
    speckle(ctx, ox, oy, 251, '#f0cd6e', 10);
  },
  // 26: kitchen counter, warm cream tile (reads as kitchen, not furniture)
  26: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#e9d9b8');
    for (let y = 0; y < TILE_PX; y += 4) hline(ctx, ox, oy, y, '#c8b183');
    for (let x = 0; x < TILE_PX; x += 4) vline(ctx, ox, oy, x, '#d4c09a');
    speckle(ctx, ox, oy, 261, '#dcc9a4', 14);
  },
  // 27: climbing crate, light pine with corner posts
  27: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#c29559');
    speckle(ctx, ox, oy, 271, '#b3874c', 18);
    hline(ctx, ox, oy, 3, '#a5764a');
    hline(ctx, ox, oy, 12, '#a5764a');
    vline(ctx, ox, oy, 1, '#8a5a33');
    vline(ctx, ox, oy, 14, '#8a5a33');
    hline(ctx, ox, oy, 7, '#b3874c', 2, 14);
  },
  // 28: the kitchen door, painted red with panels and a brass knob
  28: (ctx, ox, oy) => {
    fill(ctx, ox, oy, '#8e2f33');
    ctx.fillStyle = '#7c282c';
    ctx.fillRect(ox + 3, oy + 2, 10, 5);
    ctx.fillRect(ox + 3, oy + 9, 10, 5);
    ctx.strokeStyle = '#6b2226';
    ctx.strokeRect(ox + 3.5, oy + 2.5, 9, 4);
    ctx.strokeRect(ox + 3.5, oy + 9.5, 9, 4);
    px(ctx, ox + 12, oy + 8, '#d9a92f');
    px(ctx, ox + 12, oy + 7, '#f0cd6e');
  },
};

function books(ctx: Ctx, ox: number, oy: number, base: string, dark: string, band: string): void {
  fill(ctx, ox, oy, base);
  // vertical spine gaps
  vline(ctx, ox, oy, 3, dark);
  vline(ctx, ox, oy, 8, dark);
  vline(ctx, ox, oy, 12, dark);
  // gilt bands
  ctx.fillStyle = band;
  ctx.fillRect(ox + 1, oy + 3, 2, 1);
  ctx.fillRect(ox + 5, oy + 10, 2, 1);
  ctx.fillRect(ox + 9, oy + 5, 2, 1);
  ctx.fillRect(ox + 13, oy + 12, 2, 1);
  speckle(ctx, ox, oy, 160 + ox, dark, 8);
}

export function buildAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('2d context unavailable');
  ctx.imageSmoothingEnabled = false;
  // placeholder behind everything
  fill(ctx, 0, 0, '#101014');
  for (const key of Object.keys(painters)) {
    const t = Number(key);
    const tx = t % ATLAS_TILES;
    const ty = Math.floor(t / ATLAS_TILES);
    painters[t]?.(ctx, tx * TILE_PX, ty * TILE_PX);
  }
  return canvas;
}

// UV rectangle of a tile inside the atlas, inset half a texel to avoid bleed.
export function tileUV(t: number): { u0: number; v0: number; u1: number; v1: number } {
  const tx = t % ATLAS_TILES;
  const ty = Math.floor(t / ATLAS_TILES);
  const inset = 0.5 / ATLAS_PX;
  const u0 = tx / ATLAS_TILES + inset;
  const u1 = (tx + 1) / ATLAS_TILES - inset;
  const v1 = 1 - ty / ATLAS_TILES - inset; // top of the tile
  const v0 = 1 - (ty + 1) / ATLAS_TILES + inset; // bottom
  return { u0, v0, u1, v1 };
}