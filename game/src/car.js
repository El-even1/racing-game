// One racing car: an arcade handling model — velocity split into forward and
// sideways parts, the sideways part gripped away each step unless the
// handbrake is held, which is what makes the car drift — plus the car's own
// drawing. Four body silhouettes (GT coupe, desert buggy, rally wedge, aero
// prototype) share the physics and differ in how they are drawn, and the
// drift is a three-tier charge: the longer the slide, the hotter the sparks
// and the faster the nitro fills, with a snap of extra pace when a long
// slide is gathered up cleanly.

import { HALF_WIDTH, nearestSample } from './track.js';

export const CAR = { length: 40, width: 21, radius: 20 };

/** A fresh car on the grid. `driver` is filled in by the race: input or AI. */
export function makeCar(rosterEntry, index) {
  return {
    index,
    name: rosterEntry.name,
    body: rosterEntry.body ?? 'gt',
    paint: rosterEntry.paint,
    trim: rosterEntry.trim,
    topSpeed: rosterEntry.topSpeed,
    accel: rosterEntry.accel,
    grip: rosterEntry.grip,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    steer: 0,
    drifting: false,
    braking: false,
    offTrack: false,
    boost: 0, // 0..1 nitro charge, earned by drifting and by drafting
    boosting: false,
    snap: 0, // seconds of exit-snap pace left after a long drift
    driftTime: 0, // how long the current slide has been held
    driftTier: 0, // 0 none, 1 amber, 2 blue, 3 overdrive
    driftTotal: 0, // whole-race drift time, for the Drift King award
    topSpeedHit: 0,
    drafting: null, // the car whose slipstream this car is riding, if any
    draftTime: 0,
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
    lapTimes: [],
    sector: 0,
    sectorStart: 0,
    lapSectors: [null, null, null],
    lastSectors: null,
    bestSectors: null,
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

  // The drift clock and its tiers, read before anything resets them: ending
  // a tier-2 or tier-3 slide cleanly pays out a snap of extra pace.
  const wasDrifting = car.drifting;
  car.drifting = Math.abs(lateral) > 42 && Math.abs(forward) > 90;
  if (car.drifting) {
    car.driftTime += dt;
    car.driftTotal += dt;
    car.driftTier = car.driftTime >= 1.5 ? 3 : car.driftTime >= 0.6 ? 2 : 1;
  } else {
    if (wasDrifting && car.driftTime >= 0.6) car.snap = Math.max(car.snap, 0.42);
    car.driftTime = 0;
    car.driftTier = 0;
  }
  if (car.snap > 0) car.snap -= dt;

  // Power, brakes and reverse.
  car.braking = input.throttle < 0 && forward > 10;
  const snapMul = car.snap > 0 ? 1.16 : 1;
  const topSpeed = (car.topSpeedNow ?? car.topSpeed) * (car.offTrack ? 0.55 : 1) * (car.boosting ? 1.32 : 1) * snapMul;
  if (input.throttle > 0) {
    forward += car.accel * input.throttle * dt * (car.boosting ? 1.45 : 1) * (car.snap > 0 ? 1.3 : 1);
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
  // and a running slide is what charges the nitro bottle, faster the hotter
  // the tier it has climbed to.
  const gripRate = input.handbrake ? 1.15 : car.grip;
  lateral -= lateral * Math.min(1, gripRate * dt);
  if (car.drifting && !car.offTrack) car.boost = Math.min(1, car.boost + dt * 0.34 * (1 + 0.3 * (car.driftTier - 1)));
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
  if (Math.abs(forward) > car.topSpeedHit) car.topSpeedHit = Math.abs(forward);
  return car;
}

/**
 * Soft car-to-car contact: overlapping cars push apart and trade a little
 * speed. Returns the overlap depth (0 when they never touched) so the race
 * can price the impact for the thud and the spark burst.
 */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.radius * 1.72;
  if (dist === 0 || dist >= min) return 0;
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
  return push;
}

// ---- drawing -----------------------------------------------------------------
// One painter per silhouette, all in the car's own frame (nose along +x).
// `light` carries the circuit's sun offset and whether it is night, so brake
// lights and headlight glow can answer the time of day.

function wheel(ctx, x, y, steerAngle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steerAngle);
  ctx.fillStyle = '#1c1a1a';
  ctx.fillRect(-5.5, -3.2, 11, 6.4);
  ctx.fillStyle = '#3a3636';
  ctx.fillRect(-2, -3.2, 4, 6.4);
  ctx.restore();
}

function brakeLights(ctx, car, night) {
  const hot = car.braking || car.drifting;
  if (night || hot) {
    ctx.fillStyle = hot ? 'rgba(255,60,40,0.35)' : 'rgba(255,60,40,0.22)';
    ctx.beginPath();
    ctx.ellipse(-CAR.length / 2 - 2, 0, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = hot ? '#ff5040' : '#c22e22';
  ctx.fillRect(-CAR.length / 2 - 1.2, -7.6, 2.6, 5);
  ctx.fillRect(-CAR.length / 2 - 1.2, 2.6, 2.6, 5);
}

function exhausts(ctx) {
  ctx.fillStyle = '#26221f';
  ctx.fillRect(-CAR.length / 2 - 2.4, -4.6, 3, 3);
  ctx.fillRect(-CAR.length / 2 - 2.4, 1.6, 3, 3);
}

function headlightLenses(ctx) {
  ctx.fillStyle = '#fff3bf';
  ctx.fillRect(CAR.length / 2 - 1.6, -6.8, 2.4, 3.4);
  ctx.fillRect(CAR.length / 2 - 1.6, 3.4, 2.4, 3.4);
}

function paintGT(ctx, car) {
  ctx.fillStyle = car.paint;
  roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(CAR.length / 2 - 9, -CAR.width / 2 + 2.5);
  ctx.lineTo(CAR.length / 2 + 2, 0);
  ctx.lineTo(CAR.length / 2 - 9, CAR.width / 2 - 2.5);
  ctx.closePath();
  ctx.fill();
  // Metallic bevel down the spine, then the stripe and glasshouse.
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(-CAR.length / 2 + 4, -1.1, CAR.length - 10, 2.2);
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 + 7, -2.1, CAR.length - 16, 4.2);
  ctx.fillStyle = '#20242a';
  roundRect(ctx, -3.5, -6.4, 12.5, 12.8, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,255,0.85)';
  roundRect(ctx, 1.5, -5, 6.5, 10, 3);
  ctx.fill();
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 - 1.5, -CAR.width / 2 - 1.6, 4.6, CAR.width + 3.2);
}

function paintBuggy(ctx, car) {
  // Exposed wheels on stub axles, a narrow spine and a roll cage: the
  // lightest thing on the grid and it looks it.
  ctx.strokeStyle = '#2b2724';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(-13, 0); ctx.lineTo(13, 0);
  ctx.moveTo(0, -11); ctx.lineTo(0, 11);
  ctx.stroke();
  ctx.fillStyle = car.paint;
  roundRect(ctx, -CAR.length / 2 + 3, -6.4, CAR.length - 4, 12.8, 5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(CAR.length / 2 - 4, -5);
  ctx.lineTo(CAR.length / 2 + 3, 0);
  ctx.lineTo(CAR.length / 2 - 4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = car.trim;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(-3, 0, 7.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#20242a';
  ctx.beginPath();
  ctx.arc(-3, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 - 1, -9, 3.6, 18);
}

function paintWedge(ctx, car) {
  // A rally wedge: one long slope from tail to a knife-edge nose.
  ctx.fillStyle = car.paint;
  ctx.beginPath();
  ctx.moveTo(-CAR.length / 2, -CAR.width / 2 + 1);
  ctx.lineTo(CAR.length / 2 + 3, 0);
  ctx.lineTo(-CAR.length / 2, CAR.width / 2 - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(-CAR.length / 2 + 3, -2);
  ctx.lineTo(CAR.length / 2 - 4, 0);
  ctx.lineTo(-CAR.length / 2 + 3, 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 + 6, -1.8, 16, 3.6);
  ctx.fillStyle = '#20242a';
  roundRect(ctx, -11, -5.8, 11, 11.6, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,255,0.85)';
  roundRect(ctx, -8.5, -4.4, 6, 8.8, 2.4);
  ctx.fill();
  // Mudflap wing, wide as the body.
  ctx.fillStyle = car.trim;
  ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2.4, 4.8, CAR.width + 4.8);
}

function paintProto(ctx, car) {
  // The aero prototype: long nose, teardrop canopy, full-width wing.
  ctx.fillStyle = car.paint;
  roundRect(ctx, -CAR.length / 2, -CAR.width / 2 + 1.6, CAR.length, CAR.width - 3.2, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(CAR.length / 2 - 12, -5.4);
  ctx.lineTo(CAR.length / 2 + 4, 0);
  ctx.lineTo(CAR.length / 2 - 12, 5.4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(2, 0, 13, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#181c22';
  ctx.beginPath();
  ctx.ellipse(-1, 0, 8.6, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(170,225,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(1.6, 0, 5.4, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.trim;
  ctx.fillRect(-6, -1.4, 12, 2.8);
  ctx.fillRect(-CAR.length / 2 - 2.2, -CAR.width / 2 - 3, 5.2, CAR.width + 6);
}

const PAINTERS = { gt: paintGT, buggy: paintBuggy, wedge: paintWedge, proto: paintProto };

/** Draw one car, nose along +x in its own frame. The player wears a white ring. */
export function drawCar(ctx, car, isPlayer, light = { sunX: 2, sunY: 4, night: false }) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Directional shadow, cast by the circuit's sun.
  ctx.fillStyle = light.night ? 'rgba(10,6,20,0.35)' : 'rgba(40,20,8,0.30)';
  ctx.beginPath();
  ctx.ellipse(light.sunX, light.sunY, CAR.length * 0.56, CAR.width * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels: the fronts steer with the driver's hands.
  const steerAngle = (car.steer || 0) * 0.42;
  wheel(ctx, 12.5, -11.4, steerAngle);
  wheel(ctx, 12.5, 11.4, steerAngle);
  wheel(ctx, -12.5, -11.4, 0);
  wheel(ctx, -12.5, 11.4, 0);
  (PAINTERS[car.body] ?? paintGT)(ctx, car);
  exhausts(ctx);
  brakeLights(ctx, car, light.night);
  headlightLenses(ctx);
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
