// Rendering. The canyon itself — sand, river, asphalt, kerbs, bridges,
// mesas, cacti, the grandstand and the trackside furniture — never changes
// during a race, so it is drawn once to an offscreen canvas in the
// circuit's own palette and blitted each frame under the camera. Live on
// top of it: skid marks, tyre smoke, drift sparks, nitro flame, slipstream
// ribbons and dust; the circuit's colour wash (sunset warmth, twilight
// indigo); at night, real headlight cones cut through it; and the floating
// callouts the race shouts (PERFECT START!, SLIPSTREAM) ride above the cars.

import { PALETTE, VIEW } from './config.js';
import { HALF_WIDTH } from './track.js';
import { drawCar } from './car.js';
import { makeRandom, range } from './random.js';

export const WORLD = { width: 3000, height: 2000 };

// The palette of the circuit being drawn, set at the top of each layer
// build so every helper below paints in the same light.
let P = PALETTE;

export function createCamera() {
  return { x: 900, y: 1200, scale: 1.02 };
}

/** Ease the camera after the player's car, looking a little way ahead of it. */
export function updateCamera(cam, race, dt) {
  const p = race.player;
  const look = 0.34;
  const tx = p.x + p.vx * look;
  const ty = p.y + p.vy * look;
  const k = Math.min(1, dt * 4.2);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  const vw = VIEW.width / cam.scale;
  const vh = VIEW.height / cam.scale;
  cam.x = Math.max(vw / 2 - 60, Math.min(WORLD.width - vw / 2 + 60, cam.x));
  cam.y = Math.max(vh / 2 - 60, Math.min(WORLD.height - vh / 2 + 60, cam.y));
}

/** Draw the whole frame's world layer (not the HUD: hud.js does that). */
export function drawWorld(ctx, race, staticLayer) {
  const cam = race.camera;
  const circuit = race.circuit;
  P = { ...PALETTE, ...circuit.palette };
  ctx.fillStyle = P.sand;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(staticLayer, 0, 0);

  drawRiverShimmer(ctx, race);

  // Skid marks and dust sit on the road, under the cars.
  for (const mark of race.skids) {
    ctx.fillStyle = mark.dust ? 'rgba(190,140,80,0.5)' : `rgba(28,24,22,${Math.min(0.42, mark.life * 0.2)})`;
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, mark.dust ? 5.5 : 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of race.dust) {
    ctx.fillStyle = `rgba(216,164,94,${Math.max(0, p.life * 0.5)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  drawParticles(ctx, race);

  // Nitro flames, sized off the race clock so a staged frame is stable.
  for (const car of race.cars) {
    if (!car.boosting) continue;
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    const flick = 17 + Math.sin(race.raceTime * 43 + car.index * 2.1) * 5;
    ctx.fillStyle = 'rgba(255,146,43,0.9)';
    ctx.beginPath();
    ctx.moveTo(car.x - cos * 20 - sin * 5, car.y - sin * 20 + cos * 5);
    ctx.lineTo(car.x - cos * (20 + flick), car.y - sin * (20 + flick));
    ctx.lineTo(car.x - cos * 20 + sin * 5, car.y - sin * 20 - cos * 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(116,192,252,0.85)';
    ctx.beginPath();
    ctx.moveTo(car.x - cos * 20 - sin * 2.6, car.y - sin * 20 + cos * 2.6);
    ctx.lineTo(car.x - cos * (20 + flick * 0.55), car.y - sin * (20 + flick * 0.55));
    ctx.lineTo(car.x - cos * 20 + sin * 2.6, car.y - sin * 20 - cos * 2.6);
    ctx.closePath();
    ctx.fill();
  }

  // The time-of-day wash lies over the ground before the cars enter it, so
  // the field stays lit like the subject of the photograph.
  if (circuit.wash) {
    ctx.fillStyle = circuit.wash;
    ctx.fillRect(cam.x - VIEW.width / 2 - 80, cam.y - VIEW.height / 2 - 80, VIEW.width + 160, VIEW.height + 160);
  }

  const light = { sunX: circuit.sun.x * 0.22, sunY: circuit.sun.y * 0.28, night: circuit.night };

  // The ghost of the player's best lap, translucent cyan, drawn under the
  // living field so a real car always passes in front of the memory.
  if (race.ghostNow) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    drawCar(ctx, {
      x: race.ghostNow.x, y: race.ghostNow.y, angle: race.ghostNow.angle,
      steer: 0, body: race.player.body, paint: '#8fd4f2', trim: '#eaf7ff',
      braking: false, drifting: false,
    }, false, light);
    ctx.restore();
  }

  const order = [...race.cars].sort((a, b) => a.y - b.y);
  for (const car of order) drawCar(ctx, car, car === race.player, light);

  if (circuit.night) drawHeadlights(ctx, race);
  drawPopups(ctx, race);
  ctx.restore();

  // Rain, drawn in screen space straight off the race clock: every drop
  // falls the same slant, so a staged frame and a live one agree.
  if (circuit.rain) drawRain(ctx, race);

  // Speed lines rake the frame edges while the player is on the nitro.
  const player = race.player;
  const speed = Math.hypot(player.vx, player.vy);
  if (player.boosting && speed > 170) {
    const streaks = makeRandom(Math.floor(race.raceTime * 11) + 3);
    ctx.strokeStyle = 'rgba(255,246,225,0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i += 1) {
      const edge = Math.floor(streaks() * 4);
      const along = streaks() * (edge < 2 ? VIEW.width : VIEW.height);
      const len = 40 + streaks() * 90;
      ctx.beginPath();
      if (edge === 0) { ctx.moveTo(along, 6); ctx.lineTo(along - len * 0.3, 6 + len); }
      else if (edge === 1) { ctx.moveTo(along, VIEW.height - 6); ctx.lineTo(along - len * 0.3, VIEW.height - 6 - len); }
      else if (edge === 2) { ctx.moveTo(6, along); ctx.lineTo(6 + len, along - len * 0.2); }
      else { ctx.moveTo(VIEW.width - 6, along); ctx.lineTo(VIEW.width - 6 - len, along - len * 0.2); }
      ctx.stroke();
    }
  }

  // A warm vignette to seat the frame.
  const grad = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  grad.addColorStop(0, 'rgba(60,20,0,0)');
  grad.addColorStop(1, circuit.night ? 'rgba(4,2,18,0.42)' : 'rgba(60,20,0,0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

/** The particle layer: smoke, sparks, flame and slipstream ribbons. */
function drawParticles(ctx, race) {
  for (const p of race.particles) {
    const t = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'smoke') {
      ctx.fillStyle = race.circuit.night ? `rgba(200,200,215,${0.30 * t})` : `rgba(238,228,205,${0.42 * t})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spray') {
      ctx.fillStyle = `rgba(196,220,238,${0.30 * t})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = p.colour;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.globalAlpha = 1;
    } else if (p.kind === 'flame') {
      ctx.fillStyle = p.colour;
      ctx.globalAlpha = 0.55 * t;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * t + 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (p.kind === 'ribbon') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = `rgba(190,225,255,${0.20 * t})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** At night every car throws a real cone of light ahead of its nose. */
function drawHeadlights(ctx, race) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const car of race.cars) {
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    const nx = car.x + cos * 20;
    const ny = car.y + sin * 20;
    const tipX = car.x + cos * 185;
    const tipY = car.y + sin * 185;
    const grad = ctx.createLinearGradient(nx, ny, tipX, tipY);
    grad.addColorStop(0, 'rgba(255,240,190,0.34)');
    grad.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(nx - sin * 7, ny + cos * 7);
    ctx.lineTo(tipX - sin * 46, tipY + cos * 46);
    ctx.lineTo(tipX + sin * 46, tipY - cos * 46);
    ctx.lineTo(nx + sin * 7, ny - cos * 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,205,0.5)';
    ctx.beginPath();
    ctx.arc(nx, ny, 6.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * The storm itself: two depths of rain streaks slanting past the camera.
 * Stateless — each drop's home is a hash of its index, and the race clock
 * slides it down the frame — so the weather never touches the simulation.
 */
function drawRain(ctx, race) {
  const t = race.raceTime;
  ctx.save();
  ctx.lineCap = 'round';
  for (const layer of [{ n: 90, speed: 560, len: 15, alpha: 0.20, width: 1.3 }, { n: 55, speed: 760, len: 21, alpha: 0.32, width: 1.8 }]) {
    ctx.strokeStyle = `rgba(188,216,238,${layer.alpha})`;
    ctx.lineWidth = layer.width;
    ctx.beginPath();
    for (let i = 0; i < layer.n; i += 1) {
      const r = makeRandom(i * 7919 + layer.n * 131 + 7);
      const baseX = r() * (VIEW.width + 240) - 120;
      const baseY = r() * (VIEW.height + 200);
      const fall = VIEW.height + 200;
      const y = ((baseY + t * layer.speed) % fall) - 100;
      const x = baseX + y * 0.16; // the wind's slant, shared by every drop
      ctx.moveTo(x, y);
      ctx.lineTo(x - layer.len * 0.16, y - layer.len);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Floating callouts, anchored to the world and fading as they rise. */
function drawPopups(ctx, race) {
  for (const p of race.popups) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life / 0.45);
    ctx.font = `900 ${p.size}px system-ui, 'Segoe UI', sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20,10,4,0.65)';
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.colour;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
}

/** Animated light on the river: two dashed strokes sliding downstream. */
function drawRiverShimmer(ctx, race) {
  const river = race.track.river;
  if (!river || river.length < 2) return;
  const pts = river.map(([x, y]) => ({ x, y }));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = race.circuit.night ? 'rgba(160,210,255,0.16)' : 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 26;
  ctx.setLineDash([46, 110]);
  ctx.lineDashOffset = -race.raceTime * 26;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.setLineDash([30, 80]);
  ctx.lineDashOffset = -race.raceTime * 44;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.restore();
}

// ---- the static canyon layer ------------------------------------------------

export function renderStaticLayer(track) {
  P = { ...PALETTE, ...track.circuit.palette };
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');
  const next = makeRandom(4242 + track.circuit.points.length * 131);

  ctx.fillStyle = P.sand;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // Broad tonal patches and speckle, so the sand is not a flat fill.
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = next() < 0.5 ? 'rgba(120,70,30,0.10)' : 'rgba(255,230,180,0.10)';
    ctx.beginPath();
    ctx.ellipse(range(next, 0, WORLD.width), range(next, 0, WORLD.height), range(next, 60, 260), range(next, 40, 150), range(next, 0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 5200; i += 1) {
    ctx.fillStyle = next() < 0.5 ? 'rgba(120,75,35,0.20)' : 'rgba(255,225,170,0.18)';
    ctx.fillRect(range(next, 0, WORLD.width), range(next, 0, WORLD.height), 2.6, 2.6);
  }
  drawContours(ctx, next, track.circuit.night);

  drawRiver(ctx, track);
  drawMesas(ctx, track);
  drawRoad(ctx, track);
  if (track.circuit.rain) drawWetLayer(ctx, track);
  drawFurniture(ctx, track);
  drawGrandstand(ctx, track);
  drawPitApron(ctx, track);
  drawScatter(ctx, track);
  return canvas;
}

/** Topographic contour rings around a handful of rises: the canyon's relief. */
function drawContours(ctx, next, night) {
  ctx.save();
  ctx.strokeStyle = night ? 'rgba(10,6,24,0.20)' : 'rgba(146,84,32,0.16)';
  ctx.lineWidth = 3;
  for (let hill = 0; hill < 14; hill += 1) {
    const cx = range(next, 150, WORLD.width - 150);
    const cy = range(next, 150, WORLD.height - 150);
    const base = range(next, 60, 150);
    for (let ring = 1; ring <= 3; ring += 1) {
      ctx.beginPath();
      const rx = base * ring * 0.62;
      const ry = rx * 0.66;
      for (let i = 0; i <= 22; i += 1) {
        const a = (i / 22) * Math.PI * 2;
        const wobble = 1 + Math.sin(a * 3 + hill * 2.7 + ring) * 0.1;
        const x = cx + Math.cos(a) * rx * wobble;
        const y = cy + Math.sin(a) * ry * wobble;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function pathOf(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
}

function drawRiver(ctx, track) {
  if (!track.river || track.river.length < 2) return;
  const pts = track.river.map(([x, y]) => ({ x, y }));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#c99a5b';
  ctx.lineWidth = 150;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = P.riverDeep;
  ctx.lineWidth = 118;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = P.river;
  ctx.lineWidth = 96;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 5;
  ctx.setLineDash([26, 34]);
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawMesas(ctx, track) {
  const sun = track.circuit.sun;
  for (const d of track.decorations) {
    if (d.kind !== 'mesa') continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.turn);
    // The shadow is cast first, a full sun-offset away from the rock.
    ctx.fillStyle = 'rgba(70,30,10,0.28)';
    ctx.save();
    ctx.translate(sun.x, sun.y);
    blob(ctx, d.r * 1.1, d.r * 0.76, 7);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = d.shade < 0.5 ? P.rockDark : P.rock;
    blob(ctx, d.r, d.r * 0.7, 7);
    ctx.fill();
    ctx.fillStyle = P.rockLight;
    blob(ctx, d.r * 0.66, d.r * 0.44, 7);
    ctx.fill();
    ctx.restore();
  }
}

function blob(ctx, rx, ry, points) {
  ctx.beginPath();
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2;
    const wobble = 1 + Math.sin(a * 3 + rx) * 0.09;
    const x = Math.cos(a) * rx * wobble;
    const y = Math.sin(a) * ry * wobble;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * A closed path that runs through the midpoints of consecutive points and
 * bends around each point with a quadratic curve: the stroke follows a
 * true curve, so road edges never read as a chain of straight chords.
 */
function smoothClosedPath(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1].x + pts[0].x) / 2, (pts[n - 1].y + pts[0].y) / 2);
  for (let i = 0; i < n; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  ctx.closePath();
}

/** The open-path twin of smoothClosedPath, for one kerb block's run. */
function smoothOpenPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i];
    const q = pts[i + 1];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
}

function drawRoad(ctx, track) {
  const samples = track.samples;
  const count = samples.length;
  const closed = (draw) => {
    smoothClosedPath(ctx, samples);
    draw();
  };
  ctx.lineJoin = 'round';
  // Kerbs: alternating terracotta and cream blocks under the asphalt edge,
  // each block stroked as a smoothed run of the centreline (one sample of
  // overrun each side, so neighbouring blocks meet on the same curve).
  const segment = 18;
  ctx.lineWidth = HALF_WIDTH * 2 + 15;
  for (let i = 0; i < count; i += segment) {
    ctx.strokeStyle = Math.floor(i / segment) % 2 === 0 ? P.kerbB : P.kerbA;
    const run = [];
    for (let j = -1; j <= segment; j += 1) run.push(samples[((i + j) % count + count) % count]);
    smoothOpenPath(ctx, run);
    ctx.stroke();
  }
  // Asphalt.
  ctx.strokeStyle = P.asphalt;
  ctx.lineWidth = HALF_WIDTH * 2;
  closed(() => ctx.stroke());
  // The rubbered-in racing groove: a darker band where a thousand tyres
  // have polished the middle of the road, with a worn sheen on top.
  ctx.strokeStyle = 'rgba(12,10,10,0.13)';
  ctx.lineWidth = HALF_WIDTH * 0.92;
  closed(() => ctx.stroke());
  ctx.strokeStyle = 'rgba(255,240,210,0.05)';
  ctx.lineWidth = HALF_WIDTH * 1.1;
  closed(() => ctx.stroke());
  // Edge lines, offset from the centreline and smoothed the same way.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(245,239,226,0.75)';
    ctx.lineWidth = 3.4;
    const edge = samples.map((s) => ({ x: s.x + s.nx * side * (HALF_WIDTH - 5), y: s.y + s.ny * side * (HALF_WIDTH - 5) }));
    smoothClosedPath(ctx, edge);
    ctx.stroke();
  }
  drawBridges(ctx, track);
  drawStartLine(ctx, track);
  drawGantry(ctx, track);
}

/**
 * Standing water on a rain circuit: a pale sheen down the road's length
 * and puddles pooled on the racing surface, glinting under the storm
 * light. Puddles keep off the bridges — water runs off a deck.
 */
function drawWetLayer(ctx, track) {
  const samples = track.samples;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(185,215,240,0.10)';
  ctx.lineWidth = HALF_WIDTH * 1.7;
  smoothClosedPath(ctx, samples);
  ctx.stroke();
  const next = makeRandom(9182);
  for (let i = 60; i < samples.length; i += 46 + Math.floor(next() * 60)) {
    const s = samples[i];
    if (s.bridge) continue;
    const side = (next() - 0.5) * 52;
    const x = s.x + s.nx * side;
    const y = s.y + s.ny * side;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(178,208,232,0.17)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24 + next() * 24, 9 + next() * 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(225,242,255,0.10)';
    ctx.beginPath();
    ctx.ellipse(-4, -2, 11 + next() * 10, 4 + next() * 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBridges(ctx, track) {
  const samples = track.samples;
  let run = [];
  const flush = () => {
    if (run.length < 2) { run = []; return; }
    // The bridge's shadow falls on the water below before the deck is laid.
    ctx.fillStyle = 'rgba(10,20,16,0.30)';
    for (const s of run) ctx.fillRect(s.x + 12 - 7, s.y + 18 - HALF_WIDTH - 7, 14, (HALF_WIDTH + 7) * 2);
    for (const s of run) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = P.bridge;
      ctx.fillRect(-7, -HALF_WIDTH - 7, 14, (HALF_WIDTH + 7) * 2);
      // Plank seams across the deck.
      ctx.fillStyle = 'rgba(60,35,15,0.35)';
      ctx.fillRect(-7, -HALF_WIDTH - 7, 1.6, (HALF_WIDTH + 7) * 2);
      // Steel truss rails along both edges.
      ctx.fillStyle = P.bridgeDark;
      ctx.fillRect(-7, -HALF_WIDTH - 8, 14, 5);
      ctx.fillRect(-7, HALF_WIDTH + 3, 14, 5);
      ctx.fillRect(-2, -HALF_WIDTH - 8, 3, 6);
      ctx.fillRect(-2, HALF_WIDTH + 2, 3, 6);
      ctx.restore();
    }
    run = [];
  };
  for (let i = 0; i <= samples.length; i += 1) {
    const s = samples[i % samples.length];
    if (s.bridge && i < samples.length) run.push(s);
    else flush();
  }
}

function drawStartLine(ctx, track) {
  const s = track.samples[0];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  const rows = 3;
  const cols = 8;
  const cw = 9;
  const ch = (HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5efe2' : '#22201e';
      ctx.fillRect(-cw * rows / 2 + r * cw, -HALF_WIDTH + c * ch, cw, ch);
    }
  }
  ctx.restore();
}

function drawGantry(ctx, track) {
  // A timber start gantry just past the line: two posts and a crossbar with
  // three light pods, drawn in the road's own frame (x along travel).
  const s = track.samples[12];
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(-5, -HALF_WIDTH - 24, 10, 18);
  ctx.fillRect(-5, HALF_WIDTH + 6, 10, 18);
  ctx.fillStyle = '#7a2d16';
  ctx.fillRect(-8, -HALF_WIDTH - 26, 16, (HALF_WIDTH + 26) * 2);
  ctx.fillStyle = '#5c2110';
  for (const y of [-30, 0, 30]) ctx.fillRect(-10, y - 9, 20, 18);
  ctx.fillStyle = '#ffd23e';
  for (const y of [-30, 0, 30]) {
    ctx.beginPath();
    ctx.arc(0, y, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- trackside furniture -----------------------------------------------------

function drawFurniture(ctx, track) {
  for (const item of track.furniture) {
    if (item.kind === 'chevrons') drawChevrons(ctx, item);
    else if (item.kind === 'board') drawBoard(ctx, item);
    else if (item.kind === 'banner') drawBanner(ctx, item);
    else if (item.kind === 'tyrewall') drawTyreWall(ctx, track, item);
  }
}

function drawChevrons(ctx, item) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(item.angle);
  ctx.fillStyle = 'rgba(40,20,8,0.25)';
  ctx.fillRect(-14, 8, 34, 16);
  ctx.fillStyle = '#2b2320';
  ctx.fillRect(-3, -2, 4, 14);
  ctx.fillRect(11, -2, 4, 14);
  ctx.fillStyle = '#f5efe2';
  ctx.fillRect(-17, -16, 40, 17);
  ctx.fillStyle = '#c8401f';
  const dir = item.dir >= 0 ? 1 : -1;
  for (let i = 0; i < 2; i += 1) {
    const x = -11 + i * 15;
    ctx.beginPath();
    ctx.moveTo(x, -13.5);
    ctx.lineTo(x + 8 * dir, -7.5);
    ctx.lineTo(x, -1.5);
    ctx.lineTo(x + 4.4, -1.5);
    ctx.lineTo(x + 11 * dir, -7.5);
    ctx.lineTo(x + 4.4, -13.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawBoard(ctx, item) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(item.angle);
  ctx.fillStyle = '#2b2320';
  ctx.fillRect(-2, 0, 4, 10);
  ctx.fillStyle = '#f5efe2';
  ctx.fillRect(-13, -14, 26, 15);
  ctx.strokeStyle = '#c8401f';
  ctx.lineWidth = 2;
  ctx.strokeRect(-13, -14, 26, 15);
  ctx.fillStyle = '#22201e';
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.textAlign = 'center';
  ctx.fillText(item.text, 0, -3);
  ctx.restore();
}

function drawBanner(ctx, item) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(item.angle);
  ctx.fillStyle = 'rgba(40,20,8,0.22)';
  ctx.fillRect(-40, 6, 84, 14);
  ctx.fillStyle = '#2b2320';
  ctx.fillRect(-38, -4, 4, 16);
  ctx.fillRect(34, -4, 4, 16);
  ctx.fillStyle = '#7a2d16';
  ctx.fillRect(-42, -20, 84, 17);
  ctx.fillStyle = '#f5efe2';
  ctx.font = "800 11.5px system-ui, sans-serif";
  ctx.textAlign = 'center';
  ctx.fillText(item.text, 0, -7.5);
  ctx.restore();
}

function drawTyreWall(ctx, track, item) {
  const samples = track.samples;
  const count = samples.length;
  for (let step = -32; step <= 32; step += 6) {
    const s = samples[(item.index + step + count) % count];
    const x = s.x + s.nx * item.side * (HALF_WIDTH + 17);
    const y = s.y + s.ny * item.side * (HALF_WIDTH + 17);
    for (let stack = 0; stack < 2; stack += 1) {
      ctx.fillStyle = stack === 0 ? '#26221f' : '#f5efe2';
      ctx.beginPath();
      ctx.arc(x, y, 6.4 - stack * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c8401f';
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGrandstand(ctx, track) {
  const g = track.grandstand;
  ctx.save();
  ctx.translate(g.x + g.width / 2, g.y + g.height / 2);
  ctx.rotate(g.angle);
  ctx.fillStyle = 'rgba(90,40,15,0.22)';
  ctx.fillRect(-g.width / 2 + 8, -g.height / 2 + 10, g.width, g.height);
  ctx.fillStyle = '#8d8578';
  ctx.fillRect(-g.width / 2, -g.height / 2, g.width, g.height);
  const next = makeRandom(777);
  const rows = 5;
  for (let r = 0; r < rows; r += 1) {
    ctx.fillStyle = r % 2 ? '#7c7466' : '#968d7d';
    ctx.fillRect(-g.width / 2 + 10, -g.height / 2 + 8 + r * 13, g.width - 20, 9);
    for (let x = -g.width / 2 + 16; x < g.width / 2 - 14; x += 9) {
      const colours = ['#e33f2e', '#2e7fe3', '#ffd23e', '#f2f2f2', '#37b24d', '#ff922b'];
      ctx.fillStyle = colours[Math.floor(next() * colours.length)];
      ctx.fillRect(x, -g.height / 2 + 9 + r * 13, 4.6, 6.4);
    }
  }
  ctx.fillStyle = '#6e2a12';
  ctx.fillRect(-g.width / 2 - 6, -g.height / 2 - 12, g.width + 12, 10);
  ctx.fillStyle = '#f5efe2';
  ctx.font = 'bold 12.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(track.circuit.id === 'dustline' ? 'D U S T L I N E   C A N Y O N' : track.circuit.name.split('').join(' '), 0, -g.height / 2 - 2.5);
  ctx.restore();
  if (track.circuit.night) drawFloodlights(ctx, track);
}

/** Floodlight pylons wash the start straight after dark. */
function drawFloodlights(ctx, track) {
  const g = track.grandstand;
  ctx.save();
  for (const fx of [g.x + 30, g.x + g.width - 30]) {
    ctx.fillStyle = '#3a3644';
    ctx.fillRect(fx - 3, g.y - 64, 6, 64);
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 3; i += 1) ctx.fillRect(fx - 11 + i * 9, g.y - 72, 7, 7);
    const grad = ctx.createRadialGradient(fx, g.y - 60, 8, fx, g.y - 60, 190);
    grad.addColorStop(0, 'rgba(255,230,160,0.20)');
    grad.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, g.y - 60, 190, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The pit apron between the grandstand and the road: asphalt and tents. */
function drawPitApron(ctx, track) {
  const g = track.grandstand;
  ctx.save();
  ctx.fillStyle = P.asphaltEdge;
  ctx.fillRect(g.x - 10, g.y - 84, g.width + 20, 76);
  ctx.fillStyle = 'rgba(245,239,226,0.5)';
  ctx.fillRect(g.x - 10, g.y - 84, g.width + 20, 3);
  const tents = ['#e33f2e', '#f5efe2', '#2e7fe3'];
  tents.forEach((colour, i) => {
    const tx = g.x + 60 + i * ((g.width - 120) / 2);
    const ty = g.y - 46;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(tx - 27, ty + 14);
    ctx.lineTo(tx, ty - 16);
    ctx.lineTo(tx + 27, ty + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(30,20,12,0.55)';
    ctx.fillRect(tx - 12, ty + 4, 24, 14);
  });
  ctx.restore();
}

function drawScatter(ctx, track) {
  for (const d of track.decorations) {
    if (d.kind === 'mesa') continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.turn);
    if (d.kind === 'cactus') {
      ctx.fillStyle = P.cactus;
      ctx.beginPath();
      ctx.ellipse(0, 0, d.r * 0.42, d.r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-d.r * 0.72, -d.r * 0.2, d.r * 0.26, d.r * 0.55, 0.4, 0, Math.PI * 2);
      ctx.ellipse(d.r * 0.72, d.r * 0.14, d.r * 0.26, d.r * 0.48, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(-d.r * 0.14, -d.r * 0.3, d.r * 0.12, d.r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'scrub') {
      ctx.fillStyle = P.scrub;
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.arc(Math.cos(i * 2.4) * d.r * 0.4, Math.sin(i * 2.4) * d.r * 0.4, d.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#9c6b4a';
      blob(ctx, d.r, d.r * 0.74, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,235,200,0.25)';
      blob(ctx, d.r * 0.55, d.r * 0.4, 6);
      ctx.fill();
    }
    ctx.restore();
  }
}
