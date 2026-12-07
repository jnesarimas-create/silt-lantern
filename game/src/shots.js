// SILT LANTERN — shots.js
// One job: the four screenshot poses (?shot=1..4).
// Each pose sets the game's own state machine deterministically — the shot
// is the game itself rendering, never an edit or a composite.
// Shot order is the dossier order; shot 1 is the cover.
//
// Every pose is ONE coherent game state: inventory, dialogue, and glints
// all match the same moment, so no shot shows an item held before it was
// taken, a solved prop still glowing, or a line from another moment.
// The cover keeps what the bounty asks for: a painted scene, the
// character, three usable-looking hotspots, a dialogue line, and an
// inventory strip with two objects in it.

import { world } from './world.js';
import { LINES, misoLine } from './dialogue.js';

function setFlags(flags) {
  Object.assign(world.flags, flags);
}

function setInventory(items) {
  world.inventory = [...items];
}

// All four shots share the same frozen clock (main.js draws at t=1200),
// so the beam, glints and water shimmer are identical on every capture.
export function applyShot(n) {
  world.showTitle = false;
  if (n === 1) {
    // COVER — the shed at dusk: the key taken, the oil flask just taken,
    // the wick still coiled on the shelf, the door still shut. Nia big
    // under the title lockup, Miso watching. Three glints (shelf, door,
    // Miso), two objects in the strip, and the take-flask line — the
    // exact moment after the flask was picked up.
    world.scene = 'shed';
    setFlags({ hasKey: true, hasFlask: true });
    setInventory(['key', 'flask']);
    world.showTitle = true;
    world.say(LINES.takeFlask);
  } else if (n === 2) {
    // THE BANK — flask and wick in hand, the crank NOT yet taken, the
    // gate shut, the post unlit, the ferry riding on the water. Miso's
    // hint about lighting the lantern — the line this state actually
    // says in play.
    world.scene = 'bank';
    setFlags({ hasKey: true, doorOpen: true, hasFlask: true, hasWick: true });
    setInventory(['key', 'flask', 'wick']);
    world.say(misoLine(world.flags));
  } else if (n === 3) {
    // CLIMAX ONE — the silt lantern lit: the beam lies across the creek
    // and onto the water, the gate stands open, the ferry turns toward
    // the light. Everything collected, nothing left glowing but the way on.
    world.scene = 'bank';
    setFlags({
      hasKey: true,
      doorOpen: true,
      hasFlask: true,
      hasWick: true,
      lanternLit: true,
      hasCrank: true,
      gateOpen: true,
    });
    setInventory(['key', 'flask', 'wick', 'crank']);
    world.say(LINES.lightLantern);
  } else if (n === 4) {
    // THE WIN — the channel end: the bell rung, the ferry sliding into
    // the lit channel, the win banner on its backing card. No glints
    // anywhere: the game is over, nothing is left to click but the
    // whole screen.
    world.scene = 'channel';
    setFlags({
      hasKey: true,
      doorOpen: true,
      hasFlask: true,
      hasWick: true,
      lanternLit: true,
      hasCrank: true,
      gateOpen: true,
      bellRung: true,
      won: true,
    });
    setInventory(['key', 'flask', 'wick', 'crank']);
    world.winProgress = 0.65;
    world.say(LINES.win);
  }
}
