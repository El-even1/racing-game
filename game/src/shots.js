// The screenshot scenes behind ?shot=title|race|drift|finish&seed=n. Each one
// plays the real rules forward from a fresh race at a fixed step, with the
// player's car driven by the same kind of driver the rivals use, so every
// frame is a moment the game itself produced and the same seed always stages
// the same scene. The maker's script (shots.json) lists the scenes to take.

import { STEP } from './config.js';
import { PHASE, advance, startRace } from './race.js';
import { driveAI } from './ai.js';

const PILOT = { name: 'PILOT', skill: 0.995, nerve: 0.96, line: 0 };

function autopilot(car, race) {
  driveAI(car, PILOT, race.track, race.cars, car.progress);
}

function run(race, seconds) {
  advance(race, seconds, autopilot, null);
}

/** Stage the named scene on a fresh race and leave it ready to draw. */
export function stageShot(name, race) {
  if (name === 'race' || name === 'drift' || name === 'finish') {
    startRace(race);
    race.phase = PHASE.RACING; // the stills skip the countdown lights
    race.phaseTime = 0;
  }
  switch (name) {
    case 'race':
      run(race, 13.5);
      break;
    case 'drift': {
      // Drive until the player's car is sliding through the Redwall hairpin
      // (the north-east bend), then hold that frame.
      let t = 0;
      while (t < 90) {
        run(race, 0.25);
        t += 0.25;
        const p = race.player;
        if (p.drifting && p.x > 2150 && p.y < 950) break;
      }
      break;
    }
    case 'finish': {
      let t = 0;
      while (race.phase !== PHASE.FINISHED && t < 300) {
        run(race, 0.5);
        t += 0.5;
      }
      break;
    }
    case 'title':
    default:
      race.attract = true;
      run(race, 9);
      break;
  }
  return race;
}

export { STEP };
