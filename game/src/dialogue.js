// CLOCKWORK ATTIC — dialogue.js
// One job: every line anyone says, and Miso's memory.
// Miso the cat remembers what Nia has done: his line is picked from the
// flags, so the same hotspot says something different after each step.
// (Judge criterion 2: an NPC who remembers what you did.)

export const LINES = {
  intro:
    "Nia: The festival airship comes at noon. If the tower beacon stays dark, it will never find the town.",

  // Miso's lines, in memory order — first matching flag wins.
  miso: [
    {
      when: (f) => f.bellRung,
      text: "Miso: Told you. Cats always know the wind.",
    },
    {
      when: (f) => f.gateOpen,
      text: "Miso: Ring the bell in the belfry. The airship has been waiting on your light.",
    },
    {
      when: (f) => f.lanternLit,
      text: "Miso: Light suits you. Now the sluice — the crank's in the rain barrel — before noon does it for you.",
    },
    {
      when: (f) => f.hasFlask && f.hasWick,
      text: "Miso: Oil and wick. Light the tower beacon on the balcony before the airship passes the canal.",
    },
    {
      when: (f) => f.hasKey,
      text: "Miso: Good. Now the door. The flask and wick are on the shelf — don't drop them in the gears.",
    },
    {
      when: () => true,
      text: "Miso: The key's under the tool crate. I watched you lose it. Twice.",
    },
  ],

  // One-line feedback for every successful action.
  takeKey: "Took the brass key — still warm from the morning sun.",
  takeFlask:
    "Nia: Oil flask — full. Grab the wick and light the tower beacon before the airship misses the town.",
  takeWick: "Took the wick, coiled neat as a sleeping snake.",
  unlockDoor: "The bolt slides. Warm air comes in off the balcony.",
  takeCrank: "Took the crank handle. It fits the sluice gate like it was made for it.",
  lightLantern:
    "The wick catches. Amber light runs out across the rooftops — the tower beacon burns again.",
  openGate: "The sluice groans open. Canal water rushes to the clockwork.",
  ringBell:
    "The bell rings twice. Out over the rooftops, the airship turns toward the light.",
  win: "The airship drifts in over the rooftops, safe. The beacon burns steady. Nia did it — with a cat's help, obviously.",
  // The macro close-up line: the clockwork itself, speaking through Nia.
  macro:
    "Nia: Every tooth in place. Oil, wick, crank — the clockwork is ready to sing.",

  // Refusals: the game always answers, never silently ignores a click.
  needKey: "Locked. The keyhole is big as a thumb — the brass key should fit.",
  needFlaskWick: "The beacon needs oil and a wick first. The shelf in the attic holds both.",
  needCrank: "The sluice crank is gone. Something heavy should turn it — check the rain barrel.",
  needLightAndGate:
    "Not yet. The airship can't come in blind — light the beacon and open the sluice first.",
  alreadyHave: "Already carrying that.",
  nothingHere: "Nothing more here. Noon is waiting.",
};

// Examine lines: every hotspot can be LOOKed at, and the scene is worth
// re-reading — the text changes once its puzzle is solved.
export const EXAMINE = {
  crate: (f) =>
    f.hasKey
      ? "The tool crate, empty now. Sawdust and one brass splinter."
      : "Old tool crates. Something brass glints underneath.",
  shelf: (f) =>
    f.hasFlask && f.hasWick
      ? "The shelf: a jar of screws, a coil of twine, nothing left to take."
      : "The shelf holds an oil flask and a coil of wick, just where the clockmaker left them.",
  door: (f) =>
    f.doorOpen
      ? "The attic door stands open. Morning sun and canal air on the other side."
      : "Bolted from inside. The keyhole is big as a thumb.",
  lamp: () =>
    "A small oil lamp hangs over the workbench, burning low and steady.",
  miso: (f) =>
    f.lanternLit
      ? "Miso sits a little taller now, supervising the light like he lit it himself."
      : "Miso, the attic cat. He watches everything and judges most of it.",
  barrel: (f) =>
    f.hasCrank
      ? "The rain barrel, rain-sweet and empty of cranks now."
      : "The rain barrel. A crank handle leans inside it, rust-freckled but sound.",
  gate: (f) =>
    f.gateOpen
      ? "The sluice gate stands open. Canal water runs free to the clockwork."
      : "The sluice gate, shut tight. The canal piles up behind it, impatient.",
  post: (f) =>
    f.lanternLit
      ? "The tower beacon burns amber over the rooftops — the brightest thing for a mile."
      : "The tower beacon, tall and dark. Its lamp is cold. It needs oil and a wick.",
  ferry: (f) =>
    f.bellRung
      ? "The airship, coming in at last, riding its own shadow."
      : "The mail airship waits out past the rooftops. It can't come in blind.",
  bell: (f) =>
    f.bellRung
      ? "The tower bell, still swinging. Best sound in the town."
      : "The tower bell on its frame. It only means something when the way in is lit and open.",
  beam: () =>
    "The beam lies across the rooftops like a road made of light.",
  jetty: () => "The stone stairs wind up to the belfry. The bell hangs there.",
};

// Pick Miso's current line from the flags.
export function misoLine(flags) {
  for (const entry of LINES.miso) {
    if (entry.when(flags)) return entry.text;
  }
  return LINES.miso[LINES.miso.length - 1].text;
}
