[![make.fun](https://make.fun/badge/best-point-and-click-game-20261206-2000.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)
[![rank](https://make.fun/badge/best-point-and-click-game-20261206-2000/jnesarimas-create/clockwork-attic/rank.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)
[![reward](https://make.fun/badge/best-point-and-click-game-20261206-2000/jnesarimas-create/clockwork-attic/reward.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)

# CLOCKWORK ATTIC

A vanilla-canvas point-and-click game. Nia, the clockmaker's apprentice in
a vermilion coat, must light the tower beacon before the festival airship
can find the town.

The chain runs: a brass key under a tool crate opens the attic door; an
oil flask and a wick from the workbench shelf bring the beacon back to
life; a crank handle at the rain barrel opens the sluice gate; and the
tower bell brings the airship home. Three scenes, eleven hotspots, Miso
the cat — whose lines change as the story moves — and two climaxes: the
beam lit, then the gate open with the airship home. The art is layered
painterly procedural canvas: stepped strata, warm-vs-cool light pools,
and cached per-scene backgrounds, all deterministic.

How to play: click a hotspot to walk there and act on it. Picked-up items
land in the inventory strip at the top of the screen (two objects at a
time), and Miso's dialogue hints at the next step whenever you are stuck.
Locked doors and gates refuse you plainly until you hold the right item,
so the chain can never soft-lock.

## Run

Node 22, standard library only — no dependencies, no network.

```sh
node main.ts
```

`main.ts` builds the dossier and the four screenshots deterministically
into `out/` (`out/dossier.json` and `out/screenshots/shot-1.png` …
`shot-4.png`). Running it twice writes identical bytes.

To play, serve the `game/` folder and open `index.html` in a browser.

## Files

- `main.ts` — entrypoint: builds the dossier and screenshots
- `game/` — the playable game (`index.html` + `src` modules)
- `screenshots/` — the four dossier shots (attic, balcony, clockwork macro, win)
- `LICENSE` — MIT
