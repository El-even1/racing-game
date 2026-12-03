// Everything drawn over the world: the race HUD (lap counter, speed readout,
// position, timing tower, nitro gauge, minimap), the countdown lights, the
// centre messages, and the title and results screens. Plain canvas text and
// panels, kept to the edges so the interface stays off the road.

import { RACE, VIEW } from './config.js';
import { PHASE, formatTime, playerPlace, standings } from './race.js';
import { forwardSpeed } from './car.js';

const INK = '#fff8ea';
const DIM = 'rgba(255,248,234,0.72)';
const PANEL = 'rgba(24,16,10,0.62)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function label(ctx, text, x, y, size, colour = DIM, align = 'left', weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

/** The minimap's track outline, computed once from the samples. */
function minimapPoints(track) {
  if (track.minimap) return track.minimap;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const w = 196;
  const h = 128;
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  track.minimap = {
    w, h,
    points: track.samples.filter((_, i) => i % 6 === 0).map((s) => [(s.x - minX) * scale + (w - (maxX - minX) * scale) / 2, (s.y - minY) * scale + (h - (maxY - minY) * scale) / 2]),
    toMap: (x, y) => [(x - minX) * scale + (w - (maxX - minX) * scale) / 2, (y - minY) * scale + (h - (maxY - minY) * scale) / 2],
  };
  return track.minimap;
}

export function drawMinimap(ctx, race, x, y) {
  const map = minimapPoints(race.track);
  panel(ctx, x - 8, y - 8, map.w + 16, map.h + 16);
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(255,248,234,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  map.points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    const [px, py] = map.toMap(car.x, car.y);
    ctx.fillStyle = car === race.player ? '#ffffff' : car.paint;
    ctx.beginPath();
    ctx.arc(px, py, car === race.player ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (car === race.player) {
      ctx.strokeStyle = '#e33f2e';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTower(ctx, race, x, y) {
  const order = standings(race);
  panel(ctx, x, y, 168, 32 + order.length * 21);
  label(ctx, 'STANDINGS', x + 12, y + 20, 11.5, DIM);
  order.forEach((car, i) => {
    const rowY = y + 34 + i * 21;
    if (car === race.player) {
      ctx.fillStyle = 'rgba(227,63,46,0.55)';
      ctx.fillRect(x + 5, rowY - 12, 158, 18);
    }
    ctx.fillStyle = car.paint;
    ctx.fillRect(x + 12, rowY - 9, 10, 10);
    label(ctx, `${i + 1}  ${car.name}`, x + 28, rowY + 2, 13, car === race.player ? '#ffffff' : DIM);
    const gap = car === race.player ? '' : (car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap + 1, RACE.laps)}`);
    label(ctx, gap, x + 158, rowY + 2, 10.5, DIM, 'right', 600);
  });
}

export function drawHUD(ctx, race) {
  const player = race.player;
  // Lap counter and timing, top-left.
  panel(ctx, 16, 16, 196, 96);
  label(ctx, 'LAP', 30, 44, 13);
  label(ctx, `${Math.min(player.lap + 1, RACE.laps)} / ${RACE.laps}`, 78, 46, 30, INK, 'left', 800);
  label(ctx, `TIME  ${formatTime(race.raceTime)}`, 30, 72, 14.5, INK, 'left', 600);
  label(ctx, `BEST  ${formatTime(player.bestLap)}`, 30, 94, 12.5, DIM, 'left', 600);
  drawTower(ctx, race, 16, 124);

  // Position, top-right, with the minimap beneath it.
  panel(ctx, VIEW.width - 148, 16, 132, 74);
  label(ctx, 'POS', VIEW.width - 134, 42, 13);
  label(ctx, `${playerPlace(race)} / ${race.cars.length}`, VIEW.width - 92, 46, 30, INK, 'left', 800);
  drawMinimap(ctx, race, VIEW.width - 228, 108);

  // Speed readout and nitro, bottom-right.
  const kmh = Math.round(Math.abs(forwardSpeed(player)) * RACE.kmhPerUnit);
  panel(ctx, VIEW.width - 232, VIEW.height - 118, 216, 102);
  label(ctx, `${kmh}`, VIEW.width - 84, VIEW.height - 58, 50, INK, 'right', 800);
  label(ctx, 'km/h', VIEW.width - 76, VIEW.height - 58, 15, DIM, 'left', 700);
  label(ctx, player.boost > 0.25 ? 'NITRO — SHIFT' : 'NITRO — DRIFT TO FILL', VIEW.width - 218, VIEW.height - 44, 10.5, DIM);
  ctx.fillStyle = 'rgba(255,248,234,0.25)';
  ctx.fillRect(VIEW.width - 218, VIEW.height - 36, 188, 9);
  ctx.fillStyle = player.boost > 0.98 ? '#ffd23e' : '#ff922b';
  ctx.fillRect(VIEW.width - 218, VIEW.height - 36, 188 * player.boost, 9);

  // Off-track and drift notes, bottom-left.
  if (player.offTrack && race.phase === PHASE.RACING) label(ctx, 'OFF TRACK — SAND IS SLOW', 20, VIEW.height - 22, 14, '#ffd23e', 'left', 800);
  else if (player.drifting && race.phase === PHASE.RACING) label(ctx, 'DRIFTING… NITRO CHARGING', 20, VIEW.height - 22, 14, '#ffd23e', 'left', 800);

  // Centre message (FINAL LAP, LAP 2…).
  if (race.messageTime > 0 && race.message) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.messageTime / 0.5);
    label(ctx, race.message, VIEW.width / 2, 120, 44, '#ffd23e', 'center', 900);
    ctx.restore();
  }
}

export function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdownLeft);
  const lights = RACE.countdownSeconds - n; // 0..3 lit
  panel(ctx, VIEW.width / 2 - 110, 84, 220, 74, 16);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < lights ? '#ff3b30' : 'rgba(255,248,234,0.18)';
    ctx.beginPath();
    ctx.arc(VIEW.width / 2 - 52 + i * 52, 121, 19, 0, Math.PI * 2);
    ctx.fill();
  }
  if (race.phase === PHASE.RACING && race.phaseTime < 0.8) {
    label(ctx, 'GO!', VIEW.width / 2, 136, 54, '#69db7c', 'center', 900);
  }
}

export function drawTitle(ctx, race, best) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, 'rgba(30,10,0,0.52)');
  grad.addColorStop(0.55, 'rgba(30,10,0,0.30)');
  grad.addColorStop(1, 'rgba(30,10,0,0.66)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  label(ctx, 'DUSTLINE GP', VIEW.width / 2, 168, 92, '#ffd23e', 'center', 900);
  label(ctx, 'C A N Y O N   C I R C U I T', VIEW.width / 2, 208, 25, INK, 'center', 800);
  label(ctx, 'Three laps of red rock, river bridges and one hairpin that bites — against seven rivals.', VIEW.width / 2, 246, 17.5, DIM, 'center', 600);

  panel(ctx, VIEW.width / 2 - 268, 292, 536, 148, 14);
  const lines = [
    ['DRIVE', '↑ ↓ ← →  or  W A S D'],
    ['HANDBRAKE', 'SPACE — swing the tail out, fill the nitro'],
    ['NITRO', 'SHIFT — spend it on the straights'],
    ['PAUSE', 'P'],
  ];
  lines.forEach(([key, text], i) => {
    label(ctx, key, VIEW.width / 2 - 240, 330 + i * 30, 14.5, '#ffd23e', 'left', 800);
    label(ctx, text, VIEW.width / 2 - 108, 330 + i * 30, 15, INK, 'left', 600);
  });

  const blink = Math.floor(performance.now() / 480) % 2 === 0;
  if (blink) label(ctx, 'PRESS ENTER OR CLICK TO START', VIEW.width / 2, 512, 24, '#ffffff', 'center', 900);
  if (best > 0) label(ctx, `YOUR BEST TOTAL  ${formatTime(best)}`, VIEW.width / 2, 552, 15, DIM, 'center', 700);
  label(ctx, 'A demo race runs behind this screen — the field is already fighting.', VIEW.width / 2, VIEW.height - 26, 13, DIM, 'center', 600);
}

export function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(24,10,2,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const result = race.result;
  if (!result) return;
  const placeWord = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'][result.place - 1];
  label(ctx, `FINISH — ${placeWord}`, VIEW.width / 2, 118, 56, '#ffd23e', 'center', 900);
  label(ctx, `TOTAL ${formatTime(result.totalTime)}    ·    BEST LAP ${formatTime(result.bestLap)}`, VIEW.width / 2, 154, 18, INK, 'center', 700);

  panel(ctx, VIEW.width / 2 - 250, 184, 500, 30 + result.rows.length * 36, 14);
  result.rows.forEach((row, i) => {
    const y = 184 + 36 + i * 36;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(227,63,46,0.5)';
      ctx.fillRect(VIEW.width / 2 - 238, y - 22, 476, 29);
    }
    ctx.fillStyle = row.paint;
    ctx.fillRect(VIEW.width / 2 - 224, y - 16, 14, 14);
    label(ctx, `${i + 1}`, VIEW.width / 2 - 196, y, 17, INK, 'left', 800);
    label(ctx, row.name, VIEW.width / 2 - 162, y, 17, row.isPlayer ? '#ffffff' : INK, 'left', 700);
    label(ctx, row.finished ? formatTime(row.time) : `ON LAP ${row.lap}`, VIEW.width / 2 + 224, y, 15.5, DIM, 'right', 600);
  });
  const blink = Math.floor(performance.now() / 480) % 2 === 0;
  if (blink) label(ctx, 'PRESS ENTER OR CLICK TO RACE AGAIN', VIEW.width / 2, 184 + 66 + result.rows.length * 36, 20, '#ffffff', 'center', 900);
}
