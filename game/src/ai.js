// The rival drivers. Each one steers for a point ahead of its car on the
// centreline, shifted to its own racing line, brakes for the corners its
// lookahead says are sharp, and handbrakes through the hairpin. On top of
// that base craft each driver carries a named archetype that genuinely
// changes how it races:
//
//   APEX HUNTER  — swings its line to the inside of every corner's apex.
//   LATE BRAKER  — carries speed deeper and brakes later than anyone.
//   DRIFT KING   — starts its slides earlier and holds them longer to
//                  farm nitro for the straights.
//   SLIPSTREAMER — camps in the leader's dustline on straights, then
//                  spends the charge it farmed there on the pass.
//
// Small per-driver skill and nerve values, the meet's difficulty scale,
// plus a gentle rubber-band toward the player's pace, keep the field close
// for a whole race.

import { forwardSpeed } from './car.js';

const DRIVERS = [
  { name: 'VERA', archetype: 'APEX HUNTER', skill: 0.985, nerve: 0.94, line: -14 },
  { name: 'MILO', archetype: 'DRIFT KING', skill: 0.965, nerve: 0.9, line: 16 },
  { name: 'SABLE', archetype: 'LATE BRAKER', skill: 0.975, nerve: 0.97, line: 0 },
  { name: 'PILAR', archetype: 'APEX HUNTER', skill: 0.955, nerve: 0.88, line: -22 },
  { name: 'OTTO', archetype: 'LATE BRAKER', skill: 0.96, nerve: 0.92, line: 10 },
  { name: 'NIXA', archetype: 'SLIPSTREAMER', skill: 0.97, nerve: 0.95, line: -6 },
  { name: 'DUKE', archetype: 'DRIFT KING', skill: 0.95, nerve: 0.86, line: 22 },
];

/** Attach a driver profile to a car (not the player's). */
export function makeDriver(car, race) {
  const profile = DRIVERS[(car.index - 1 + DRIVERS.length) % DRIVERS.length];
  return { ...profile, race };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** How sharply the road bends `ahead` samples in front of a sample index, 0..1. */
function bendAhead(track, index, ahead) {
  const count = track.samples.length;
  const a = track.samples[index].angle;
  const b = track.samples[(index + ahead) % count].angle;
  return Math.min(1, Math.abs(wrapAngle(b - a)) / 1.15);
}

/**
 * Fill in car.input for one step: the driver aims at a lookahead target,
 * throttles by the corner it can see coming, and lifts off if boxed in.
 */
export function driveAI(car, driver, track, cars, playerProgress) {
  const input = car.input;
  const speed = forwardSpeed(car);
  const scale = (driver.race && driver.race.meet ? driver.race.meet.aiScale : 1) || 1;
  const look = 10 + Math.floor(Math.abs(speed) / 16);
  const count = track.samples.length;
  const targetIndex = (car.sample + look) % count;
  const s = track.samples[targetIndex];
  // The Apex Hunter's line swings to the inside of the corner: the side
  // the heading is rotating toward, which is where the apex lives.
  let line = driver.line;
  if (driver.archetype === 'APEX HUNTER') line += (s.turn || 0) * 16 * Math.min(1, s.bend * 1.6);
  const tx = s.x + s.nx * line;
  const ty = s.y + s.ny * line;
  const wanted = Math.atan2(ty - car.y, tx - car.x);
  const error = wrapAngle(wanted - car.angle);

  input.steer = Math.max(-1, Math.min(1, error * 2.6));

  const bend = Math.max(bendAhead(track, car.sample, 16), bendAhead(track, car.sample, 30) * 0.85);
  const cornerSpeed = car.topSpeed * driver.skill * scale * (1 - bend * (1 - driver.nerve) * 1.55);
  let throttle = speed < cornerSpeed ? 1 : 0;
  // The Late Braker tolerates far more overspeed before it touches the pedal.
  const brakeMargin = driver.archetype === 'LATE BRAKER' ? 44 : 26;
  if (speed > cornerSpeed + brakeMargin) throttle = -1;
  // The hairpin is taken sideways: handbrake when the bend is sharp and
  // fast. The Drift King starts the slide earlier than anyone.
  const driftBend = driver.archetype === 'DRIFT KING' ? 0.54 : 0.62;
  input.handbrake = bend > driftBend && speed > 128 && Math.abs(error) > 0.16;
  if (input.handbrake) throttle = 1;

  // Do not rear-end the car in front: match it or lift. The Slipstreamer
  // instead tucks in behind and stays there while the road is straight.
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 6 && ahead < 62 && Math.abs(side) < 17) {
      if (forwardSpeed(other) < speed - 6) throttle = Math.min(throttle, 0);
      input.steer += side > 0 ? -0.35 : 0.35;
    }
    if (driver.archetype === 'SLIPSTREAMER' && bend < 0.15 && ahead > 40 && ahead < 150 && Math.abs(side) < 30) {
      input.steer += Math.max(-0.3, Math.min(0.3, side * 0.02));
    }
  }

  // Rubber-band: a rival far behind the player finds a little pace, one far
  // ahead eases off, so the pack stays a race and not a parade.
  const gap = car.progress - playerProgress;
  const band = gap < -420 ? 1.045 : gap > 520 ? 0.955 : 1;
  input.throttle = throttle;
  // The Slipstreamer spends its farmed charge sooner than the others.
  input.boost = car.boost > (driver.archetype === 'SLIPSTREAMER' ? 0.4 : 0.55) && bend < 0.2;
  car.topSpeedNow = car.topSpeed * driver.skill * scale * band;
  return input;
}
