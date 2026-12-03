// Everything drawn over the world: the broadcast race HUD (lap and sector
// timing, a timing tower with live intervals, position badge with gaps, an
// arc tachometer with gear readout and a segmented nitro gauge, the
// minimap, corner-ahead warnings), the countdown lights, the centre
// messages, the interactive garage title screen (car, circuit, mode and
// difficulty pickers over the attract race), and the podium results screen
// with lap splits, championship points and race awards. Plain canvas text
// and panels, kept to the edges so the interface stays off the road.

import { CIRCUITS, DIFFICULTY, GARAGE, RACE, VIEW } from './config.js';
import { PHASE, formatTime, playerPlace, standings } from './race.js';
import { bendAhead, circuitOutline } from './track.js';
import { drawCar, forwardSpeed } from './car.js';

const INK = '#fff8ea';
const DIM = 'rgba(255,248,234,0.72)';
const PANEL = 'rgba(24,16,10,0.62)';
const GOLD = '#ffd23e';
const TIER_COLOURS = ['#fff8ea', '#ffb03a', '#4dd8ff', '#ff4dd8'];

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

/** Seconds → the short form used in gaps and splits: 0:07.204 / +1.23. */
function shortTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

// ---- minimap -----------------------------------------------------------------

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
    points: track.samples.filter((_, i) => i % 12 === 0).map((s) => [(s.x - minX) * scale + (w - (maxX - minX) * scale) / 2, (s.y - minY) * scale + (h - (maxY - minY) * scale) / 2]),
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

// ---- the timing tower ----------------------------------------------------------

/** Time gap of `car` behind the leader, from distance and closing speed. */
function interval(leader, car) {
  if (car.finished) return formatTime(car.finishTime);
  if (car === leader) return 'LEADER';
  const gap = (leader.progress - car.progress) / Math.max(90, Math.abs(forwardSpeed(car)));
  return `+${gap.toFixed(2)}`;
}

function drawTower(ctx, race, x, y) {
  const order = standings(race);
  const leader = order[0];
  panel(ctx, x, y, 178, 32 + order.length * 21);
  label(ctx, 'STANDINGS', x + 12, y + 20, 11.5, DIM);
  label(ctx, 'INT', x + 166, y + 20, 11.5, DIM, 'right');
  order.forEach((car, i) => {
    const rowY = y + 34 + i * 21;
    if (car === race.player) {
      ctx.fillStyle = 'rgba(227,63,46,0.55)';
      ctx.fillRect(x + 5, rowY - 12, 168, 18);
    }
    ctx.fillStyle = car.paint;
    ctx.fillRect(x + 12, rowY - 9, 10, 10);
    label(ctx, `${i + 1}  ${car.name}`, x + 28, rowY + 2, 13, car === race.player ? '#ffffff' : DIM);
    label(ctx, interval(leader, car), x + 166, rowY + 2, 10.5, DIM, 'right', 600);
  });
}

// ---- the race HUD ----------------------------------------------------------------

function drawSectors(ctx, race, x, y) {
  const player = race.player;
  for (let i = 0; i < 3; i += 1) {
    const cx = x + i * 84;
    let text = '--:--.---';
    let colour = DIM;
    if (player.lapSectors[i] != null) {
      text = shortTime(player.lapSectors[i]);
      if (Math.abs(player.lapSectors[i] - race.bestSectors[i]) < 0.001) colour = '#e599f7';
      else if (player.bestSectors && Math.abs(player.lapSectors[i] - player.bestSectors[i]) < 0.001) colour = '#69db7c';
      else colour = '#ffd23e';
    } else if (player.sector === i && race.phase === PHASE.RACING) {
      text = shortTime(race.raceTime - player.sectorStart);
      colour = INK;
    }
    ctx.fillStyle = 'rgba(255,248,234,0.10)';
    ctx.beginPath();
    ctx.roundRect(cx, y, 78, 24, 6);
    ctx.fill();
    label(ctx, `S${i + 1}`, cx + 6, y + 16, 10.5, DIM, 'left', 800);
    label(ctx, text, cx + 24, y + 16, 10.5, colour, 'left', 700);
  }
}

function drawTachometer(ctx, race) {
  const player = race.player;
  const x0 = VIEW.width - 252;
  const y0 = VIEW.height - 152;
  panel(ctx, x0, y0, 236, 136);
  const cx = VIEW.width - 66;
  const cy = y0 + 66;
  const r = 44;
  const ratio = Math.min(1, Math.abs(forwardSpeed(player)) / (player.topSpeed * 1.32));
  // The arc: 135° of rest at the bottom, sweeping up and over.
  ctx.lineWidth = 5;
  for (let seg = 0; seg < 12; seg += 1) {
    const a0 = Math.PI * 0.75 + (seg / 12) * Math.PI * 1.5;
    const a1 = Math.PI * 0.75 + ((seg + 0.82) / 12) * Math.PI * 1.5;
    ctx.strokeStyle = seg / 12 <= ratio ? (seg >= 10 ? '#ff5040' : '#ffd23e') : 'rgba(255,248,234,0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1);
    ctx.stroke();
  }
  const needle = Math.PI * 0.75 + ratio * Math.PI * 1.5;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needle) * (r - 9), cy + Math.sin(needle) * (r - 9));
  ctx.stroke();
  const gear = 1 + Math.min(5, Math.floor(ratio * 6));
  label(ctx, `G${gear}`, cx, cy + 26, 17, INK, 'center', 900);
  const kmh = Math.round(Math.abs(forwardSpeed(player)) * RACE.kmhPerUnit);
  label(ctx, `${kmh}`, x0 + 16, y0 + 52, 40, INK, 'left', 800);
  label(ctx, 'km/h', x0 + 16, y0 + 74, 12.5, DIM, 'left', 700);
  // Segmented nitro gauge under the dial.
  label(ctx, player.boost > 0.98 ? 'BOOST READY' : 'NITRO', x0 + 16, y0 + 102, 10.5, player.boost > 0.98 && Math.floor(race.phaseTime * 2.4) % 2 === 0 ? GOLD : DIM, 'left', 800);
  for (let seg = 0; seg < 10; seg += 1) {
    ctx.fillStyle = player.boost * 10 > seg ? (seg >= 8 ? GOLD : '#ff922b') : 'rgba(255,248,234,0.16)';
    ctx.fillRect(x0 + 16 + seg * 20.6, y0 + 110, 16.5, 10);
  }
}

export function drawHUD(ctx, race) {
  const player = race.player;
  // Lap counter, timing and sector splits, top-left.
  panel(ctx, 16, 16, 262, 122);
  label(ctx, 'LAP', 30, 44, 13);
  label(ctx, `${Math.min(player.lap + 1, RACE.laps)} / ${RACE.laps}`, 78, 46, 30, INK, 'left', 800);
  label(ctx, race.circuit.badge, 264, 44, 12.5, GOLD, 'right', 800);
  label(ctx, `TIME  ${formatTime(race.raceTime)}`, 30, 72, 14.5, INK, 'left', 600);
  label(ctx, `BEST  ${formatTime(player.bestLap)}`, 30, 94, 12.5, DIM, 'left', 600);
  drawSectors(ctx, race, 28, 104);
  drawTower(ctx, race, 16, 150);

  // Position badge with the gaps fore and aft, top-right.
  const order = standings(race);
  const place = order.indexOf(player) + 1;
  panel(ctx, VIEW.width - 168, 16, 152, 96);
  label(ctx, 'POS', VIEW.width - 154, 42, 13);
  label(ctx, `P${place}`, VIEW.width - 108, 48, 32, INK, 'left', 800);
  label(ctx, `/ ${race.cars.length}`, VIEW.width - 40, 48, 15, DIM, 'right', 700);
  const aheadCar = place > 1 ? order[place - 2] : null;
  const behindCar = place < order.length ? order[place] : null;
  const gapText = (other, sign) => {
    if (!other) return '—';
    const gap = Math.abs(other.progress - player.progress) / Math.max(90, Math.abs(forwardSpeed(player)));
    return `${sign}${gap.toFixed(2)}`;
  };
  label(ctx, `▲ ${gapText(aheadCar, '-')}`, VIEW.width - 154, 76, 12, DIM, 'left', 700);
  label(ctx, `▼ ${gapText(behindCar, '+')}`, VIEW.width - 154, 98, 12, DIM, 'left', 700);
  drawMinimap(ctx, race, VIEW.width - 228, 128);

  drawTachometer(ctx, race);

  // Corner-ahead warning, top-centre: name the bend before it names you.
  if (race.phase === PHASE.RACING) {
    const ahead = bendAhead(race.track, player.sample, 68);
    if (ahead.bend > 0.52) {
      const text = `${ahead.turn > 0 ? '▶' : '◀'} ${ahead.bend > 0.8 ? 'HAIRPIN' : 'SHARP'} ${ahead.turn > 0 ? 'RIGHT' : 'LEFT'}`;
      panel(ctx, VIEW.width / 2 - 84, 16, 168, 34, 9);
      label(ctx, text, VIEW.width / 2, 39, 14.5, GOLD, 'center', 800);
    }
  }

  // Status line, bottom-left: what the car is doing right now.
  if (race.phase === PHASE.RACING) {
    if (player.offTrack) label(ctx, 'OFF TRACK — SAND IS SLOW', 20, VIEW.height - 22, 14, GOLD, 'left', 800);
    else if (player.drafting) label(ctx, 'SLIPSTREAM — +8% PACE, NITRO TRICKLING IN', 20, VIEW.height - 22, 14, '#a5d8ff', 'left', 800);
    else if (player.drifting) {
      const tier = player.driftTier;
      label(ctx, `DRIFT TIER ${tier} — CHARGE x${(1 + 0.3 * (tier - 1)).toFixed(1)}`, 20, VIEW.height - 22, 14, TIER_COLOURS[tier], 'left', 800);
    }
    else if (race.ghostNow) label(ctx, 'GHOST ON TRACK — YOUR BEST LAP RIDES WITH YOU', 20, VIEW.height - 22, 14, '#a5d8ff', 'left', 800);
  }

  // Centre message (FINAL LAP, LAP 2…).
  if (race.messageTime > 0 && race.message) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.messageTime / 0.5);
    label(ctx, race.message, VIEW.width / 2, 120, 44, GOLD, 'center', 900);
    ctx.restore();
  }
}

export function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdownLeft);
  const lights = RACE.countdownSeconds - n; // 0..3 lit
  panel(ctx, VIEW.width / 2 - 110, 84, 220, 96, 16);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < lights ? '#ff3b30' : 'rgba(255,248,234,0.18)';
    ctx.beginPath();
    ctx.arc(VIEW.width / 2 - 52 + i * 52, 121, 19, 0, Math.PI * 2);
    ctx.fill();
  }
  label(ctx, `${race.circuit.name} — ${race.circuit.badge}`, VIEW.width / 2, 168, 12.5, DIM, 'center', 800);
  if (race.phase === PHASE.RACING && race.phaseTime < 0.8) {
    label(ctx, 'GO!', VIEW.width / 2, 136, 54, '#69db7c', 'center', 900);
  }
}

// ---- the garage title screen ---------------------------------------------------
// One layout table drives both the drawing and the click hit-testing, so
// what the player sees is exactly what the mouse can press.

export const TITLE_LAYOUT = (() => {
  const cars = GARAGE.map((_, i) => ({ x: 136 + i * 256, y: 208, w: 240, h: 128 }));
  const circuits = CIRCUITS.map((_, i) => ({ x: 20 + i * 316, y: 452, w: 292, h: 106 }));
  const mode = [{ x: 380, y: 586, w: 250, h: 40 }, { x: 650, y: 586, w: 250, h: 40 }];
  const difficulty = DIFFICULTY.map((_, i) => ({ x: 470 + i * 118, y: 640, w: 106, h: 34 }));
  const start = { x: 480, y: 696, w: 320, h: 52 };
  return { cars, circuits, mode, difficulty, start };
})();

/** What a title-screen click at (x, y) presses, or null. */
export function titleHitTest(x, y) {
  const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const groups = [
    ['car', TITLE_LAYOUT.cars], ['circuit', TITLE_LAYOUT.circuits],
    ['mode', TITLE_LAYOUT.mode], ['difficulty', TITLE_LAYOUT.difficulty],
  ];
  for (const [type, rects] of groups) {
    const index = rects.findIndex(inside);
    if (index >= 0) return { type, index };
  }
  if (inside(TITLE_LAYOUT.start)) return { type: 'start', index: 0 };
  return null;
}

function stubCar(entry, body) {
  return {
    x: 0, y: 0, angle: -0.42, vx: 0, vy: 0, steer: 0.5, drifting: false, braking: false,
    paint: entry.paint, trim: entry.trim, body: body ?? entry.body,
  };
}

function statBar(ctx, x, y, w, name, value) {
  label(ctx, name, x, y + 11, 11, DIM, 'left', 800);
  ctx.fillStyle = 'rgba(255,248,234,0.16)';
  ctx.fillRect(x + 52, y, w - 52, 11);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x + 52, y, (w - 52) * Math.max(0, Math.min(1, value)), 11);
}

function focusMark(ctx, focus, group, x, y) {
  if (focus === group) label(ctx, '▸', x, y, 20, GOLD, 'left', 900);
}

export function drawTitle(ctx, race, ui) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, 'rgba(30,10,0,0.55)');
  grad.addColorStop(0.55, 'rgba(30,10,0,0.34)');
  grad.addColorStop(1, 'rgba(30,10,0,0.70)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  label(ctx, 'DUSTLINE GP', VIEW.width / 2, 108, 78, GOLD, 'center', 900);
  label(ctx, 'S U N - T O - D U S K   C H A M P I O N S H I P', VIEW.width / 2, 140, 21, INK, 'center', 800);
  label(ctx, 'Four circuits, four lights, one crown — noon canyon, sunset mesas, twilight salt, storm coast.', VIEW.width / 2, 168, 15.5, DIM, 'center', 600);

  // The garage: four chassis, one of them yours.
  focusMark(ctx, ui.focus, 'car', 104, 232);
  label(ctx, 'GARAGE', 136, 196, 13, DIM, 'left', 800);
  TITLE_LAYOUT.cars.forEach((rect, i) => {
    const entry = GARAGE[i];
    const selected = ui.carIndex === i;
    panel(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    if (selected) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(rect.x + rect.w / 2, rect.y + 52);
    ctx.scale(1.55, 1.55);
    drawCar(ctx, stubCar(entry), false);
    ctx.restore();
    label(ctx, entry.label, rect.x + rect.w / 2, rect.y + 104, 16, selected ? '#ffffff' : DIM, 'center', 800);
    label(ctx, entry.body.toUpperCase(), rect.x + rect.w / 2, rect.y + 121, 10.5, DIM, 'center', 700);
  });
  const pick = GARAGE[ui.carIndex];
  panel(ctx, 320, 348, 640, 56, 10);
  statBar(ctx, 344, 362, 176, 'SPD', pick.topSpeed / 320);
  statBar(ctx, 544, 362, 176, 'ACC', pick.accel / 240);
  statBar(ctx, 744, 362, 176, 'GRIP', pick.grip / 7.6);
  label(ctx, pick.blurb, VIEW.width / 2, 394, 12.5, DIM, 'center', 600);

  // The circuits: in a Grand Prix they are the route, rounds 1-2-3-4; in a
  // single race the highlighted card is the one you run.
  focusMark(ctx, ui.focus, 'circuit', 8, 476);
  label(ctx, ui.mode === 'gp' ? 'THE ROUTE' : 'CIRCUIT', 20, 440, 13, DIM, 'left', 800);
  TITLE_LAYOUT.circuits.forEach((rect, i) => {
    const circuit = CIRCUITS[i];
    const selected = ui.mode === 'gp' || ui.circuitIndex === i;
    panel(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    if (selected) {
      ctx.strokeStyle = ui.mode === 'gp' ? 'rgba(255,210,62,0.55)' : GOLD;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
    }
    drawCircuitThumb(ctx, circuit, rect.x + 12, rect.y + 15, 96, 76);
    label(ctx, circuit.name, rect.x + 118, rect.y + 38, 11, selected ? '#ffffff' : DIM, 'left', 800);
    label(ctx, circuit.badge, rect.x + 118, rect.y + 60, 11.5, GOLD, 'left', 800);
    label(ctx, ui.mode === 'gp' ? `ROUND ${i + 1} OF ${CIRCUITS.length}` : (ui.circuitLengths[i] ?? ''), rect.x + 118, rect.y + 82, 11, DIM, 'left', 600);
  });

  // Mode and difficulty pills.
  focusMark(ctx, ui.focus, 'mode', 348, 612);
  const modeNames = ['GRAND PRIX — 4 RACES', 'SINGLE RACE'];
  TITLE_LAYOUT.mode.forEach((rect, i) => {
    const value = i === 0 ? 'gp' : 'single';
    const selected = ui.mode === value;
    ctx.fillStyle = selected ? 'rgba(255,210,62,0.85)' : PANEL;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 20);
    ctx.fill();
    label(ctx, modeNames[i], rect.x + rect.w / 2, rect.y + 26, 13.5, selected ? '#241304' : DIM, 'center', 800);
  });
  TITLE_LAYOUT.difficulty.forEach((rect, i) => {
    const selected = ui.difficulty === i;
    ctx.fillStyle = selected ? 'rgba(255,210,62,0.85)' : PANEL;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 17);
    ctx.fill();
    label(ctx, DIFFICULTY[i].id, rect.x + rect.w / 2, rect.y + 22, 12.5, selected ? '#241304' : DIM, 'center', 800);
  });

  // The start button and the one-line controls footer.
  const start = TITLE_LAYOUT.start;
  ctx.fillStyle = '#e33f2e';
  ctx.beginPath();
  ctx.roundRect(start.x, start.y, start.w, start.h, 26);
  ctx.fill();
  label(ctx, 'START ENGINE', start.x + start.w / 2, start.y + 34, 19, '#ffffff', 'center', 900);
  if (ui.best > 0) label(ctx, `YOUR BEST TOTAL  ${formatTime(ui.best)}`, VIEW.width / 2, start.y + 76, 13.5, DIM, 'center', 700);
  label(ctx, '↑↓←→ OR CLICK TO CHOOSE  ·  ENTER TO START  ·  DRIVE WASD/ARROWS  ·  SPACE HANDBRAKE  ·  SHIFT NITRO  ·  P PAUSE', VIEW.width / 2, VIEW.height - 14, 12, DIM, 'center', 600);
}

/** A circuit's smoothed spline loop, shrunk into a card as its thumbnail. */
function drawCircuitThumb(ctx, circuit, x, y, w, h) {
  const outline = circuitOutline(circuit);
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of outline) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const scale = Math.min(w / (maxX - minX), h / (maxY - minY));
  const mapX = (px) => x + (px - minX) * scale + (w - (maxX - minX) * scale) / 2;
  const mapY = (py) => y + (py - minY) * scale + (h - (maxY - minY) * scale) / 2;
  ctx.strokeStyle = 'rgba(255,248,234,0.92)';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  outline.forEach((p, i) => {
    if (i === 0) ctx.moveTo(mapX(p.x), mapY(p.y)); else ctx.lineTo(mapX(p.x), mapY(p.y));
  });
  ctx.closePath();
  ctx.stroke();
  const start = outline[0];
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(mapX(start.x), mapY(start.y), 3.4, 0, Math.PI * 2);
  ctx.fill();
}

// ---- the podium results screen ---------------------------------------------------

export function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(24,10,2,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const result = race.result;
  if (!result) return;
  const isGP = race.meet.mode === 'gp';
  const placeWord = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'][result.place - 1];
  label(ctx, `FINISH — ${placeWord}`, VIEW.width / 2, 84, 50, GOLD, 'center', 900);
  label(ctx, `${race.circuit.name} — ${race.circuit.badge}${isGP ? `  ·  ROUND ${race.meet.round + 1} OF ${CIRCUITS.length}` : ''}  ·  TOTAL ${formatTime(result.totalTime)}  ·  BEST LAP ${formatTime(result.bestLap)}`, VIEW.width / 2, 116, 16, INK, 'center', 700);

  drawPodium(ctx, result);
  drawResultsTable(ctx, result, isGP);
  drawAwards(ctx, result);

  // The player's own lap splits, under the podium.
  if (result.lapTimes.length) {
    const laps = result.lapTimes.map((t, i) => `LAP ${i + 1}  ${formatTime(t)}`).join('      ');
    label(ctx, laps, 385, 668, 14.5, DIM, 'center', 700);
  }

  const blink = Math.floor(race.phaseTime * 1.6) % 2 === 0;
  let prompt = 'PRESS ENTER OR CLICK TO RACE AGAIN';
  if (isGP && race.meet.round < CIRCUITS.length - 1) prompt = `PRESS ENTER — NEXT ROUND: ${CIRCUITS[race.meet.round + 1].name}`;
  else if (isGP) prompt = `${result.champion[0].name} TAKES THE SUN-TO-DUSK CROWN — PRESS ENTER FOR THE TITLE SCREEN`;
  if (blink) label(ctx, prompt, VIEW.width / 2, 742, 17, '#ffffff', 'center', 900);
}

function drawPodium(ctx, result) {
  const baseY = 560;
  const steps = [
    { place: 2, x: 205, w: 150, h: 62 },
    { place: 1, x: 370, w: 160, h: 98 },
    { place: 3, x: 545, w: 150, h: 42 },
  ];
  for (const step of steps) {
    const row = result.rows[step.place - 1];
    if (!row) continue;
    const topY = baseY - step.h;
    // The car itself, parked on its step at a show angle.
    ctx.save();
    ctx.translate(step.x + step.w / 2, topY - 26);
    ctx.scale(1.5, 1.5);
    drawCar(ctx, stubCar(row, row.body), row.isPlayer);
    ctx.restore();
    ctx.fillStyle = step.place === 1 ? '#8a6d1f' : step.place === 2 ? '#6e6a63' : '#7a4a26';
    ctx.fillRect(step.x, topY, step.w, step.h);
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fillRect(step.x, topY, step.w, 5);
    label(ctx, `${step.place}`, step.x + step.w / 2, topY + 40, 30, '#fff8ea', 'center', 900);
    label(ctx, row.name, step.x + step.w / 2, topY - 62, 16, row.isPlayer ? '#ffffff' : INK, 'center', 800);
    label(ctx, step.place === 1 ? formatTime(row.time) : `+${row.gap.toFixed(2)}`, step.x + step.w / 2, baseY + 26, 13.5, DIM, 'center', 700);
  }
}

function drawResultsTable(ctx, result, isGP) {
  const x = 742;
  const y = 148;
  panel(ctx, x, y, 478, 34 + result.rows.length * 35, 14);
  label(ctx, 'RESULTS', x + 18, y + 23, 12, DIM, 'left', 800);
  label(ctx, 'GAP', x + 330, y + 23, 12, DIM, 'right', 800);
  label(ctx, 'PTS', x + 392, y + 23, 12, DIM, 'right', 800);
  if (isGP) label(ctx, 'TOTAL', x + 460, y + 23, 12, DIM, 'right', 800);
  result.rows.forEach((row, i) => {
    const rowY = y + 34 + 24 + i * 35;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(227,63,46,0.5)';
      ctx.fillRect(x + 8, rowY - 19, 462, 27);
    }
    ctx.fillStyle = row.paint;
    ctx.fillRect(x + 18, rowY - 13, 13, 13);
    label(ctx, `${i + 1}`, x + 44, rowY, 15.5, INK, 'left', 800);
    label(ctx, row.name, x + 72, rowY, 15.5, row.isPlayer ? '#ffffff' : INK, 'left', 700);
    label(ctx, i === 0 ? formatTime(row.time) : `+${row.gap.toFixed(2)}`, x + 330, rowY, 14, DIM, 'right', 600);
    label(ctx, `+${row.points}`, x + 392, rowY, 14, GOLD, 'right', 700);
    if (isGP) label(ctx, `${row.totalPoints}`, x + 460, rowY, 14, INK, 'right', 700);
  });
}

function drawAwards(ctx, result) {
  const x = 742;
  const y = 478;
  panel(ctx, x, y, 478, 118, 14);
  label(ctx, 'RACE AWARDS', x + 18, y + 24, 12, DIM, 'left', 800);
  const lines = [
    ['FASTEST LAP', `${result.awards.fastestLap.name} — ${formatTime(result.awards.fastestLap.time)}`],
    ['DRIFT KING', `${result.awards.driftKing.name} — ${result.awards.driftKing.seconds.toFixed(1)}s sideways`],
    ['TOP SPEED', `${result.awards.topSpeed.name} — ${result.awards.topSpeed.kmh} km/h`],
  ];
  lines.forEach(([name, text], i) => {
    label(ctx, name, x + 18, y + 52 + i * 26, 12.5, GOLD, 'left', 800);
    label(ctx, text, x + 138, y + 52 + i * 26, 13.5, INK, 'left', 600);
  });
}
