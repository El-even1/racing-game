// The Dustline canyon circuit: a closed loop drawn through control points,
// smoothed with a Catmull-Rom spline and sampled into short segments the rest
// of the game measures against — where the road is, how far along a car has
// travelled, where the river runs under the two bridges, and where the mesas,
// cacti and grandstand stand.

import { PALETTE } from './config.js';
import { makeRandom, range } from './random.js';

export const HALF_WIDTH = 58;

// The loop, in world units (y grows downward). Start/finish sits on the long
// southern straight; the course runs clockwise: a climb to the Redwall
// hairpin, the mesa-top sweep, the western descent and the Cactus chicane.
const CONTROL_POINTS = [
  [520, 1500], [1100, 1565], [1700, 1505], [2150, 1425],
  [2450, 1180], [2525, 880], [2385, 640], [2050, 700],
  [1750, 520], [1350, 430], [950, 470], [620, 620],
  [430, 900], [405, 1200], [560, 1335],
];

// The river's own polyline, running north to south through the middle of the
// canyon; the circuit crosses it on the top straight and again on the start
// straight, and both crossings are bridges.
const RIVER_POINTS = [
  [1230, -80], [1360, 420], [1180, 950], [1420, 1480], [1270, 2080],
];

const SAMPLE_SPACING = 6;

/** One point of the smoothed centreline, with its direction of travel. */
function splinePoint(points, t) {
  const n = points.length;
  const index = Math.floor(t) % n;
  const frac = t - Math.floor(t);
  const p0 = points[(index + n - 1) % n];
  const p1 = points[index];
  const p2 = points[(index + 1) % n];
  const p3 = points[(index + 2) % n];
  const axis = (a, b, c, d) => {
    const t2 = frac * frac;
    const t3 = t2 * frac;
    return 0.5 * (2 * b + (-a + c) * frac + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  };
  return { x: axis(p0[0], p1[0], p2[0], p3[0]), y: axis(p0[1], p1[1], p2[1], p3[1]) };
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function distanceToRiver(x, y) {
  let best = Infinity;
  for (let i = 0; i < RIVER_POINTS.length - 1; i += 1) {
    const a = RIVER_POINTS[i];
    const b = RIVER_POINTS[i + 1];
    best = Math.min(best, distanceToSegment(x, y, a[0], a[1], b[0], b[1]));
  }
  return best;
}

/**
 * Build the circuit for a seed: the sampled centreline (each sample carries
 * its position, heading, cumulative distance and whether it lies on a
 * bridge), the total lap length, and the decoration layout.
 */
export function buildTrack(seed) {
  const rough = [];
  const stepsPerSpan = 40;
  for (let i = 0; i < CONTROL_POINTS.length * stepsPerSpan; i += 1) {
    rough.push(splinePoint(CONTROL_POINTS, i / stepsPerSpan));
  }
  // Resample at an even spacing so distance along the lap is honest.
  const samples = [];
  let carry = 0;
  for (let i = 0; i < rough.length; i += 1) {
    const a = rough[i];
    const b = rough[(i + 1) % rough.length];
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    let offset = SAMPLE_SPACING - carry;
    while (offset < span) {
      const t = offset / span;
      samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      offset += SAMPLE_SPACING;
    }
    carry = (carry + span) % SAMPLE_SPACING;
  }
  let length = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.nx = -Math.sin(a.angle);
    a.ny = Math.cos(a.angle);
    if (i > 0) length += Math.hypot(a.x - samples[i - 1].x, a.y - samples[i - 1].y);
    a.dist = length;
    a.bridge = distanceToRiver(a.x, a.y) < HALF_WIDTH + 46;
  }
  const totalLength = length + Math.hypot(samples[0].x - samples[samples.length - 1].x, samples[0].y - samples[samples.length - 1].y);

  return {
    samples,
    length: totalLength,
    decorations: layDecorations(seed, samples),
    river: RIVER_POINTS,
  };
}

/** The sample nearest to (x, y), searching outward from a hint index. */
export function nearestSample(track, x, y, hint) {
  const count = track.samples.length;
  let best = hint;
  let bestDist = Infinity;
  for (let step = -14; step <= 40; step += 1) {
    const index = ((hint + step) % count + count) % count;
    const s = track.samples[index];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = index;
    }
  }
  return { index: best, distance: Math.sqrt(bestDist) };
}

/** Signed sideways offset of a point from the centreline at a sample: + is left of travel. */
export function lateralOffset(track, index, x, y) {
  const s = track.samples[index];
  return (x - s.x) * s.nx + (y - s.y) * s.ny;
}

/** Distance along the lap for a sample index, wrapped into [0, length). */
export function distanceAt(track, index) {
  return track.samples[index].dist;
}

// ---- decorations -----------------------------------------------------------

function layDecorations(seed, samples) {
  const next = makeRandom(seed * 7919 + 13);
  const items = [];
  const clearOf = (x, y, room) => {
    for (let i = 0; i < samples.length; i += 9) {
      const s = samples[i];
      if (Math.hypot(s.x - x, s.y - y) < HALF_WIDTH + room) return false;
    }
    if (distanceToRiver(x, y) <= 90) return false;
    const g = GRANDSTAND;
    if (x > g.x - 34 && x < g.x + g.width + 34 && y > g.y - 34 && y < g.y + g.height + 34) return false;
    return true;
  };
  // Mesas: big flat-topped rock slabs far from the road.
  for (let tries = 0; tries < 260 && items.filter((d) => d.kind === 'mesa').length < 9; tries += 1) {
    const x = range(next, 60, 2940);
    const y = range(next, 60, 1940);
    if (!clearOf(x, y, 210)) continue;
    items.push({ kind: 'mesa', x, y, r: range(next, 90, 190), turn: range(next, 0, Math.PI), shade: next() });
  }
  // Cacti and scrub bushes hug the roadside.
  for (let tries = 0; tries < 900; tries += 1) {
    const x = range(next, 30, 2970);
    const y = range(next, 30, 1970);
    if (!clearOf(x, y, 26)) continue;
    const roll = next();
    if (roll < 0.42) items.push({ kind: 'cactus', x, y, r: range(next, 9, 16), turn: range(next, 0, Math.PI) });
    else if (roll < 0.8) items.push({ kind: 'scrub', x, y, r: range(next, 8, 20), turn: range(next, 0, Math.PI) });
    else items.push({ kind: 'rock', x, y, r: range(next, 7, 18), turn: range(next, 0, Math.PI) });
    if (items.length > 240) break;
  }
  return items;
}

/** The grandstand block beside the start straight, drawn by the renderer. */
export const GRANDSTAND = { x: 760, y: 1690, width: 560, height: 92, angle: -0.03 };

export { PALETTE };
