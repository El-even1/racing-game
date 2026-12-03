// The screenshot scenes behind ?shot=title|race|drift|finish&seed=n. Each
// one plays the real rules forward from a fresh race at a fixed step, with
// the player's car driven by the same kind of driver the rivals use, so
// every frame is a moment the game itself produced and the same seed
// always stages the same scene. The maker's script (shots.json) lists the
// scenes to take. The four shots are staged to prove four different
// systems: the bridge cover (pack racing, slipstream, nitro on the noon
// circuit), the twilight drift (headlight cones, tiered sparks, tyre
// smoke at the tyre-walled hairpin), the garage title screen, and the
// podium finish.

import { PHASE, advance, startRace } from './race.js';
import { driveAI } from './ai.js';

const PILOT = { name: 'PILOT', skill: 0.995, nerve: 0.96, line: 0 };

function autopilot(car, race) {
  driveAI(car, PILOT, race.track, race.cars, car.progress);
}

function run(race, seconds) {
  advance(race, seconds, autopilot, null);
}

function beginRacing(race) {
  startRace(race);
  race.phase = PHASE.RACING; // the stills skip the countdown lights
  race.phaseTime = 0;
}

/** How many rivals are within `radius` of the player's car. */
function packSize(race, radius) {
  const p = race.player;
  return race.cars.filter((car) => car !== p && Math.hypot(car.x - p.x, car.y - p.y) < radius).length;
}

/** The cover: a pack fight on a river bridge, nitro or slipstream live. */
function stageRace(race) {
  beginRacing(race);
  const onBridge = () => race.track.samples[race.player.sample].bridge;
  let t = 0;
  // First pass: the full moment — bridge, pack, and boost or draft active.
  while (t < 50) {
    run(race, 0.25);
    t += 0.25;
    const p = race.player;
    if (onBridge() && packSize(race, 330) >= 2 && (p.boosting || p.drafting)) return;
  }
  // Second pass: bridge and pack alone still make the cover.
  while (t < 85) {
    run(race, 0.25);
    t += 0.25;
    if (onBridge() && packSize(race, 330) >= 2) return;
  }
}

/**
 * The drift: a tier-2+ slide at the twilight hairpin, smoke and sparks up.
 * The pilot for this scene drives as a Drift King, so it starts its slides
 * early and holds them; if a run ends before the moment arrives, the race
 * lines up and tries again, and later attempts accept the slide anywhere.
 */
const DRIFT_PILOT = { name: 'PILOT', skill: 0.995, nerve: 0.97, line: 0, archetype: 'DRIFT KING' };

function stageDrift(race) {
  const control = (car, r) => driveAI(car, DRIFT_PILOT, r.track, r.cars, car.progress);
  // The hairpin is the lap's sharpest sample — the tyre wall stands there.
  let peak = 0;
  race.track.samples.forEach((s, i) => { if (s.bend > race.track.samples[peak].bend) peak = i; });
  const peakSample = race.track.samples[peak];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    beginRacing(race);
    let t = 0;
    while (t < 80 && race.phase !== PHASE.FINISHED) {
      advance(race, 0.25, control, null);
      t += 0.25;
      const p = race.player;
      const nearPeak = Math.hypot(p.x - peakSample.x, p.y - peakSample.y) < 320;
      if (p.drifting && p.driftTier >= 2 && (nearPeak || attempt >= 2)) return;
    }
  }
  // Last resort: one more run, and any honest slide will do.
  beginRacing(race);
  let t = 0;
  while (t < 80 && race.phase !== PHASE.FINISHED) {
    advance(race, 0.25, control, null);
    t += 0.25;
    if (race.player.drifting) return;
  }
}

/** The finish: a full Grand Prix round, run out to the flag. */
function stageFinish(race) {
  beginRacing(race);
  let t = 0;
  while (race.phase !== PHASE.FINISHED && t < 300) {
    run(race, 0.5);
    t += 0.5;
  }
}

/** Stage the named scene on a fresh race and leave it ready to draw. */
export function stageShot(name, race) {
  switch (name) {
    case 'race':
      stageRace(race);
      break;
    case 'drift':
      stageDrift(race);
      break;
    case 'finish':
      stageFinish(race);
      break;
    case 'title':
    default:
      race.attract = true;
      run(race, 9);
      break;
  }
  return race;
}
