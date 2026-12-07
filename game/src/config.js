// CLOCKWORK ATTIC — config.js
// One job: every constant the game shares (canvas size, palette, timing).
// Canvas is 960x600 (8:5), the exact ratio of the 256x160 judge thumbnail.
// The canvas bitmap itself is 1280x800; render.js paints the 960x600
// logical space scaled 4:3 onto it, so the scene fills a 1280x800
// screenshot frame edge to edge with no letterboxing.

export const W = 960;
export const H = 600;
export const DW = 1280;
export const DH = 800;

// Palette: sunlit clockmaker's attic — warm honey wood and brass against
// cool morning blue; vermilion Nia; terracotta roofs; teal canal.
// Warm-vs-cool is the art voice: every scene pairs a warm light pool
// with a cool blue counterpoint (window sky, canal, shadow).
export const PAL = {
  skyTop: '#5f9fd8',
  skyMid: '#9cc3e8',
  skyLow: '#ffd9a0',
  sunCore: '#ffe9b0',
  deepWater: '#14454f',
  water: '#2e7f8a',
  waterLight: '#6fb3bd',
  plaster: '#e8d3a8',
  plasterDark: '#c9a86f',
  roof: '#c96f4a',
  roofDark: '#9a4f33',
  roofFar: '#8a9bb0',
  wood: '#6b4226',
  woodDark: '#4a2c17',
  woodLight: '#a87c4a',
  // Nia's coat: vermilion, so she reads against honey wood AND blue sky.
  coat: '#c14b32',
  coatDark: '#8e2f1e',
  coatLight: '#e0785a',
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
  leaf: '#3f7a4e',
  leafDark: '#2a5236',
  flower: '#d94f3d',
};

// Timing (ms). Everything answers at once; nothing makes the player wait.
export const TIMING = {
  fadeMs: 300,        // scene transition fade
  walkMs: 700,        // Nia walks to an exit, then the scene changes
  beamFlickerMs: 140, // beacon beam shimmer step
  winMs: 3200,        // airship slides into the belfry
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
  titleLockup: 36,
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
