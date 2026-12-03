// The race itself: the grid, the countdown, three laps of the canyon with
// checkpoint gates so a lap only counts when the whole circuit was driven,
// the live standings, sector timing, lap timing, and the results. On top of
// the v1 rules sit the v2 systems: slipstream drafting (ride a rival's
// dustline for pace and charge), a championship meet that carries points
// across the four Sun-to-Dusk rounds, race awards, and the trackside
// effects — tyre smoke, tiered drift sparks, nitro flame, wind ribbons and
// dust, all thrown off by one seeded random source so a given seed always
// stages the same race. Rendering and sound live elsewhere; this module
// owns the state and steps it at a fixed rate.

import { CIRCUITS, GARAGE, POINTS, RACE, ROSTER, STEP } from './config.js';
import { buildTrack, distanceAt, nearestSample, SAMPLE_SPACING } from './track.js';
import { forwardSpeed, makeCar, placeOnGrid, separateCars, stepCar } from './car.js';
import { driveAI, makeDriver } from './ai.js';
import { makeRandom } from './random.js';

export const PHASE = { TITLE: 'title', COUNTDOWN: 'countdown', RACING: 'racing', FINISHED: 'finished' };

/**
 * The session's best-lap ghosts, one per circuit: the samples of the
 * player's fastest lap, kept by this module so they survive from race to
 * race for as long as the page is open. A stored ghost replays against the
 * player from the next lap on — set a faster lap and it is replaced on the
 * spot, so the ghost is always your own best self to chase.
 */
const ghostStore = new Map();

export function createRace(seed, opts = {}) {
  const circuitIndex = opts.circuit ?? 0;
  const circuit = CIRCUITS[circuitIndex];
  const track = buildTrack(seed + circuitIndex * 1009, circuit);
  const cars = ROSTER.map((entry, index) => makeCar(entry, index));
  // The garage pick replaces the player's car wholesale: silhouette, paint
  // and the handling trade-off the player chose on the title screen.
  if (opts.garage != null) {
    const pick = GARAGE[opts.garage];
    Object.assign(cars[0], {
      body: pick.body, paint: pick.paint, trim: pick.trim,
      topSpeed: pick.topSpeed, accel: pick.accel, grip: pick.grip,
    });
  }
  // A wet circuit scales every car's grip by the same factor — the player
  // and the whole field slide together, so the rain is weather, not a tax.
  if (circuit.gripMul) {
    for (const car of cars) car.grip *= circuit.gripMul;
  }
  const race = {
    track,
    circuit,
    circuitIndex,
    cars,
    player: cars[0],
    drivers: cars.slice(1).map((car) => makeDriver(car, null)),
    meet: opts.meet ?? { mode: 'single', round: 0, points: ROSTER.map(() => 0), aiScale: 1 },
    phase: PHASE.TITLE,
    phaseTime: 0,
    raceTime: 0,
    countdownLeft: 0,
    message: '',
    messageTime: 0,
    skids: [],
    dust: [],
    particles: [],
    popups: [],
    rng: makeRandom(seed * 40503 + circuitIndex * 977 + 11),
    bestSectors: [Infinity, Infinity, Infinity],
    ghostPlay: null, // the stored best-lap ghost for this circuit, if any
    ghostBuf: [], // the player's samples on the lap being driven now
    ghostNow: null, // where the ghost is this step (null = not on track)
    playerPlacePrev: ROSTER.length,
    thudCooldown: 0,
    chimeCooldown: 0,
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
    const sampleIndex = ((0 - Math.round(behind / SAMPLE_SPACING)) % count + count) % count;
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
    car.lapTimes = [];
    car.boost = 0;
    car.snap = 0;
    car.driftTime = 0;
    car.driftTier = 0;
    car.driftTotal = 0;
    car.topSpeedHit = 0;
    car.drafting = null;
    car.draftTime = 0;
    car.sector = 0;
    car.sectorStart = 0;
    car.lapSectors = [null, null, null];
    car.lastSectors = null;
    car.bestSectors = null;
    car.crossed = false; // has not yet crossed the line to open a timed lap
  }
}

export function startRace(race) {
  gridPositions(race);
  race.phase = PHASE.COUNTDOWN;
  race.phaseTime = 0;
  race.raceTime = 0;
  race.countdownLeft = RACE.countdownSeconds;
  race.message = '';
  race.skids.length = 0;
  race.dust.length = 0;
  race.particles.length = 0;
  race.popups.length = 0;
  race.bestSectors = [Infinity, Infinity, Infinity];
  // The ghost lines up with the field: the session's best lap on this
  // circuit, ready to be chased from the player's first timed lap.
  race.ghostPlay = ghostStore.get(race.circuitIndex) ?? null;
  race.ghostBuf = [];
  race.ghostNow = null;
  race.playerPlacePrev = race.cars.length;
  race.result = null;
}

/** Where a car stands: 1-based place, by laps then distance along the lap. */
export function standings(race) {
  return [...race.cars].sort((a, b) => b.progress - a.progress);
}

export function playerPlace(race) {
  return standings(race).indexOf(race.player) + 1;
}

/** Floating callouts in the world: PERFECT START!, SLIPSTREAM, DRIFT x2.5. */
export function addPopup(race, x, y, text, colour = '#ffd23e', size = 21) {
  race.popups.push({ x, y, text, colour, size, life: 1.15 });
}

/** One fixed step of the whole race. `playerControl` fills the player's input. */
export function stepRace(race, dt, playerControl, audio) {
  race.phaseTime += dt;
  if (race.messageTime > 0) race.messageTime -= dt;
  if (race.thudCooldown > 0) race.thudCooldown -= dt;
  if (race.chimeCooldown > 0) race.chimeCooldown -= dt;

  if (race.phase === PHASE.COUNTDOWN) {
    // The player's hands are read through the countdown too, so the launch
    // can be judged the moment the lights go out.
    if (playerControl) playerControl(race.player, race);
    const before = Math.ceil(race.countdownLeft);
    race.countdownLeft -= dt;
    const after = Math.ceil(race.countdownLeft);
    if (after !== before && after >= 0 && audio) audio.countBeep(after === 0);
    if (race.countdownLeft <= 0) {
      race.phase = PHASE.RACING;
      race.phaseTime = 0;
      race.cars.forEach((car) => { car.lapStart = 0; car.sectorStart = 0; });
      // Perfect launch: throttle already buried as the lights go green.
      if (!race.attract && race.player.input.throttle > 0) {
        race.player.snap = Math.max(race.player.snap, 0.55);
        addPopup(race, race.player.x, race.player.y - 40, 'PERFECT START!', '#69db7c', 24);
        if (audio) audio.perfect();
      }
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

  // Slipstream: settle who is riding whose dustline before physics runs, so
  // the pace and charge it grants apply to this very step.
  computeDrafting(race, dt);

  // Physics, then contact, then lap bookkeeping.
  for (const car of race.cars) stepCar(car, race.track, dt);
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      const a = race.cars[i];
      const b = race.cars[j];
      const depth = separateCars(a, b);
      if (depth > 0.9) {
        if (audio && race.thudCooldown <= 0 && (a === race.player || b === race.player)) {
          audio.thud(Math.min(1, depth / 5));
          race.thudCooldown = 0.12;
        }
        emitSparks(race, (a.x + b.x) / 2, (a.y + b.y) / 2, '#ffd23e', 3);
      }
    }
  }
  for (const car of race.cars) updateProgress(race, car, audio);

  // A gained place earns a chime; the tower itself is the HUD's business.
  const place = playerPlace(race);
  if (!race.attract && place < race.playerPlacePrev && race.raceTime > 3 && race.chimeCooldown <= 0 && audio) {
    audio.overtake();
    race.chimeCooldown = 1.2;
  }
  race.playerPlacePrev = place;

  // The ghost: record the player's lap as it is driven (the buffer is
  // opened and closed at the line in updateProgress), and place the stored
  // best lap alongside, indexed by the time into the player's current lap.
  race.ghostNow = null;
  if (!race.attract) {
    const p = race.player;
    if (p.crossed) race.ghostBuf.push({ x: p.x, y: p.y, angle: p.angle });
    if (race.ghostPlay && p.crossed) {
      const idx = Math.floor((race.raceTime - p.lapStart) / STEP);
      race.ghostNow = race.ghostPlay.samples[idx] ?? null;
    }
  }

  updateEffects(race, dt);
}

/**
 * The Dustline slipstream: a car running 45–165 units behind another, inside
 * a narrow cone off its rear wing, rides the leader's disturbed air — +8%
 * top speed, a steady trickle of nitro charge, and wind ribbons streaming
 * off the leader's wing (emitted in updateEffects).
 */
function computeDrafting(race, dt) {
  for (const car of race.cars) {
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    let leader = null;
    let bestAhead = Infinity;
    for (const other of race.cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * cos + dy * sin;
      const side = -dx * sin + dy * cos;
      if (ahead > 45 && ahead < 165 && Math.abs(side) < 26 && ahead < bestAhead) {
        leader = other;
        bestAhead = ahead;
      }
    }
    const wasDrafting = car.drafting;
    car.drafting = leader;
    if (leader) {
      if (!wasDrafting && car === race.player && !race.attract) {
        addPopup(race, car.x, car.y - 38, 'SLIPSTREAM', '#a5d8ff', 19);
      }
      car.draftTime += dt;
      car.boost = Math.min(1, car.boost + 0.2 * dt);
      if (car.topSpeedNow != null) car.topSpeedNow *= 1.08;
      else if (car === race.player) car.topSpeedNow = car.topSpeed * 1.08;
    } else {
      car.draftTime = 0;
      if (car === race.player) car.topSpeedNow = car.topSpeed;
    }
  }
}

/**
 * Lap and checkpoint bookkeeping for one car. A lap counts only when the car
 * has passed the quarter, half and three-quarter gates in order and crosses
 * the start line again — cutting across the infield earns nothing. Sector
 * thirds are timed on the same pass for the broadcast splits.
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

  // Sector timing: crossing into a new third of the lap closes the last one.
  const sector = Math.min(2, Math.floor((dist / track.length) * 3));
  if (sector !== car.sector && delta > 0) {
    const closed = car.sector;
    const sectorTime = race.raceTime - car.sectorStart;
    if (sectorTime > 3) {
      if (!car.bestSectors) car.bestSectors = [Infinity, Infinity, Infinity];
      car.lapSectors[closed] = sectorTime;
      if (sectorTime < race.bestSectors[closed]) race.bestSectors[closed] = sectorTime;
      if (sectorTime < car.bestSectors[closed]) car.bestSectors[closed] = sectorTime;
    }
    car.sector = sector;
    car.sectorStart = race.raceTime;
  }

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
    car.sectorStart = race.raceTime;
    car.sector = 0;
    car.crossed = true;
    if (car === race.player) race.ghostBuf = []; // the timed lap starts here
    return;
  }
  if (car.gate < 3) return; // crossed without the gates: the lap does not count
  car.gate = 0;
  car.lap += 1;
  const lapTime = race.raceTime - car.lapStart;
  car.lapStart = race.raceTime;
  car.sectorStart = race.raceTime;
  car.sector = 0;
  car.crossed = true;
  if (lapTime > 5) {
    car.lastLap = lapTime;
    car.lapTimes.push(lapTime);
    if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
    // A session-best lap becomes the ghost: its samples replace the stored
    // recording, and the new ghost takes the track immediately, replaying
    // against the lap the player has just begun.
    if (car === race.player && !race.attract) {
      const stored = ghostStore.get(race.circuitIndex);
      if (race.ghostBuf.length > 60 && (!stored || lapTime < stored.time)) {
        ghostStore.set(race.circuitIndex, { time: lapTime, samples: race.ghostBuf });
        race.ghostPlay = ghostStore.get(race.circuitIndex);
        if (car.lap < RACE.laps) addPopup(race, car.x, car.y - 44, 'GHOST SET — CHASE IT', '#a5d8ff', 19);
      }
      race.ghostBuf = [];
    }
    // The lap's third sector is whatever the lap left over.
    if (car.lapSectors[0] != null && car.lapSectors[1] != null) {
      car.lastSectors = [car.lapSectors[0], car.lapSectors[1], Math.max(0, lapTime - car.lapSectors[0] - car.lapSectors[1])];
    }
  }
  car.lapSectors = [null, null, null];
  if (car === race.player && audio) audio.lapChime();
  if (car.lap >= RACE.laps && !car.finished) {
    car.finished = true;
    car.finishTime = race.raceTime;
    if (car === race.player) finishRace(race, audio);
  } else if (car === race.player && race.phase === PHASE.RACING) {
    if (car.lap === RACE.laps - 1) {
      race.message = 'FINAL LAP';
      race.messageTime = 2.4;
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
  const winner = order[0];
  const totalDistance = RACE.laps * race.track.length;
  // Cars still running get a projected finish: their race-long average pace
  // held over the distance they have left, so the results can print honest
  // gaps instead of a bare "on lap 3".
  const projected = (car) => {
    if (car.finished) return car.finishTime;
    const pace = Math.max(40, car.progress / Math.max(1, race.raceTime));
    return race.raceTime + (totalDistance - car.progress) / pace;
  };
  const rows = order.map((car, i) => {
    const points = POINTS[i] ?? 0;
    race.meet.points[car.index] += points;
    return {
      name: car.name,
      paint: car.paint,
      body: car.body,
      isPlayer: car === race.player,
      finished: car.finished,
      time: car.finished ? car.finishTime : 0,
      gap: Math.max(0, projected(car) - projected(winner)),
      points,
      totalPoints: race.meet.points[car.index],
      lap: Math.min(car.lap + 1, RACE.laps),
    };
  });
  const byAward = (pick) => race.cars.reduce((best, car) => (pick(car) > pick(best) ? car : best), race.cars[0]);
  race.result = {
    place: order.indexOf(race.player) + 1,
    totalTime: race.player.finishTime,
    bestLap: race.player.bestLap,
    lapTimes: [...race.player.lapTimes],
    rows,
    awards: {
      fastestLap: { name: byAward((c) => -(c.bestLap || Infinity)).name, time: Math.min(...race.cars.map((c) => c.bestLap || Infinity)) },
      driftKing: { name: byAward((c) => c.driftTotal).name, seconds: Math.max(...race.cars.map((c) => c.driftTotal)) },
      topSpeed: { name: byAward((c) => c.topSpeedHit).name, kmh: Math.round(Math.max(...race.cars.map((c) => c.topSpeedHit)) * RACE.kmhPerUnit) },
    },
    champion: race.cars
      .map((car) => ({ name: car.name, paint: car.paint, isPlayer: car === race.player, points: race.meet.points[car.index] }))
      .sort((a, b) => b.points - a.points),
  };
  if (audio) audio.finishFanfare();
}

// ---- trackside effects: skid marks, smoke, sparks, ribbons, dust -------------

const SPARK_COLOURS = { 1: '#ffb03a', 2: '#4dd8ff', 3: '#ff4dd8' };

function emitSparks(race, x, y, colour, n) {
  const rng = race.rng;
  for (let i = 0; i < n; i += 1) {
    race.particles.push({
      kind: 'spark', x, y,
      vx: (rng() - 0.5) * 190, vy: (rng() - 0.5) * 190,
      life: 0.28 + rng() * 0.3, maxLife: 0.55, size: 2.4, colour,
    });
  }
}

function updateEffects(race, dt) {
  const rng = race.rng;
  for (const car of race.cars) {
    const speed = Math.abs(forwardSpeed(car));
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    // Skid marks: dark rubber on asphalt, pale scratches in the sand.
    if ((car.drifting || (car.offTrack && speed > 60)) && speed > 40) {
      for (const side of [-8.6, 8.6]) {
        race.skids.push({
          x: car.x - cos * 15 - sin * side,
          y: car.y - sin * 15 + cos * side,
          life: car.offTrack ? 0.9 : 2.6,
          dust: car.offTrack,
        });
      }
    }
    // Tyre smoke: a drifting car on asphalt boils its rear tyres.
    if (car.drifting && !car.offTrack && speed > 60 && rng() < 0.9) {
      for (const side of [-8.6, 8.6]) {
        race.particles.push({
          kind: 'smoke',
          x: car.x - cos * 15 - sin * side + (rng() - 0.5) * 5,
          y: car.y - sin * 15 + cos * side + (rng() - 0.5) * 5,
          vx: -car.vx * 0.14 + (rng() - 0.5) * 26,
          vy: -car.vy * 0.14 + (rng() - 0.5) * 26,
          life: 0.55 + rng() * 0.4, maxLife: 0.95, size: 6 + rng() * 5,
        });
      }
      // Drift sparks, coloured by the tier the slide has reached.
      if (rng() < 0.75) {
        emitSparks(race, car.x - cos * 16, car.y - sin * 16, SPARK_COLOURS[car.driftTier] ?? SPARK_COLOURS[1], car.driftTier >= 3 ? 3 : car.driftTier);
      }
    }
    // Rain spray: on a wet circuit every car at speed throws a rooster
    // tail of water off its rear tyres, on the road and off it alike.
    if (race.circuit.rain && speed > 70 && rng() < 0.85) {
      for (const side of [-8.6, 8.6]) {
        race.particles.push({
          kind: 'spray',
          x: car.x - cos * 17 - sin * side + (rng() - 0.5) * 4,
          y: car.y - sin * 17 + cos * side + (rng() - 0.5) * 4,
          vx: -car.vx * 0.22 + (rng() - 0.5) * 30,
          vy: -car.vy * 0.22 + (rng() - 0.5) * 30,
          life: 0.38 + rng() * 0.3, maxLife: 0.68, size: 4 + rng() * 4,
        });
      }
    }
    // Off-track dust, kicked up behind the car.
    if (car.offTrack && speed > 60 && rng() < 0.6) {
      race.dust.push({
        x: car.x - cos * 18 + (rng() - 0.5) * 16,
        y: car.y - sin * 18 + (rng() - 0.5) * 16,
        vx: -car.vx * 0.12 + (rng() - 0.5) * 22,
        vy: -car.vy * 0.12 + (rng() - 0.5) * 22,
        life: 0.7,
        size: 5 + rng() * 8,
      });
    }
    // Nitro flame particles stream off the exhausts while boosting.
    if (car.boosting) {
      race.particles.push({
        kind: 'flame',
        x: car.x - cos * 22 + (rng() - 0.5) * 6,
        y: car.y - sin * 22 + (rng() - 0.5) * 6,
        vx: -car.vx * 0.3, vy: -car.vy * 0.3,
        life: 0.22 + rng() * 0.14, maxLife: 0.36, size: 5 + rng() * 4,
        colour: rng() < 0.45 ? '#74c0fc' : '#ff922b',
      });
    }
    // Wind ribbons peel off the leader's rear wing into the drafting car.
    if (car.drafting && rng() < 0.8) {
      const lead = car.drafting;
      const lcos = Math.cos(lead.angle);
      const lsin = Math.sin(lead.angle);
      race.particles.push({
        kind: 'ribbon',
        x: lead.x - lcos * 24 + (rng() - 0.5) * 10,
        y: lead.y - lsin * 24 + (rng() - 0.5) * 10,
        vx: -lead.vx * 0.25, vy: -lead.vy * 0.25,
        life: 0.4 + rng() * 0.25, maxLife: 0.65, size: 13 + rng() * 8,
        angle: lead.angle,
      });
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
  for (let i = race.particles.length - 1; i >= 0; i -= 1) {
    const p = race.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'smoke') p.size += 26 * dt;
    if (p.kind === 'spray') p.size += 30 * dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  if (race.particles.length > 900) race.particles.splice(0, race.particles.length - 900);
  for (let i = race.popups.length - 1; i >= 0; i -= 1) {
    const p = race.popups[i];
    p.life -= dt;
    p.y -= 24 * dt;
    if (p.life <= 0) race.popups.splice(i, 1);
  }
}

/** Fixed-step driver used by the page loop and by the screenshot scenes. */
export function advance(race, seconds, playerControl, audio) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) stepRace(race, STEP, playerControl, audio);
}

export function formatTime(seconds) {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
