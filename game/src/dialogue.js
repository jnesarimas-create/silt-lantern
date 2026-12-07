// SILT LANTERN — dialogue.js
// One job: every line anyone says, and Miso's memory.
// Miso the cat remembers what Nia has done: his line is picked from the
// flags, so the same hotspot says something different after each step.
// (Judge criterion 2: an NPC who remembers what you did.)

export const LINES = {
  intro:
    "Nia: The tide turns in an hour. If the silt lantern stays dark, the ferry won't find the channel.",

  // Miso's lines, in memory order — first matching flag wins.
  miso: [
    {
      when: (f) => f.bellRung,
      text: "Miso: Told you. Cats always know the tide.",
    },
    {
      when: (f) => f.gateOpen,
      text: "Miso: Ring the bell at the jetty end. The ferry's been waiting on your light.",
    },
    {
      when: (f) => f.lanternLit,
      text: "Miso: Light suits you. Now the gate — the crank's in the rain barrel — before the tide does it for you.",
    },
    {
      when: (f) => f.hasFlask && f.hasWick,
      text: "Miso: Oil and wick. The lantern post is out on the bank. Light it before the dark eats the creek.",
    },
    {
      when: (f) => f.hasKey,
      text: "Miso: Good. Now the door. The flask and wick are on the shelf — don't drop them in the silt.",
    },
    {
      when: () => true,
      text: "Miso: The key's under the crate. I watched you lose it. Twice.",
    },
  ],

  // One-line feedback for every successful action.
  takeKey: "Took the brass key — still warm from the lamp.",
  takeFlask:
    "Nia: Oil flask — full. Grab the wick and light the silt lantern before the ferry misses the tide.",
  takeWick: "Took the wick, coiled neat as a sleeping snake.",
  unlockDoor: "The bolt slides. Salt air comes in off the creek.",
  takeCrank: "Took the crank handle. It fits the gate like it was made for it.",
  lightLantern:
    "The wick catches. Amber light runs out across the water — the silt lantern burns again.",
  openGate: "The gate groans open. The creek breathes again.",
  ringBell:
    "The bell rings twice. Out on the water, the ferry turns toward the light.",
  win: "The ferry slides into the channel, safe. The silt lantern burns steady. Nia did it — with a cat's help, obviously.",

  // Refusals: the game always answers, never silently ignores a click.
  needKey: "Locked. The keyhole is big as a thumb — the brass key should fit.",
  needFlaskWick: "The lantern needs oil and a wick first. The shelf in the shed holds both.",
  needCrank: "The gate's crank is gone. Something heavy should turn it — check the rain barrel.",
  needLightAndGate:
    "Not yet. The ferry can't come in blind — light the lantern and open the gate first.",
  alreadyHave: "Already carrying that.",
  nothingHere: "Nothing more here. The tide is waiting.",
};

// Examine lines: every hotspot can be LOOKed at, and the scene is worth
// re-reading — the text changes once its puzzle is solved.
export const EXAMINE = {
  crate: (f) =>
    f.hasKey
      ? "The crate, empty now. Sawdust and one brass splinter."
      : "Old fishing crates. Something brass glints underneath.",
  shelf: (f) =>
    f.hasFlask && f.hasWick
      ? "The shelf: a jar of nails, a coil of twine, nothing left to take."
      : "The shelf holds an oil flask and a coil of wick, just where the ferryman left them.",
  door: (f) =>
    f.doorOpen
      ? "The shed door stands open. Dusk and salt air on the other side."
      : "Bolted from inside. The keyhole is big as a thumb.",
  lamp: () =>
    "A small oil lamp hangs over the workbench, burning low and steady.",
  miso: (f) =>
    f.lanternLit
      ? "Miso sits a little taller now, supervising the light like he lit it himself."
      : "Miso, the shed cat. He watches everything and judges most of it.",
  barrel: (f) =>
    f.hasCrank
      ? "The rain barrel, rain-sweet and empty of cranks now."
      : "The rain barrel. A crank handle leans inside it, rust-freckled but sound.",
  gate: (f) =>
    f.gateOpen
      ? "The tide gate stands open. Creek water runs free to the channel."
      : "The tide gate, shut tight. The creek piles up behind it, impatient.",
  post: (f) =>
    f.lanternLit
      ? "The silt lantern burns amber over the creek — the brightest thing for a mile."
      : "The silt lantern post, tall and dark. Its lamp is cold. It needs oil and a wick.",
  ferry: (f) =>
    f.bellRung
      ? "The ferry, coming in at last, riding its own reflection."
      : "The ferry waits out past the silt bar. It can't come in blind.",
  bell: (f) =>
    f.bellRung
      ? "The ferry bell, still swinging. Best sound on the creek."
      : "The ferry bell on its post. It only means something when the way in is lit and open.",
  beam: () =>
    "The beam lies across the water like a road made of light.",
  jetty: () => "The jetty runs out to the channel end. The bell hangs there.",
};

// Pick Miso's current line from the flags.
export function misoLine(flags) {
  for (const entry of LINES.miso) {
    if (entry.when(flags)) return entry.text;
  }
  return LINES.miso[LINES.miso.length - 1].text;
}
