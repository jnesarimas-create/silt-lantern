// CLOCKWORK ATTIC — world.js
// One job: the world itself — scenes, hotspots, items, flags, and the chain.
// Every hotspot carries a verb, a rect, a condition, and what it does.
// The chain: key -> door -> flask + wick -> beacon -> crank -> sluice -> bell.
// (Same 7-gate graph, same rects, same 11 hotspots as the R1 build —
// only the setting, names and lines are re-skinned.)

import { LINES, EXAMINE, misoLine } from './dialogue.js';

export const SCENES = ['shed', 'bank', 'channel'];

export const SCENE_NAMES = {
  shed: 'The Attic',
  bank: 'The Balcony',
  channel: 'The Belfry',
};

// A hotspot: id, scene, rect [x,y,w,h], label, verb shown on hover,
// look text, and the action. Actions return a line to say, or null.
export function buildHotspots() {
  return [
    // ---- Scene 1: the shed ----
    {
      id: 'crate', scene: 'shed', rect: [318, 372, 168, 128],
      label: 'Tool crate', verb: 'LOOK UNDER',
      glint: [470, 478],
      look: () => EXAMINE.crate(world.flags),
      can: () => !world.flags.hasKey,
      action: () => {
        world.flags.hasKey = true;
        world.inventory.push('key');
        return LINES.takeKey;
      },
    },
    {
      id: 'shelf', scene: 'shed', rect: [86, 138, 190, 130],
      label: 'Workbench shelf', verb: 'TAKE',
      glint: [180, 208],
      look: () => EXAMINE.shelf(world.flags),
      can: () => !world.flags.hasFlask || !world.flags.hasWick,
      action: () => {
        if (!world.flags.hasFlask) {
          world.flags.hasFlask = true;
          world.inventory.push('flask');
          return LINES.takeFlask;
        }
        world.flags.hasWick = true;
        world.inventory.push('wick');
        return LINES.takeWick;
      },
    },
    {
      id: 'door', scene: 'shed', rect: [648, 132, 158, 338],
      label: 'Attic door', verb: 'UNLOCK',
      glint: [786, 300],
      look: () => EXAMINE.door(world.flags),
      can: () => true,
      action: () => {
        if (world.flags.doorOpen) {
          world.requestScene('bank', 727);
          return null;
        }
        if (!world.flags.hasKey) return LINES.needKey;
        world.flags.doorOpen = true;
        return LINES.unlockDoor;
      },
    },
    {
      id: 'lamp', scene: 'shed', rect: [428, 52, 104, 128],
      label: 'Hanging lamp', verb: 'LOOK',
      look: () => EXAMINE.lamp(),
      can: () => false,
      action: null,
    },
    {
      id: 'miso', scene: 'shed', rect: [492, 420, 118, 104],
      label: 'Miso the cat', verb: 'TALK',
      // Glint sits above the cat's right ear (580,386), +29/-28 from the
      // head centre — never on the face/eyes (re-audit 2).
      glint: [580, 386],
      look: () => EXAMINE.miso(world.flags),
      can: () => true,
      action: () => misoLine(world.flags),
    },
    // ---- Scene 2: the creek bank ----
    {
      id: 'barrel', scene: 'bank', rect: [84, 400, 150, 124],
      label: 'Rain barrel', verb: 'TAKE',
      glint: [196, 404],
      look: () => EXAMINE.barrel(world.flags),
      can: () => !world.flags.hasCrank,
      action: () => {
        world.flags.hasCrank = true;
        world.inventory.push('crank');
        return LINES.takeCrank;
      },
    },
    {
      id: 'gate', scene: 'bank', rect: [372, 296, 216, 224],
      label: 'Sluice gate', verb: 'OPEN',
      glint: [480, 390],
      look: () => EXAMINE.gate(world.flags),
      can: () => !world.flags.gateOpen,
      action: () => {
        if (!world.flags.hasCrank) return LINES.needCrank;
        world.flags.gateOpen = true;
        return LINES.openGate;
      },
    },
    {
      id: 'post', scene: 'bank', rect: [706, 108, 128, 412],
      label: 'Tower beacon', verb: 'LIGHT',
      glint: [770, 202],
      look: () => EXAMINE.post(world.flags),
      can: () => !world.flags.lanternLit,
      action: () => {
        if (!world.flags.hasFlask || !world.flags.hasWick) return LINES.needFlaskWick;
        world.flags.lanternLit = true;
        return LINES.lightLantern;
      },
    },
    {
      id: 'ferry', scene: 'bank', rect: [130, 300, 220, 100],
      label: 'Mail airship', verb: 'LOOK',
      look: () => EXAMINE.ferry(world.flags),
      can: () => false,
      action: null,
    },
    {
      id: 'shed', scene: 'bank', rect: [8, 296, 72, 204],
      label: 'Attic', verb: 'GO IN',
      glint: [40, 358],
      look: () => 'The attic, warm lamplight in its window. Miso is in there, judging.',
      can: () => true,
      action: () => {
        world.requestScene('shed', 60);
        return null;
      },
    },
    {
      id: 'jetty', scene: 'bank', rect: [812, 420, 148, 140],
      label: 'Belfry stairs', verb: 'WALK',
      glint: [886, 452],
      look: () => EXAMINE.jetty(),
      can: () => true,
      action: () => {
        world.requestScene('channel', 885);
        return null;
      },
    },
    // ---- Scene 3: the channel end ----
    {
      id: 'back', scene: 'channel', rect: [24, 420, 120, 140],
      label: 'Back to the balcony', verb: 'WALK',
      glint: [96, 396],
      look: () => 'The stone stairs run back down to the balcony, and the attic beyond it.',
      can: () => true,
      action: () => {
        world.requestScene('bank', 80);
        return null;
      },
    },
    {
      id: 'bell', scene: 'channel', rect: [688, 140, 132, 180],
      label: 'Tower bell', verb: 'RING',
      glint: [755, 190],
      look: () => EXAMINE.bell(world.flags),
      can: () => !world.flags.bellRung,
      action: () => {
        if (!world.flags.lanternLit || !world.flags.gateOpen) return LINES.needLightAndGate;
        world.flags.bellRung = true;
        world.startWin();
        return LINES.ringBell;
      },
    },
    {
      id: 'ferry2', scene: 'channel', rect: [100, 300, 420, 110],
      label: 'Mail airship', verb: 'LOOK',
      look: () => EXAMINE.ferry(world.flags),
      can: () => false,
      action: null,
    },
    {
      id: 'beam', scene: 'channel', rect: [380, 300, 300, 90],
      label: 'Beacon beam', verb: 'LOOK',
      look: () => EXAMINE.beam(),
      can: () => false,
      action: null,
    },
  ];
}

// Inventory items: id, name, and the colour/shape the strip draws.
export const ITEMS = {
  key: { name: 'Key', color: '#d8b25e', dark: '#9a7a33' },
  flask: { name: 'Flask', color: '#7fae8e', dark: '#4a7a5c' },
  wick: { name: 'Wick', color: '#f2e8d5', dark: '#b8ab8d' },
  crank: { name: 'Crank', color: '#b08a4a', dark: '#7a5c28' },
};

// The world: one mutable object the loop owns. Fresh per load.
export const world = {
  scene: 'shed',
  flags: {
    hasKey: false,
    doorOpen: false,
    hasFlask: false,
    hasWick: false,
    lanternLit: false,
    hasCrank: false,
    gateOpen: false,
    bellRung: false,
    won: false,
  },
  inventory: [],
  dialogue: LINES.intro,
  dialogueAt: 0,
  // Cover title lockup: set only by the screenshot poses, never in play.
  showTitle: false,
  // Macro mechanism close-up (shot 3 pose only): render.js paints the
  // clockwork full-frame instead of the wide scene.
  macroView: false,
  // Scene-change request consumed by the loop (lets Nia walk to the exit,
  // then the fade play, before the scene swaps). exitX is where she walks to.
  pendingScene: null,
  pendingExitX: 0,
  // Win sequence progress 0..1 (ferry slides in), or null when idle.
  winProgress: null,
  // Nia's walk: {fromX, toX, t} or null.
  walk: null,

  requestScene(scene, exitX = 480) {
    this.pendingScene = scene;
    this.pendingExitX = exitX;
  },
  startWin() {
    this.flags.won = true;
    this.winProgress = 0;
  },
  say(text) {
    this.dialogue = text;
    this.dialogueAt = performance.now();
  },
};

export const hotspots = buildHotspots();

export function hotspotsFor(scene) {
  return hotspots.filter((h) => h.scene === scene);
}

export function hotspotAt(scene, x, y) {
  const list = hotspotsFor(scene);
  for (let i = list.length - 1; i >= 0; i--) {
    const [hx, hy, hw, hh] = list[i].rect;
    if (x >= hx && x <= hx + hw && y >= hy && y <= hy + hh) return list[i];
  }
  return null;
}

// The verb a hotspot answers with right now: its action verb when it can
// act, LOOK when it can only be examined. The cursor shows this verb.
export function verbFor(h) {
  if (h.can()) return h.verb;
  return 'LOOK';
}
