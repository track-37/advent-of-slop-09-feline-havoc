// Block ids and their atlas tiles. Tile indices address an 8x8 grid of 16px
// tiles in the procedural atlas (src/atlas.ts).

export const Block = {
  Air: 0,
  Log: 1, // log-cabin wall, side grain
  LogEnd: 2, // log-cabin wall, corner post with rings
  Planks: 3, // floor
  PlanksDark: 4, // ceiling
  Stone: 5, // fireplace, chimney
  StoneDark: 6, // hearth interior
  Brick: 7, // firebox back
  Glass: 8, // window (transparent)
  Snow: 9,
  Leaves: 10, // christmas tree
  PineDark: 11, // outside pines
  Trunk: 12, // tree trunk
  Wood: 13, // furniture
  WoodDark: 14, // doors, frames, beams
  Sofa: 15,
  BookRed: 16,
  BookGreen: 17,
  BookGold: 18,
  BookBlue: 19,
  Gold: 20, // mantel decor, knob
  Ember: 21, // fire (bright, no shading)
  Rug: 22, // flat rug (drawn as a thin slab, not a full block)
  PresentRed: 23,
  PresentGreen: 24,
  Ribbon: 25,
  Counter: 26, // kitchen counter, pale tile top
  Crate: 27, // climbing crate, light pine
  Door: 28, // the kitchen door, painted red
} as const;

export interface BlockDef {
  name: string;
  /** tile per face: +x, -x, +y, -y, +z, -z; a single number means all faces */
  tiles: number[] | number;
  /** defaults to true */
  solid?: boolean;
  transparent?: boolean;
  /** unlit, full-bright (embers, lights) */
  emissive?: boolean;
}

const all = (t: number): number[] => [t, t, t, t, t, t];

export const BLOCKS: Record<number, BlockDef> = {
  [Block.Air]: { name: 'air', tiles: all(0), solid: false },
  [Block.Log]: { name: 'log', tiles: all(1) },
  [Block.LogEnd]: { name: 'log end', tiles: all(2) },
  [Block.Planks]: { name: 'planks', tiles: all(3) },
  [Block.PlanksDark]: { name: 'ceiling', tiles: all(4) },
  [Block.Stone]: { name: 'stone', tiles: all(5) },
  [Block.StoneDark]: { name: 'hearth', tiles: all(6) },
  [Block.Brick]: { name: 'brick', tiles: all(7) },
  [Block.Glass]: { name: 'glass', tiles: all(8), solid: true, transparent: true },
  [Block.Snow]: { name: 'snow', tiles: all(9) },
  [Block.Leaves]: { name: 'leaves', tiles: all(10) },
  [Block.PineDark]: { name: 'pine', tiles: all(11) },
  [Block.Trunk]: { name: 'trunk', tiles: all(12) },
  [Block.Wood]: { name: 'wood', tiles: all(13) },
  [Block.WoodDark]: { name: 'dark wood', tiles: all(14) },
  [Block.Sofa]: { name: 'sofa', tiles: all(15) },
  [Block.BookRed]: { name: 'books', tiles: all(16) },
  [Block.BookGreen]: { name: 'books', tiles: all(17) },
  [Block.BookGold]: { name: 'books', tiles: all(18) },
  [Block.BookBlue]: { name: 'books', tiles: all(19) },
  [Block.Gold]: { name: 'gold', tiles: all(20) },
  [Block.Ember]: { name: 'ember', tiles: all(21), emissive: true },
  [Block.Rug]: { name: 'rug', tiles: all(22) },
  [Block.PresentRed]: { name: 'present', tiles: all(23) },
  [Block.PresentGreen]: { name: 'present', tiles: all(24) },
  [Block.Ribbon]: { name: 'ribbon', tiles: all(25) },
  [Block.Counter]: { name: 'counter', tiles: all(26) },
  [Block.Crate]: { name: 'crate', tiles: all(27) },
  [Block.Door]: { name: 'door', tiles: all(28) },
};

export const isSolid = (id: number): boolean => BLOCKS[id]?.solid !== false;
export const isTransparent = (id: number): boolean => BLOCKS[id]?.transparent === true;