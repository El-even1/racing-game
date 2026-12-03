# DUSTLINE GP — Canyon Circuit Racer

[![Competition](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/El-even1/racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/El-even1/racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

An original top-down circuit racer set in a red-rock canyon: three laps
against seven rival drivers over a winding course with a grandstand start
straight, two river bridges, a mesa-top sweep and the Redwall hairpin.
Drift the corners to fill the nitro bottle, spend it on the straights, and
mind the sand — off the asphalt the desert is slow.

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
| ↑ ↓ ← → or W A S D | Drive |
| Space | Handbrake — swing the tail out, charge nitro |
| Shift | Nitro boost |
| Enter / click | Start, restart |
| P | Pause |

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only): copies
  `game/` and `screenshots/` to the output directory and writes
  `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the make.fun dossier library, as the kit ships it.
- `game/index.html` — the page; `game/src/` holds the game, one job per file:
  `track.js` the circuit, `car.js` the handling model, `ai.js` the rival
  drivers, `race.js` the race rules, `render.js` the canyon, `hud.js` the
  instruments and screens, `audio.js` the synthesised sound, `shots.js` the
  screenshot scenes.
- `screenshots/` — four renders of the game itself, staged by `shots.js`
  (see `shots.json`): race, drift, title, finish.
- `serve.ts` — a small static server for local play.

## License

MIT — see `LICENSE`.
