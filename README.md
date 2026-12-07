[![make.fun](https://make.fun/badge/best-point-and-click-game-20261206-2000.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)
[![rank](https://make.fun/badge/best-point-and-click-game-20261206-2000/jnesarimas-create/silt-lantern/rank.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)
[![reward](https://make.fun/badge/best-point-and-click-game-20261206-2000/jnesarimas-create/silt-lantern/reward.svg)](https://make.fun/c/best-point-and-click-game-20261206-2000)

# SILT LANTERN

A vanilla-canvas point-and-click game. Nia, in a mustard oilskin, must
relight the silt lantern before the ferry can find the channel through the
dark creek.

The chain runs: a brass key under a crate opens the shed door; an oil flask
and a wick from the shelf bring the lantern back to life; a crank handle at
the rain barrel opens the tide gate; and the ferry bell brings the ferry
home. Three scenes, eleven hotspots, Miso the cat — whose lines change as
the story moves — and two climaxes: the beam lit, then the gate open with
the ferry home.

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
- `screenshots/` — the four dossier shots (shed, bank, beam lit, win)
- `LICENSE` — MIT
