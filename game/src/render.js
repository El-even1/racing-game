// Rendering. The canyon itself — sand, river, asphalt, kerbs, bridges,
// mesas, cacti, the grandstand — never changes during a race, so it is drawn
// once to an offscreen canvas and blitted each frame under the camera. Skid
// marks, dust, boost flames and the cars are drawn live on top.

import { PALETTE, VIEW } from './config.js';
import { GRANDSTAND, HALF_WIDTH } from './track.js';
import { drawCar, forwardSpeed } from './car.js';
import { makeRandom, range } from './random.js';

export const WORLD = { width: 3000, height: 2000 };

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
  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.save();
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(staticLayer, 0, 0);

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
  // Nitro flames.
  for (const car of race.cars) {
    if (!car.boosting) continue;
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);
    const flick = 14 + Math.random() * 10;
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
  const order = [...race.cars].sort((a, b) => a.y - b.y);
  for (const car of order) drawCar(ctx, car, car === race.player);
  ctx.restore();

  // A warm vignette to seat the frame.
  const grad = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42, VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95);
  grad.addColorStop(0, 'rgba(60,20,0,0)');
  grad.addColorStop(1, 'rgba(60,20,0,0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  void forwardSpeed;
}

// ---- the static canyon layer ------------------------------------------------

export function renderStaticLayer(track) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');
  const next = makeRandom(4242);

  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // Broad tonal patches and speckle, so the sand is not a flat fill.
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = next() < 0.5 ? 'rgba(207,148,80,0.16)' : 'rgba(240,190,120,0.14)';
    ctx.beginPath();
    ctx.ellipse(range(next, 0, WORLD.width), range(next, 0, WORLD.height), range(next, 60, 260), range(next, 40, 150), range(next, 0, 3), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 5200; i += 1) {
    ctx.fillStyle = next() < 0.5 ? 'rgba(160,105,55,0.25)' : 'rgba(250,215,160,0.22)';
    ctx.fillRect(range(next, 0, WORLD.width), range(next, 0, WORLD.height), 2.6, 2.6);
  }

  drawRiver(ctx, track);
  drawMesas(ctx, track);
  drawRoad(ctx, track);
  drawGrandstand(ctx);
  drawScatter(ctx, track);
  return canvas;
}

function pathOf(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
}

function drawRiver(ctx, track) {
  const pts = track.river.map(([x, y]) => ({ x, y }));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#c99a5b';
  ctx.lineWidth = 150;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.riverDeep;
  ctx.lineWidth = 118;
  pathOf(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.river;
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
  for (const d of track.decorations) {
    if (d.kind !== 'mesa') continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.turn);
    ctx.fillStyle = 'rgba(90,40,15,0.25)';
    blob(ctx, d.r * 1.12, d.r * 0.78, 7);
    ctx.fill();
    ctx.translate(-6, -10);
    ctx.fillStyle = d.shade < 0.5 ? PALETTE.rockDark : PALETTE.rock;
    blob(ctx, d.r, d.r * 0.7, 7);
    ctx.fill();
    ctx.fillStyle = PALETTE.rockLight;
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

function drawRoad(ctx, track) {
  const samples = track.samples;
  const closed = (draw) => {
    ctx.beginPath();
    samples.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.closePath();
    draw();
  };
  ctx.lineJoin = 'round';
  // Kerbs: alternating terracotta and cream segments under the asphalt edge.
  const segment = 9;
  for (let i = 0; i < samples.length; i += segment) {
    ctx.strokeStyle = Math.floor(i / segment) % 2 === 0 ? PALETTE.kerbB : PALETTE.kerbA;
    ctx.lineWidth = HALF_WIDTH * 2 + 15;
    ctx.beginPath();
    for (let j = 0; j <= segment; j += 1) {
      const s = samples[(i + j) % samples.length];
      if (j === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
  }
  // Asphalt.
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = HALF_WIDTH * 2;
  closed(() => ctx.stroke());
  // Worn racing line sheen.
  ctx.strokeStyle = 'rgba(255,240,210,0.05)';
  ctx.lineWidth = HALF_WIDTH * 1.1;
  closed(() => ctx.stroke());
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(245,239,226,0.75)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    samples.forEach((s, i) => {
      const x = s.x + s.nx * side * (HALF_WIDTH - 5);
      const y = s.y + s.ny * side * (HALF_WIDTH - 5);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  drawBridges(ctx, track);
  drawStartLine(ctx, track);
  drawGantry(ctx, track);
}

function drawBridges(ctx, track) {
  const samples = track.samples;
  let run = [];
  const flush = () => {
    if (run.length < 2) { run = []; return; }
    for (const s of run) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = PALETTE.bridge;
      ctx.fillRect(-7, -HALF_WIDTH - 7, 14, (HALF_WIDTH + 7) * 2);
      ctx.fillStyle = PALETTE.bridgeDark;
      ctx.fillRect(-7, -HALF_WIDTH - 7, 14, 5);
      ctx.fillRect(-7, HALF_WIDTH + 2, 14, 5);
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
  const s = track.samples[6];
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

function drawGrandstand(ctx) {
  const g = GRANDSTAND;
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
  ctx.fillText('D U S T L I N E   C A N Y O N', 0, -g.height / 2 - 2.5);
  ctx.restore();
}

function drawScatter(ctx, track) {
  for (const d of track.decorations) {
    if (d.kind === 'mesa') continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.turn);
    if (d.kind === 'cactus') {
      ctx.fillStyle = PALETTE.cactus;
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
      ctx.fillStyle = PALETTE.scrub;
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
