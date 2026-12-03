// DUSTLINE GP — boot and the page loop. Owns the canvas, the fixed-step
// accumulator, the phase changes the player asks for (start, restart, pause)
// and the per-frame drawing; the race, the rendering and the HUD live in
// their own modules.

import { STEP, VIEW } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { PHASE, createRace, startRace, stepRace } from './race.js';
import { createCamera, drawWorld, renderStaticLayer, updateCamera } from './render.js';
import { drawCountdown, drawHUD, drawResults, drawTitle } from './hud.js';
import { driveAI } from './ai.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;

const input = createInput(canvas);
const audio = createAudio();
const race = createRace(seed);
race.camera = createCamera();
race.attract = true;
const staticLayer = renderStaticLayer(race.track);

let bestTotal = 0;
let paused = false;

const PILOT = { name: 'PILOT', skill: 0.99, nerve: 0.95, line: 0 };
function playerControl(car, currentRace) {
  if (currentRace.attract) {
    driveAI(car, PILOT, currentRace.track, currentRace.cars, car.progress);
    return;
  }
  car.input.throttle = input.throttle;
  car.input.steer = input.steer;
  car.input.handbrake = input.handbrake;
  car.input.boost = input.boost;
}

function draw() {
  drawWorld(ctx, race, staticLayer);
  if (race.phase === PHASE.TITLE) {
    drawTitle(ctx, race, bestTotal);
  } else {
    drawHUD(ctx, race);
    if (race.phase === PHASE.COUNTDOWN || (race.phase === PHASE.RACING && race.phaseTime < 0.8)) drawCountdown(ctx, race);
    if (race.phase === PHASE.FINISHED) drawResults(ctx, race);
    if (paused) {
      ctx.fillStyle = 'rgba(24,10,2,0.45)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.fillStyle = '#fff8ea';
      ctx.font = "900 44px system-ui, 'Segoe UI', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
    }
  }
}

// Screenshot mode: stage one scene, draw it once, and say so.
if (params.has('shot')) {
  race.attract = false;
  stageShot(params.get('shot'), race);
  updateCamera(race.camera, race, 1);
  draw();
  window.__shotReady = true;
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    accumulator += elapsed;

    if (input.pausePressed) {
      input.pausePressed = false;
      if (race.phase === PHASE.RACING) paused = !paused;
    }
    if (input.startPressed) {
      input.startPressed = false;
      input.takeClick();
      audio.unlock();
      if (race.phase === PHASE.TITLE || race.phase === PHASE.FINISHED) {
        race.attract = false;
        paused = false;
        startRace(race);
      }
    }
    input.poll();
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (!paused) stepRace(race, STEP, playerControl, audio);
    }
    if (race.phase === PHASE.FINISHED && race.result && (bestTotal === 0 || race.result.totalTime < bestTotal)) {
      bestTotal = race.result.totalTime;
    }
    updateCamera(race.camera, race, elapsed);
    const player = race.player;
    audio.engine(Math.min(1, Math.abs(player.vx * Math.cos(player.angle) + player.vy * Math.sin(player.angle)) / player.topSpeed), player.drifting, race.phase === PHASE.RACING && !paused);
    draw();
  };
  requestAnimationFrame(frame);
}
