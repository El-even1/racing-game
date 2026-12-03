// The rival drivers. Each one steers for a point ahead of its car on the
// centreline, shifted to its own racing line, brakes for the corners its
// lookahead says are sharp, and handbrakes through the hairpin. Small
// per-driver skill and nerve values, plus a gentle rubber-band toward the
// player's pace, keep the field close for a whole race.

import { forwardSpeed } from './car.js';

const DRIVERS = [
  { name: 'VERA', skill: 0.985, nerve: 0.94, line: -14 },
  { name: 'MILO', skill: 0.965, nerve: 0.9, line: 16 },
  { name: 'SABLE', skill: 0.975, nerve: 0.97, line: 0 },
  { name: 'PILAR', skill: 0.955, nerve: 0.88, line: -22 },
  { name: 'OTTO', skill: 0.96, nerve: 0.92, line: 10 },
  { name: 'NIXA', skill: 0.97, nerve: 0.95, line: -6 },
  { name: 'DUKE', skill: 0.95, nerve: 0.86, line: 22 },
];

/** Attach a driver profile to a car (not the player's). */
export function makeDriver(car, race) {
  const profile = DRIVERS[(car.index - 1 + DRIVERS.length) % DRIVERS.length];
  return { ...profile, race, reaction: 0 };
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
  const look = 10 + Math.floor(Math.abs(speed) / 16);
  const count = track.samples.length;
  const targetIndex = (car.sample + look) % count;
  const s = track.samples[targetIndex];
  const tx = s.x + s.nx * driver.line;
  const ty = s.y + s.ny * driver.line;
  const wanted = Math.atan2(ty - car.y, tx - car.x);
  const error = wrapAngle(wanted - car.angle);

  input.steer = Math.max(-1, Math.min(1, error * 2.6));

  const bend = Math.max(bendAhead(track, car.sample, 16), bendAhead(track, car.sample, 30) * 0.85);
  const cornerSpeed = car.topSpeed * driver.skill * (1 - bend * (1 - driver.nerve) * 1.55);
  let throttle = speed < cornerSpeed ? 1 : 0;
  if (speed > cornerSpeed + 26) throttle = -1;
  // The hairpin is taken sideways: handbrake when the bend is sharp and fast.
  input.handbrake = bend > 0.62 && speed > 128 && Math.abs(error) > 0.16;
  if (input.handbrake) throttle = 1;

  // Do not rear-end the car in front: match it or lift.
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
  }

  // Rubber-band: a rival far behind the player finds a little pace, one far
  // ahead eases off, so the pack stays a race and not a parade.
  const gap = car.progress - playerProgress;
  const band = gap < -420 ? 1.045 : gap > 520 ? 0.955 : 1;
  input.throttle = throttle;
  input.boost = car.boost > 0.55 && bend < 0.2;
  car.topSpeedNow = car.topSpeed * driver.skill * band;
  return input;
}

/** The effective top speed a driver is using this step (set by driveAI). */
export function effectiveTopSpeed(car) {
  return car.topSpeedNow ?? car.topSpeed;
}
