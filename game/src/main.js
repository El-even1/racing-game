// DUSTLINE GP — boot and the page loop.
//
// The game in one paragraph: a top-down canyon racer built on a fixed-step
// (60 Hz) deterministic simulation. Four circuits form the Sun-to-Dusk
// championship — Dustline Canyon at noon, Copper Mesa Switchbacks at
// sunset, Saltflat Nightfall at twilight with real headlight cones, and
// Monsoon Coast, a rain-soaked night finale where every car slides on the
// same reduced grip — raced as a four-round Grand Prix with F1-style
// points, or as single races. Four chassis in the garage trade speed,
// acceleration and grip. The signature mechanics are drift-to-charge nitro
// in three tiers (amber, blue, overdrive — with a snap of pace for
// gathering a long slide up cleanly) and the Dustline slipstream: ride a
// rival's wake for pace and charge. Your best lap on each circuit is kept
// as a ghost that replays against you from the next lap on. Rival drivers
// carry named archetypes (Apex Hunter, Late Braker, Drift King,
// Slipstreamer) across three difficulty levels. The broadcast HUD shows
// sector splits, live interval gaps, an arc tachometer with a six-gear
// readout, and the results screen is a podium with lap splits and race
// awards. All sound is procedural WebAudio; all randomness is seeded, so a
// seed always stages the same race — which is how the screenshots in
// shots.js are honest renders of real play.

import { CIRCUITS, DIFFICULTY, STEP, VIEW } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { PHASE, createRace, startRace, stepRace } from './race.js';
import { createCamera, drawWorld, renderStaticLayer, updateCamera } from './render.js';
import { drawCountdown, drawHUD, drawResults, drawTitle, titleHitTest } from './hud.js';
import { driveAI } from './ai.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7) || 7;

const input = createInput(canvas);
const audio = createAudio();

// The title-screen selection, and the meet it starts.
const selection = { carIndex: 0, circuitIndex: 0, mode: 'gp', difficulty: 1, focus: 'car' };
const FOCUS_ROWS = ['car', 'circuit', 'mode', 'difficulty'];
let meet = null;
let bestTotal = 0;
let paused = false;

let race = null;
let staticLayer = null;

/** (Re)build the race on a circuit and its static canyon layer. */
function loadRace(circuitIndex, attract, shotMeet = null) {
  race = createRace(seed, {
    circuit: circuitIndex,
    garage: selection.carIndex,
    meet: shotMeet ?? meet ?? { mode: selection.mode, round: 0, points: [0, 0, 0, 0, 0, 0, 0, 0], aiScale: DIFFICULTY[selection.difficulty].aiScale },
  });
  race.camera = createCamera();
  race.attract = attract;
  staticLayer = renderStaticLayer(race.track);
}

/** Circuit lengths for the title cards, measured once off the real tracks. */
const circuitLengths = CIRCUITS.map((circuit, i) => {
  const probe = createRace(seed, { circuit: i });
  return `${(probe.track.length * 3 / 1000).toFixed(1)} KM RACE`;
});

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

function titleUI() {
  return {
    carIndex: selection.carIndex,
    circuitIndex: selection.circuitIndex,
    mode: selection.mode,
    difficulty: selection.difficulty,
    focus: selection.focus,
    best: bestTotal,
    circuitLengths,
  };
}

function draw() {
  drawWorld(ctx, race, staticLayer);
  if (race.phase === PHASE.TITLE) {
    drawTitle(ctx, race, titleUI());
  } else if (race.phase === PHASE.FINISHED) {
    // The results screen stands alone: no live HUD underneath it.
    drawResults(ctx, race);
  } else {
    drawHUD(ctx, race);
    if (race.phase === PHASE.COUNTDOWN || (race.phase === PHASE.RACING && race.phaseTime < 0.8)) drawCountdown(ctx, race);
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

/** Start the meet the title screen describes, on its first circuit. */
function startMeet() {
  meet = {
    mode: selection.mode,
    round: 0,
    points: [0, 0, 0, 0, 0, 0, 0, 0],
    aiScale: DIFFICULTY[selection.difficulty].aiScale,
  };
  loadRace(selection.mode === 'gp' ? 0 : selection.circuitIndex, false);
  paused = false;
  startRace(race);
}

/** After a finish: the next championship round, or back to the garage. */
function advanceFromResults() {
  if (meet && meet.mode === 'gp' && meet.round < CIRCUITS.length - 1) {
    meet.round += 1;
    loadRace(meet.round, false);
    paused = false;
    startRace(race);
    return;
  }
  meet = null;
  loadRace(selection.circuitIndex, true);
}

// Title-screen keyboard navigation: arrows move the focus and the choice,
// tracked as fresh key presses against last frame's held set.
let prevKeys = new Set();
function handleTitleKeys() {
  const fresh = (code) => input.keys.has(code) && !prevKeys.has(code);
  const row = FOCUS_ROWS.indexOf(selection.focus);
  if (fresh('ArrowUp')) selection.focus = FOCUS_ROWS[(row + FOCUS_ROWS.length - 1) % FOCUS_ROWS.length];
  if (fresh('ArrowDown')) selection.focus = FOCUS_ROWS[(row + 1) % FOCUS_ROWS.length];
  const dir = (fresh('ArrowRight') ? 1 : 0) - (fresh('ArrowLeft') ? 1 : 0);
  if (dir !== 0) {
    if (selection.focus === 'car') {
      selection.carIndex = (selection.carIndex + dir + 4) % 4;
      loadRace(race.circuitIndex, true); // the garage pick re-skins the demo car
    } else if (selection.focus === 'circuit') {
      selection.circuitIndex = (selection.circuitIndex + dir + CIRCUITS.length) % CIRCUITS.length;
      loadRace(selection.circuitIndex, true);
    } else if (selection.focus === 'mode') {
      selection.mode = selection.mode === 'gp' ? 'single' : 'gp';
    } else if (selection.focus === 'difficulty') {
      selection.difficulty = (selection.difficulty + dir + 3) % 3;
    }
  }
  prevKeys = new Set(input.keys);
}

function handleTitleClick() {
  const click = input.takeClick();
  if (!click) return;
  const hit = titleHitTest(click.x, click.y);
  if (!hit) return;
  if (hit.type === 'start') {
    input.enterPressed = true;
    return;
  }
  selection.focus = hit.type;
  if (hit.type === 'car' && hit.index !== selection.carIndex) {
    selection.carIndex = hit.index;
    loadRace(race.circuitIndex, true);
  } else if (hit.type === 'circuit' && hit.index !== selection.circuitIndex) {
    selection.circuitIndex = hit.index;
    loadRace(selection.circuitIndex, true);
  } else if (hit.type === 'mode') {
    selection.mode = hit.index === 0 ? 'gp' : 'single';
  } else if (hit.type === 'difficulty') {
    selection.difficulty = hit.index;
  }
}

// Screenshot mode: stage one scene, draw it once, and say so.
if (params.has('shot')) {
  const scene = params.get('shot');
  const circuitFor = { race: 3, drift: 2, title: 0, finish: 3 };
  // The finish still is the championship's last round: three rounds are
  // already in the book, so the podium carries the full four-round table.
  const gpMeet = scene === 'finish'
    ? { mode: 'gp', round: 3, points: [21, 17, 14, 11, 9, 6, 4, 2], aiScale: 1 }
    : { mode: 'gp', round: 0, points: [0, 0, 0, 0, 0, 0, 0, 0], aiScale: 1 };
  loadRace(circuitFor[scene] ?? 0, false, gpMeet);
  race.attract = false;
  stageShot(scene, race);
  updateCamera(race.camera, race, 1);
  draw();
  window.__shotReady = true;
} else {
  loadRace(0, true);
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
    if (race.phase === PHASE.TITLE) {
      handleTitleClick();
      handleTitleKeys();
      if (input.enterPressed) {
        input.enterPressed = false;
        input.startPressed = false;
        audio.unlock();
        startMeet();
      }
    } else if (input.startPressed) {
      input.startPressed = false;
      input.enterPressed = false;
      input.takeClick();
      audio.unlock();
      if (race.phase === PHASE.FINISHED) advanceFromResults();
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
    audio.engine(
      Math.min(1, Math.abs(player.vx * Math.cos(player.angle) + player.vy * Math.sin(player.angle)) / player.topSpeed),
      player.drifting,
      race.phase === PHASE.RACING && !paused,
      player.boosting,
      player.offTrack,
    );
    draw();
  };
  requestAnimationFrame(frame);
}
