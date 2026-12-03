// The race itself: the grid, the countdown, three laps of the canyon with
// checkpoint gates so a lap only counts when the whole circuit was driven,
// the live standings, lap timing, and the results. Rendering and sound live
// elsewhere; this module owns the state and steps it at a fixed rate.

import { RACE, ROSTER, STEP } from './config.js';
import { buildTrack, distanceAt, nearestSample } from './track.js';
import { forwardSpeed, makeCar, placeOnGrid, separateCars, stepCar } from './car.js';
import { driveAI, makeDriver } from './ai.js';

export const PHASE = { TITLE: 'title', COUNTDOWN: 'countdown', RACING: 'racing', FINISHED: 'finished' };

export function createRace(seed) {
  const track = buildTrack(seed);
  const cars = ROSTER.map((entry, index) => makeCar(entry, index));
  const race = {
    track,
    cars,
    player: cars[0],
    drivers: cars.slice(1).map((car) => makeDriver(car, null)),
    phase: PHASE.TITLE,
    phaseTime: 0,
    raceTime: 0,
    countdownLeft: 0,
    lastCount: -1,
    message: '',
    messageTime: 0,
    finalLapShown: false,
    skids: [],
    dust: [],
    attract: false, // the title screen's demo drive
    result: null,
  };
  cars.slice(1).forEach((car, i) => { race.drivers[i].race = race; });
  gridPositions(race);
  return race;
}

/** Line the field up behind the start line, the player at the back. */
export function gridPositions(race) {
  const count = race.track.samples.length;
  for (const car of race.cars) {
    // Grid slots run front to back in roster order, except the player's car
    // (index 0), which takes the last slot: there is a field to fight through.
    const slot = car.index === 0 ? race.cars.length - 1 : car.index - 1;
    const row = Math.floor(slot / 2);
    const column = slot % 2 === 0 ? -27 : 27;
    const behind = 52 + row * 50;
    const sampleIndex = ((0 - Math.round(behind / 6)) % count + count) % count;
    placeOnGrid(car, race.track, sampleIndex, column);
    car.lap = 0;
    car.gate = 0;
    car.progress = -behind;
    car.prevDist = race.track.length - behind;
    car.finished = false;
    car.finishTime = 0;
    car.lapStart = 0;
    car.lastLap = 0;
    car.bestLap = 0;
    car.boost = 0;
  }
}

export function startRace(race) {
  gridPositions(race);
  race.phase = PHASE.COUNTDOWN;
  race.phaseTime = 0;
  race.raceTime = 0;
  race.countdownLeft = RACE.countdownSeconds;
  race.lastCount = -1;
  race.message = '';
  race.finalLapShown = false;
  race.skids.length = 0;
  race.dust.length = 0;
  race.result = null;
}

/** Where a car stands: 1-based place, by laps then distance along the lap. */
export function standings(race) {
  return [...race.cars].sort((a, b) => b.progress - a.progress);
}

export function playerPlace(race) {
  return standings(race).indexOf(race.player) + 1;
}

/** One fixed step of the whole race. `playerControl` fills the player's input. */
export function stepRace(race, dt, playerControl, audio) {
  race.phaseTime += dt;
  if (race.messageTime > 0) race.messageTime -= dt;

  if (race.phase === PHASE.COUNTDOWN) {
    const before = Math.ceil(race.countdownLeft);
    race.countdownLeft -= dt;
    const after = Math.ceil(race.countdownLeft);
    if (after !== before && after >= 0 && audio) audio.countBeep(after === 0);
    if (race.countdownLeft <= 0) {
      race.phase = PHASE.RACING;
      race.phaseTime = 0;
      race.cars.forEach((car) => { car.lapStart = 0; });
    }
    return;
  }
  if (race.phase !== PHASE.RACING && !(race.phase === PHASE.TITLE && race.attract)) return;
  if (race.phase === PHASE.FINISHED) return;

  race.raceTime += dt;

  // Inputs: the player's from the caller, the rivals' from their drivers.
  if (playerControl) playerControl(race.player, race);
  const playerProgress = race.player.progress;
  race.cars.slice(1).forEach((car, i) => driveAI(car, race.drivers[i], race.track, race.cars, playerProgress));

  // Physics, then contact, then lap bookkeeping.
  for (const car of race.cars) stepCar(car, race.track, dt);
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) separateCars(race.cars[i], race.cars[j]);
  }
  for (const car of race.cars) updateProgress(race, car, audio);

  updateEffects(race, dt);
}

/**
 * Lap and checkpoint bookkeeping for one car. A lap counts only when the car
 * has passed the quarter, half and three-quarter gates in order and crosses
 * the start line again — cutting across the infield earns nothing.
 */
function updateProgress(race, car, audio) {
  const track = race.track;
  const count = track.samples.length;
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  const dist = distanceAt(track, near.index);

  // Unwrap the along-track distance so the standings never jump at the line.
  let delta = dist - car.prevDist;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  car.progress += delta;

  // Checkpoint gates at the quarter, half and three-quarter marks.
  if (car.gate < 3) {
    const quarter = Math.floor(count / 4);
    const gateSample = ((car.gate + 1) * quarter) % count;
    const sinceGate = ((near.index - gateSample) % count + count) % count;
    if (sinceGate < count * 0.2) car.gate += 1;
  }

  const crossedLine = delta > 0 && dist < track.length * 0.12 && car.prevDist > track.length * 0.6;
  car.prevDist = dist;
  if (!crossedLine) return;

  if (car.lap === 0 && car.gate < 3) {
    // The first crossing, seconds after the start, only starts the clock.
    car.lapStart = race.raceTime;
    return;
  }
  if (car.gate < 3) return; // crossed without the gates: the lap does not count
  car.gate = 0;
  car.lap += 1;
  const lapTime = race.raceTime - car.lapStart;
  car.lapStart = race.raceTime;
  if (lapTime > 5) {
    car.lastLap = lapTime;
    if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
  }
  if (car === race.player && audio) audio.lapChime();
  if (car.lap >= RACE.laps && !car.finished) {
    car.finished = true;
    car.finishTime = race.raceTime;
    if (car === race.player) finishRace(race, audio);
  } else if (car === race.player && race.phase === PHASE.RACING) {
    if (car.lap === RACE.laps - 1) {
      race.message = 'FINAL LAP';
      race.messageTime = 2.4;
      race.finalLapShown = true;
    } else if (car.lap >= 1) {
      race.message = `LAP ${car.lap + 1}`;
      race.messageTime = 1.6;
    }
  }
}

function finishRace(race, audio) {
  if (race.attract) {
    // The title screen's demo race just lines up and goes again.
    gridPositions(race);
    race.raceTime = 0;
    return;
  }
  race.phase = PHASE.FINISHED;
  race.phaseTime = 0;
  const order = standings(race);
  race.result = {
    place: order.indexOf(race.player) + 1,
    totalTime: race.player.finishTime,
    bestLap: race.player.bestLap,
    rows: order.map((car) => ({
      name: car.name,
      paint: car.paint,
      isPlayer: car === race.player,
      finished: car.finished,
      time: car.finished ? car.finishTime : 0,
      lap: Math.min(car.lap + 1, RACE.laps),
    })),
  };
  if (audio) audio.finishFanfare();
}

// ---- trackside effects: skid marks and dust --------------------------------

function updateEffects(race, dt) {
  for (const car of race.cars) {
    const speed = Math.abs(forwardSpeed(car));
    if ((car.drifting || (car.offTrack && speed > 60)) && speed > 40) {
      const back = 15;
      const cos = Math.cos(car.angle);
      const sin = Math.sin(car.angle);
      for (const side of [-8.6, 8.6]) {
        race.skids.push({
          x: car.x - cos * back - sin * side,
          y: car.y - sin * back + cos * side,
          life: car.offTrack ? 0.9 : 2.6,
          dust: car.offTrack,
        });
      }
      if (car.offTrack && Math.random() < 0.5) {
        race.dust.push({
          x: car.x - cos * 18 + (Math.random() - 0.5) * 16,
          y: car.y - sin * 18 + (Math.random() - 0.5) * 16,
          vx: -car.vx * 0.12 + (Math.random() - 0.5) * 22,
          vy: -car.vy * 0.12 + (Math.random() - 0.5) * 22,
          life: 0.7,
          size: 5 + Math.random() * 8,
        });
      }
    }
  }
  if (race.skids.length > 1500) race.skids.splice(0, race.skids.length - 1500);
  for (let i = race.skids.length - 1; i >= 0; i -= 1) {
    race.skids[i].life -= dt;
    if (race.skids[i].life <= 0) race.skids.splice(i, 1);
  }
  for (let i = race.dust.length - 1; i >= 0; i -= 1) {
    const p = race.dust[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += 15 * dt;
    if (p.life <= 0) race.dust.splice(i, 1);
  }
}

/** Fixed-step driver used by the page loop and by the screenshot scenes. */
export function advance(race, seconds, playerControl, audio) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepRace(race, STEP, playerControl, audio);
}

export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
