// One racing car: an arcade handling model — velocity split into forward and
// sideways parts, the sideways part gripped away each step unless the
// handbrake is held, which is what makes the car drift — plus the car's own
// drawing, told apart from the others by paint, trim and silhouette details.

import { HALF_WIDTH, nearestSample } from './track.js';

export const CAR = { length: 40, width: 21, radius: 20 };

/** A fresh car on the grid. `driver` is filled in by the race: input or AI. */
export function makeCar(rosterEntry, index) {
  return {
    index,
    name: rosterEntry.name,
    paint: rosterEntry.paint,
    trim: rosterEntry.trim,
    topSpeed: rosterEntry.topSpeed,
    accel: rosterEntry.accel,
    grip: rosterEntry.grip,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    boost: 0, // 0..1 nitro charge, earned by drifting
    boosting: false,
    sample: 0,
    prevDist: 0,
    lap: 0,
    gate: 0, // next checkpoint quarter the car must pass, 0..3
    progress: 0, // total distance raced, for the standings
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    input: { throttle: 0, steer: 0, handbrake: false, boost: false },
  };
}

/** Place a car at a centreline sample, sideways by `lateral`, facing along the road. */
export function placeOnGrid(car, track, sampleIndex, lateral) {
  const s = track.samples[sampleIndex];
  car.x = s.x + s.nx * lateral;
  car.y = s.y + s.ny * lateral;
  car.angle = s.angle;
  car.sample = sampleIndex;
  car.vx = 0;
  car.vy = 0;
}

/** The car's speed along its own nose, in world units per second. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

/** Advance one car by dt under its current input. Mutates and returns it. */
export function stepCar(car, track, dt) {
  const input = car.input;
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = near.distance > HALF_WIDTH - 8 && !track.samples[near.index].bridge;

  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  let forward = car.vx * cos + car.vy * sin;
  let lateral = -car.vx * sin + car.vy * cos;

  // Steering bites harder at speed, and much harder with the handbrake on.
  const steerAuthority = Math.max(-1, Math.min(1, forward / 90));
  car.steer = input.steer;
  car.angle += input.steer * (input.handbrake ? 2.35 : 1.62) * steerAuthority * dt * (forward < 0 ? -1 : 1);

  // Power, brakes and reverse.
  const topSpeed = (car.topSpeedNow ?? car.topSpeed) * (car.offTrack ? 0.55 : 1) * (car.boosting ? 1.32 : 1);
  if (input.throttle > 0) {
    forward += car.accel * input.throttle * dt * (car.boosting ? 1.45 : 1);
  } else if (input.throttle < 0) {
    // A strong brake while rolling forward, then a slow reverse.
    forward = forward > 10 ? forward - 340 * dt : Math.max(forward - 70 * dt, -78);
  }
  // Drag and rolling resistance settle the car at its top speed.
  forward -= forward * (car.offTrack ? 0.62 : 0.24) * dt * (Math.abs(forward) / Math.max(1, topSpeed));
  forward -= forward * 0.11 * dt;
  if (input.throttle === 0) forward -= forward * 0.5 * dt;
  if (forward > topSpeed) forward = Math.max(topSpeed, forward - 260 * dt);

  // Grip: sideways slide is scrubbed away, unless the handbrake lets it run —
  // and a running slide is what charges the nitro bottle.
  car.drifting = Math.abs(lateral) > 42 && Math.abs(forward) > 90;
  const gripRate = input.handbrake ? 1.15 : car.grip;
  lateral -= lateral * Math.min(1, gripRate * dt);
  if (car.drifting && !car.offTrack) car.boost = Math.min(1, car.boost + dt * 0.34);
  car.boosting = Boolean(input.boost) && car.boost > 0.02 && forward > 40;
  if (car.boosting) car.boost = Math.max(0, car.boost - dt * 0.42);

  const ncos = Math.cos(car.angle);
  const nsin = Math.sin(car.angle);
  car.vx = ncos * forward - nsin * lateral;
  car.vy = nsin * forward + ncos * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.x = Math.max(24, Math.min(2976, car.x));
  car.y = Math.max(24, Math.min(1976, car.y));
  return car;
}

/** Soft car-to-car contact: overlapping cars push apart and trade a little speed. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.radius * 1.72;
  if (dist === 0 || dist >= min) return;
  const push = (min - dist) / 2;
  const ux = dx / dist;
  const uy = dy / dist;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  const exchange = 0.22;
  const avx = a.vx; const avy = a.vy;
  a.vx += (b.vx - a.vx) * exchange;
  a.vy += (b.vy - a.vy) * exchange;
  b.vx += (avx - b.vx) * exchange;
  b.vy += (avy - b.vy) * exchange;
}

/** Draw one car, nose along +x in its own frame. The player wears a white ring. */
export function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow
  ctx.fillStyle = 'rgba(40,20,8,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 4, CAR.length * 0.56, CAR.width * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tyres
  ctx.fillStyle = '#1c1a1a';
  const tw = 6.4;
  const th = 11;
  for (const [tx, ty] of [[-12.5, -11.4], [12.5, -11.4], [-12.5, 11.4 - tw], [12.5, 11.4 - tw]]) {
    ctx.fillRect(tx - th / 2 + 5.5, ty, th, tw);
  }
  // Body
  ctx.fillStyle = car.paint;
  roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
  ctx.fill();
  // Nose taper
  ctx.beginPath();
  ctx.moveTo(CAR.length / 2 - 9, -CAR.width / 2 + 2.5);
  ctx.lineTo(CAR.length / 2 + 2, 0);
  ctx.lineTo(CAR.length / 2 - 9, CAR.width / 2 - 2.5);
  ctx.closePath();
  ctx.fill();
  // Cockpit and stripe
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 + 7, -2.1, CAR.length - 16, 4.2);
  ctx.fillStyle = '#20242a';
  roundRect(ctx, -3.5, -6.4, 12.5, 12.8, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,255,0.85)';
  roundRect(ctx, 1.5, -5, 6.5, 10, 3);
  ctx.fill();
  // Rear wing
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 - 1.5, -CAR.width / 2 - 1.6, 4.6, CAR.width + 3.2);
  // Headlights
  ctx.fillStyle = '#fff3bf';
  ctx.fillRect(CAR.length / 2 - 1.6, -6.8, 2.4, 3.4);
  ctx.fillRect(CAR.length / 2 - 1.6, 3.4, 2.4, 3.4);
  ctx.restore();
  if (isPlayer) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(car.x, car.y, CAR.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - CAR.radius - 21);
    ctx.lineTo(car.x - 6.5, car.y - CAR.radius - 10);
    ctx.lineTo(car.x + 6.5, car.y - CAR.radius - 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
