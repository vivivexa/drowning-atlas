# The Drowning Atlas

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/vivivexa/drowning-atlas/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/vivivexa/drowning-atlas/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Built for the [make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).

**The Drowning Atlas — every beacon you light holds back the flood and inks
the map, but the water rises through the low corridors: chart the sunken
temple and escape before the tide seals the gate.**

A desktop maze escape game in plain static files: no build step, no network
requests, all art and sound generated at runtime.

## How to play

You are the cartographer of a temple that is drowning at dusk. Three seeded
chambers (Hall of Reeds, Sunken Gallery, Gate of the Deep) stand between you
and the white-gold EXIT gate.

- **Walk** with WASD / arrow keys, or **click** a corridor to pathfind there.
- **Light amber beacons** by stepping onto them or clicking from beside them:
  each beacon pushes the tide back, holds it for a while, widens your sight,
  and permanently inks the parchment atlas around it.
- **The flood rises** through the low corridors. Flooded stone slows you;
  deep water seals a corridor shut, so the best route keeps changing and a
  wrong turn costs real time.
- **Collect sunken relics** (+250) and, in the third chamber, the **gate key**
  hidden in a dead end — the EXIT stays locked without it.
- The run is **timed and counted**: HUD clock, step counter, live score, and a
  final ledger (beacons, relics, key, chambers, time bonus, route craft
  measured against the BFS-optimal path) with a cartographer rank.
- `P` pause · `R` restart chamber · `M` mute · mouse wheel zooms the atlas.

## Structure

- `game/index.html` — page shell and canvas.
- `game/src/maze-gen.js` — seeded recursive-backtracker maze + braid loops,
  elevation field, BFS solvability proof, feature placement.
- `game/src/flood.js` — the rising tide: depth, deep-water sealing, wading.
- `game/src/beacons.js` — beacons pushing the tide back and inking the map.
- `game/src/minimap.js` — the parchment atlas that fills as you chart.
- `game/src/render-temple.js` — wet sandstone, teal floodwater, amber light,
  the gold gate, HUD and tide meter.
- `game/src/input.js` — keyboard, click-to-pathfind, atlas zoom.
- `game/src/scoring.js` — live score and the final counted ledger.
- `game/src/audio.js` — WebAudio water, chimes, footsteps, gate bell.
- `game/src/main.js` — game state, chamber progression, frame loop.
- `main.ts` — copies `game/` and `screenshots/` to the output and writes
  `dossier.json` with the vendored make.fun library.
- `serve.ts` — local static server: `node serve.ts`, then open the printed URL.

Screenshots are deterministic scenes of the game itself (`?shot=1` … `?shot=4`
with a fixed seed, listed in `shots.json`).

MIT licensed; see `LICENSE`.
