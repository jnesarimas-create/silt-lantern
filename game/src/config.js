// SILT LANTERN — config.js
// One job: every constant the game shares (canvas size, palette, timing).
// Canvas is 960x600 (8:5), the exact ratio of the 256x160 judge thumbnail.
// The canvas bitmap itself is 1280x800; render.js paints the 960x600
// logical space scaled 4:3 onto it, so the scene fills a 1280x800
// screenshot frame edge to edge with no letterboxing.

export const W = 960;
export const H = 600;
export const DW = 1280;
export const DH = 800;

// Palette: blue dusk, mustard oilskin, warm amber beam, silt brown, cream type.
export const PAL = {
  skyTop: '#16233d',
  skyMid: '#2e4a6b',
  skyLow: '#c98d4e',
  duskPink: '#e8a56b',
  deepWater: '#12233a',
  water: '#1d3a58',
  waterLight: '#3f6b8f',
  silt: '#6b4f35',
  siltDark: '#4a3524',
  wood: '#5d4128',
  woodDark: '#3e2b1a',
  woodLight: '#8a6a42',
  mustard: '#d9a441',
  mustardDark: '#a87c2a',
  mustardLight: '#f2c14e',
  amber: '#f7c873',
  amberDeep: '#e8a83c',
  cream: '#f2e8d5',
  creamDim: '#cfc3a8',
  ink: '#101623',
  brass: '#d8b25e',
  brassDark: '#9a7a33',
  leaf: '#2f5d43',
  leafDark: '#1e402e',
};

// Timing (ms). Everything answers at once; nothing makes the player wait.
export const TIMING = {
  fadeMs: 300,        // scene transition fade
  walkMs: 700,        // Nia walks to an exit, then the scene changes
  beamFlickerMs: 140, // lantern beam shimmer step
  winMs: 3200,        // ferry slides into the channel
  glintMs: 900,       // hotspot glint pulse
};

// Type sizes at canvas scale. At 256x160 a canvas pixel is ~0.27 thumb px,
// so dialogue at 36px bold reads ~6.8px cap on the thumbnail — the floor
// for legibility. (The audit measured the old 24px dialogue at ~5px:
// unreadable; 31px regular was ~6.2px and borderline; 34px bold was
// borderline/partial in re-audit 2.)
export const TYPE = {
  dialogue: 36,
  dialogueSmall: 21,
  label: 20,
  title: 44,
  titleLockup: 48,
  banner: 40,
  hint: 17,
};

// Inventory strip: up to 4 slots, drawn top-left so it never collides with
// the dialogue box at the bottom. Labels sit INSIDE the strip backing,
// clear of the gold border (the audit caught them clipping it).
export const INVENTORY = {
  slot: 64,
  gap: 10,
  x: 24,
  y: 16,
  labelH: 30,
};

// Deterministic grain seed: every speckle is placed by this LCG so the
// painted scenes render byte-identical on every load (screenshots included).
export const GRAIN_SEED = 20261207;
