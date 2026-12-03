# DUSTLINE GP — Sun-to-Dusk Championship Racer

[![Competition](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/El-even1/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/El-even1/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An original top-down circuit racer that runs a four-round championship
across one desert day. **Dustline Canyon** at noon: red rock, two river
bridges, a grandstand start straight, the spiked Redwall hairpin at the
east end and a chicane pair on the climb. **Copper
Mesa Switchbacks** at sunset: tighter, warmer, longer shadows. **Saltflat
Nightfall** at twilight: an elongated paperclip — a kinked main straight,
a tight end hairpin and an S-chicane — under indigo dusk where every car
throws real headlight cones and the grandstand floodlights come on.
**Monsoon Coast** closes the day: a night finale in driving rain — a
causeway straight over a tidal channel, an east-end hairpin, shore
S-curves, spray off every tyre, standing water on the road, and grip
reduced for the whole field at once.
F1-style points (10-8-6-5-4-3-2-1) carry across the four rounds.

The mechanics with names: **drift-to-charge nitro in three tiers** — hold
a slide and the sparks climb amber → blue → overdrive, the bottle fills
faster, and gathering the slide up cleanly pays out a snap of pace — and
the **Dustline slipstream**: sit in a rival's wake to gain +8% top speed
and a trickle of charge, then spend it on the pass. Your best lap on each
circuit is kept as a **ghost** that replays against you from the next lap
on, so the driver you are always chasing is yourself. Four garage chassis
(GT coupe, desert buggy, rally wedge, aero prototype) trade speed,
acceleration and grip; seven rival drivers carry archetypes — Apex
Hunter, Late Braker, Drift King, Slipstreamer — across three difficulty
levels. The broadcast HUD shows sector splits, live interval gaps, an arc
tachometer with a six-gear readout, and the results screen is a podium
with lap splits, projected gaps, championship points and race awards
(Fastest Lap, Drift King, Top Speed). All sound is procedural WebAudio;
all randomness is seeded, so a seed always stages the same race.

Entered in make.fun's [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000) bounty.

## Play it

The game is plain static files under `game/` — no build step, no network.
Serve the folder with any static server, or use the bundled one:

```
node serve.ts
```

then open http://localhost:8080 in a desktop browser.

| Keys | Action |
| --- | --- |
| ↑ ↓ ← → or W A S D | Drive; choose on the title screen |
| Space | Handbrake — swing the tail out, charge nitro |
| Shift | Nitro boost |
| Enter / click | Start, next round, restart |
| P | Pause |

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only): copies
  `game/` and `screenshots/` to the output directory and writes
  `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the make.fun dossier library, as the kit ships it.
- `game/index.html` — the page; `game/src/` holds the game, one job per file:
  `config.js` the constants, circuits and roster, `track.js` the circuit
  builder, `car.js` the handling model and the four silhouettes, `ai.js`
  the archetype drivers, `race.js` the race rules, slipstream, sectors and
  effects, `render.js` the canyon, lighting and particles, `hud.js` the
  broadcast instruments, garage and podium, `audio.js` the synthesised
  sound, `shots.js` the screenshot scenes.
- `screenshots/` — four renders of the game itself, staged by `shots.js`
  (see `shots.json`): the rain cover, the twilight drift, the garage
  title, the podium finish.
- `serve.ts` — a small static server for local play.

## License

MIT — see `LICENSE`.
