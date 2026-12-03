// The circuits: a closed loop drawn through control points, smoothed with
// a Catmull-Rom spline and sampled into short segments the rest of the game
// measures against — where the road is, how sharply it bends, how far along
// a car has travelled, where the river runs under the bridges, and where
// the mesas, cacti, grandstand and trackside furniture stand. Three loops
// ship in config.js (the Sun-to-Dusk championship); this module builds any
// of them from its definition.

import { CIRCUITS, PALETTE } from './config.js';
import { makeRandom, range } from './random.js';

export const HALF_WIDTH = 58;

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

function distanceToRiver(river, x, y) {
  let best = Infinity;
  for (let i = 0; i < river.length - 1; i += 1) {
    const a = river[i];
    const b = river[i + 1];
    best = Math.min(best, distanceToSegment(x, y, a[0], a[1], b[0], b[1]));
  }
  return best;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Build a circuit from its definition: the sampled centreline (each sample
 * carries its position, heading, sideways normal, cumulative distance,
 * bridge flag and bend sharpness), the total lap length, the decoration
 * layout and the trackside furniture.
 */
export function buildTrack(seed, circuit = CIRCUITS[0]) {
  const points = circuit.points;
  const rough = [];
  const stepsPerSpan = 40;
  for (let i = 0; i < points.length * stepsPerSpan; i += 1) {
    rough.push(splinePoint(points, i / stepsPerSpan));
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
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.nx = -Math.sin(a.angle);
    a.ny = Math.cos(a.angle);
    if (i > 0) length += Math.hypot(a.x - samples[i - 1].x, a.y - samples[i - 1].y);
    a.dist = length;
    a.bridge = distanceToRiver(circuit.river, a.x, a.y) < HALF_WIDTH + 46;
  }
  // Bend sharpness per sample: how much the heading changes across a car
  // length either side, and which way it turns (+1 = toward the normal).
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 9 + count) % count].angle;
    const b = samples[(i + 9) % count].angle;
    const diff = wrapAngle(b - a);
    samples[i].bend = Math.min(1, Math.abs(diff) / 1.25);
    samples[i].turn = Math.sign(diff);
  }
  const totalLength = length + Math.hypot(samples[0].x - samples[count - 1].x, samples[0].y - samples[count - 1].y);

  return {
    samples,
    length: totalLength,
    circuit,
    grandstand: circuit.grandstand,
    decorations: layDecorations(seed, samples, circuit),
    furniture: layFurniture(samples),
    river: circuit.river,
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

/** The sharpest bend within `ahead` samples of an index: { bend, turn }. */
export function bendAhead(track, index, ahead) {
  const count = track.samples.length;
  let bend = 0;
  let turn = 0;
  for (let step = 4; step <= ahead; step += 4) {
    const s = track.samples[(index + step) % count];
    if (s.bend > bend) { bend = s.bend; turn = s.turn; }
  }
  return { bend, turn };
}

// ---- decorations -----------------------------------------------------------

function layDecorations(seed, samples, circuit) {
  const next = makeRandom(seed * 7919 + 13);
  const items = [];
  const g = circuit.grandstand;
  const clearOf = (x, y, room) => {
    for (let i = 0; i < samples.length; i += 9) {
      const s = samples[i];
      if (Math.hypot(s.x - x, s.y - y) < HALF_WIDTH + room) return false;
    }
    if (distanceToRiver(circuit.river, x, y) <= 90) return false;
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

// ---- trackside furniture -----------------------------------------------------

const BANNER_TEXTS = ['DUSTLINE GP', 'NITRO+', 'CANYON OIL', 'MESA FUELS', 'REDWALL', 'SUN-TO-DUSK'];

/**
 * The motorsport dressing the renderer draws along the road: chevron boards
 * and braking markers on the outside of every real corner, a tyre wall at
 * the sharpest bend of the lap, and sponsor banners down the straights.
 */
function layFurniture(samples) {
  const count = samples.length;
  const items = [];
  // Corner peaks: local bend maxima, thinned so boards never crowd.
  const peaks = [];
  for (let i = 0; i < count; i += 1) {
    const s = samples[i];
    if (s.bend < 0.42) continue;
    if (s.bend >= samples[(i - 1 + count) % count].bend && s.bend >= samples[(i + 1) % count].bend) peaks.push(i);
  }
  peaks.sort((a, b) => samples[b].bend - samples[a].bend);
  const kept = [];
  for (const p of peaks) {
    if (kept.every((k) => Math.min(Math.abs(k - p), count - Math.abs(k - p)) > 90)) kept.push(p);
  }
  for (const p of kept) {
    const s = samples[p];
    const outside = -(s.turn || 1); // boards stand opposite the turn's centre
    items.push({
      kind: 'chevrons', x: s.x + s.nx * outside * (HALF_WIDTH + 30), y: s.y + s.ny * outside * (HALF_WIDTH + 30),
      angle: s.angle, dir: s.turn || 1,
    });
    for (const [back, text] of [[46, '100'], [24, '50']]) {
      const b = samples[(p - back + count) % count];
      items.push({
        kind: 'board', text, x: b.x + b.nx * outside * (HALF_WIDTH + 24), y: b.y + b.ny * outside * (HALF_WIDTH + 24),
        angle: b.angle,
      });
    }
  }
  // The tyre wall guards the sharpest corner on the lap.
  if (kept.length) items.push({ kind: 'tyrewall', index: kept[0], side: -(samples[kept[0]].turn || 1) });
  // Banners face the road from alternate sides of the long straights.
  let banner = 0;
  for (let i = 160; i < count; i += 330) {
    const s = samples[i];
    if (s.bend > 0.1) continue;
    const side = banner % 2 === 0 ? 1 : -1;
    items.push({
      kind: 'banner', text: BANNER_TEXTS[banner % BANNER_TEXTS.length],
      x: s.x + s.nx * side * (HALF_WIDTH + 32), y: s.y + s.ny * side * (HALF_WIDTH + 32), angle: s.angle,
    });
    banner += 1;
  }
  return items;
}

export { PALETTE };
