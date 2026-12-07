// CLOCKWORK ATTIC — input.js
// One job: mouse and keyboard in, game actions out.
// Hovering a hotspot shows its verb (LOOK / TAKE / TALK / ...) beside the
// cursor and turns the cursor into a pointer — the cursor always says what
// will answer back. Clicking acts at once; a refusal still answers with a line.

import { world, hotspotAt, hotspotsFor } from './world.js';
import { LINES } from './dialogue.js';
import { sfx, toggleMute } from './audio.js';

export const input = {
  hover: null,
  mouseX: -1,
  mouseY: -1,
};

function toGameCoords(canvas, clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return [
    ((clientX - r.left) / r.width) * 960,
    ((clientY - r.top) / r.height) * 600,
  ];
}

function soundFor(text) {
  if (text === LINES.lightLantern) return 'lantern';
  if (text === LINES.openGate) return 'gate';
  if (text === LINES.ringBell) return 'bell';
  if (text === LINES.unlockDoor) return 'unlock';
  if (text === LINES.takeKey || text === LINES.takeFlask || text === LINES.takeWick || text === LINES.takeCrank) return 'pickup';
  if (
    text === LINES.needKey ||
    text === LINES.needFlaskWick ||
    text === LINES.needCrank ||
    text === LINES.needLightAndGate
  ) {
    return 'denied';
  }
  return 'click';
}

export function actOn(hotspot) {
  if (!hotspot) return;
  // LOOK-only hotspots (can() false, no action): examine them.
  if (!hotspot.action || !hotspot.can()) {
    world.say(hotspot.look());
    sfx.click();
    return;
  }
  const line = hotspot.action();
  if (line) {
    world.say(line);
    sfx[soundFor(line)]();
  }
}

export function attachInput(canvas, onWinReset) {
  canvas.addEventListener('mousemove', (e) => {
    const [x, y] = toGameCoords(canvas, e.clientX, e.clientY);
    input.mouseX = x;
    input.mouseY = y;
    input.hover = hotspotAt(world.scene, x, y);
    canvas.style.cursor = input.hover ? 'pointer' : 'default';
  });

  canvas.addEventListener('mouseleave', () => {
    input.hover = null;
    canvas.style.cursor = 'default';
  });

  canvas.addEventListener('click', () => {
    // After winning, any click starts a fresh game.
    if (world.flags.won && world.winProgress >= 1) {
      onWinReset();
      return;
    }
    const h = input.hover || hotspotAt(world.scene, input.mouseX, input.mouseY);
    actOn(h);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
      const muted = toggleMute();
      world.say(muted ? 'Sound off.' : 'Sound on.');
      return;
    }
    if (e.key === 'Escape') {
      input.hover = null;
      return;
    }
    // Number keys 1-9 activate the scene's hotspots in listed order.
    const n = Number.parseInt(e.key, 10);
    if (n >= 1 && n <= 9) {
      const h = hotspotsFor(world.scene)[n - 1];
      if (h) actOn(h);
    }
  });
}
