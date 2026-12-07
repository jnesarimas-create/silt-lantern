// CLOCKWORK ATTIC — main.js
// One job: the game loop. It owns the canvas, the clock, scene fades,
// Nia's walk, and the win sequence — and nothing else.
// Start: the attic in morning sun, Nia, Miso, and a dark beacon.

import { W, H, TIMING } from './config.js';
import { world } from './world.js';
import { LINES } from './dialogue.js';
import { draw, NIA_SPOTS } from './render.js';
import { input, attachInput } from './input.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Read-only debug handle for the automated playthrough probe (clicks are
// real mouse events; this only reads state back to assert each step).
window.__world = world;
window.__input = input;

// Fit the 960x600 canvas into the window, keeping the 8:5 ratio, so the
// game fills a 1280x800 screenshot viewport exactly and letterboxes elsewhere.
function fit() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fit);
fit();

let fade = 0; // 0..1 black overlay for scene changes
let fadeDir = 0; // -1 fading out, +1 fading in
let lastT = 0;
let shotFrozen = false;

function resetGame() {
  world.scene = 'shed';
  world.flags = {
    hasKey: false,
    doorOpen: false,
    hasFlask: false,
    hasWick: false,
    lanternLit: false,
    hasCrank: false,
    gateOpen: false,
    bellRung: false,
    won: false,
  };
  world.inventory = [];
  world.pendingScene = null;
  world.winProgress = null;
  world.walk = null;
  world.showTitle = false;
  world.macroView = false;
  world.say(LINES.intro);
}

function step(now) {
  const dt = Math.min(50, now - (lastT || now));
  lastT = now;

  // Win sequence: the ferry slides into the channel over TIMING.winMs.
  if (world.winProgress !== null && world.winProgress < 1) {
    world.winProgress = Math.min(1, world.winProgress + dt / TIMING.winMs);
    if (world.winProgress === 1) sfx.horn();
  }

  // Scene change: Nia walks to the exit first, then the fade plays.
  if (world.pendingScene && !world.walk && fadeDir === 0 && fade === 0) {
    const [sx] = NIA_SPOTS[world.scene];
    world.walk = {
      fromX: sx,
      toX: world.pendingExitX,
      t: 0,
      target: world.pendingScene,
    };
  }
  if (world.walk) {
    world.walk.t += dt;
    if (world.walk.t >= TIMING.walkMs) {
      world.walk = null;
      fadeDir = -1;
    }
  }
  if (fadeDir === -1) {
    fade = Math.min(1, fade + dt / TIMING.fadeMs);
    if (fade === 1) {
      world.scene = world.pendingScene;
      world.pendingScene = null;
      fadeDir = 1;
    }
  } else if (fadeDir === 1) {
    fade = Math.max(0, fade - dt / TIMING.fadeMs);
    if (fade === 0) fadeDir = 0;
  }

  draw(ctx, now, input.hover, fade);
  if (!shotFrozen) requestAnimationFrame(step);
}

attachInput(canvas, resetGame);

// Screenshot poses (?shot=N) render one frozen frame and stop the loop.
// The pose is the game's own state machine, set deterministically.
import { applyShot } from './shots.js';
const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) {
  applyShot(Number(shot));
  shotFrozen = true;
  draw(ctx, 1200, null, 0);
} else {
  requestAnimationFrame(step);
}
