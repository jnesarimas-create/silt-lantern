// CLOCKWORK ATTIC — shots.js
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
// The four compositions are genuinely different: warm attic interior,
// bright balcony with canal town, macro clockwork close-up, full-bleed
// belfry climax.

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
  world.macroView = false;
  if (n === 1) {
    // COVER — the attic in morning sun: the key taken, the oil flask
    // just taken, the wick still coiled on the shelf, the door still
    // shut. Nia big under the title lockup, Miso watching. Three glints
    // (shelf, door, Miso), two objects in the strip, and the take-flask
    // line — the exact moment after the flask was picked up.
    world.scene = 'shed';
    setFlags({ hasKey: true, hasFlask: true });
    setInventory(['key', 'flask']);
    world.showTitle = true;
    world.say(LINES.takeFlask);
  } else if (n === 2) {
    // THE BALCONY — flask and wick in hand, the crank NOT yet taken, the
    // sluice shut, the beacon unlit, the airship waiting over the
    // rooftops. Miso's hint about lighting the beacon — the line this
    // state actually says in play. Cool blue sky against terracotta
    // roofs: a different colour temperature from the warm attic.
    world.scene = 'bank';
    setFlags({ hasKey: true, doorOpen: true, hasFlask: true, hasWick: true });
    setInventory(['key', 'flask', 'wick']);
    world.say(misoLine(world.flags));
  } else if (n === 3) {
    // MACRO MECHANISM CLOSE-UP — the clockwork fills the frame: brass
    // gears, the lit beacon lamp at the main hub, oil flask, wick and
    // crank laid out on the bench ledge. Everything collected, the
    // beacon lit, the sluice open — the hands-on mechanism puzzle at
    // the moment it all comes together.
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
    world.macroView = true;
    world.say(LINES.macro);
  } else if (n === 4) {
    // THE WIN — the belfry: the bell rung, the airship sliding into the
    // lit sky, the compact win plaque over it. No glints anywhere: the
    // game is over, nothing is left to click but the whole screen.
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
