// All sound is synthesised with WebAudio — no audio files. A two-oscillator
// engine note follows the player's speed through a simulated six-speed
// gearbox (each upshift drops the pitch for a beat before it climbs again),
// a filtered noise band screeches while a car drifts, a second noise chain
// is the nitro whoosh at full boost and the gravel rumble off-track, and
// short beeps and chimes mark the countdown, the lights, each lap, a gained
// place, a perfect launch, a collision and the finish. The context is
// created on the first user gesture, as browsers require; before that every
// call is a no-op.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let driftNode = null;
  let driftGain = null;
  let rushFilter = null;
  let rushGain = null;
  let master = null;
  let lastGear = 1;
  let dipUntil = 0;

  function noiseBuffer() {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc2 = ctx.createOscillator();
    engineGain = ctx.createGain();
    engineOsc.type = 'sawtooth';
    engineOsc2.type = 'square';
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 640;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();

    // Drift screech: band-passed noise that follows the slide.
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer();
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 880;
    band.Q.value = 2.4;
    driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    noise.connect(band);
    band.connect(driftGain);
    driftGain.connect(master);
    noise.start();
    driftNode = band;

    // The rush chain: one noise source, retuned per frame — a high wind
    // swell while the nitro burns, a low crackle over gravel.
    const rush = ctx.createBufferSource();
    rush.buffer = noiseBuffer();
    rush.loop = true;
    rush.playbackRate.value = 0.7;
    rushFilter = ctx.createBiquadFilter();
    rushFilter.type = 'bandpass';
    rushFilter.frequency.value = 300;
    rushFilter.Q.value = 0.9;
    rushGain = ctx.createGain();
    rushGain.gain.value = 0;
    rush.connect(rushFilter);
    rushFilter.connect(rushGain);
    rushGain.connect(master);
    rush.start();
    return true;
  }

  function beep(freq, seconds, type = 'square', volume = 0.16, when = 0) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    /** Call every frame while racing: speed 0..1 and the car's state. */
    engine(speedRatio, drifting, running, boosting = false, offTrack = false) {
      if (!ctx || !engineOsc) return;
      const now = ctx.currentTime;
      const target = running ? 0.05 + speedRatio * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, now, 0.09);
      // Six gears: the note climbs inside a gear, then the upshift knocks
      // it down a fifth for a beat before it climbs again.
      const gear = 1 + Math.min(5, Math.floor(speedRatio * 6));
      if (gear > lastGear && running) dipUntil = now + 0.09;
      lastGear = gear;
      const inGear = (speedRatio * 6) % 1;
      let rpm = 52 + ((gear - 1) * 0.62 + inGear * 0.55) * 62;
      if (now < dipUntil) rpm *= 0.82;
      engineOsc.frequency.setTargetAtTime(rpm, now, 0.05);
      engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 1.5, now, 0.05);
      driftGain.gain.setTargetAtTime(drifting && running ? 0.055 : 0, now, 0.07);
      if (driftNode) driftNode.frequency.setTargetAtTime(760 + speedRatio * 480, now, 0.1);
      // Nitro whoosh outranks gravel rumble on the shared noise chain.
      if (boosting && running) {
        rushFilter.frequency.setTargetAtTime(950, now, 0.08);
        rushGain.gain.setTargetAtTime(0.06, now, 0.08);
      } else if (offTrack && running) {
        rushFilter.frequency.setTargetAtTime(240, now, 0.08);
        rushGain.gain.setTargetAtTime(0.055, now, 0.08);
      } else {
        rushGain.gain.setTargetAtTime(0, now, 0.1);
      }
    },
    countBeep(final) {
      beep(final ? 784 : 392, final ? 0.34 : 0.14, 'square', 0.15);
    },
    lapChime() {
      beep(659, 0.11, 'triangle', 0.17);
      beep(988, 0.2, 'triangle', 0.17, 0.1);
    },
    finishFanfare() {
      beep(523, 0.13, 'triangle', 0.18);
      beep(659, 0.13, 'triangle', 0.18, 0.12);
      beep(784, 0.13, 'triangle', 0.18, 0.24);
      beep(1047, 0.34, 'triangle', 0.2, 0.36);
    },
    /** A place gained: two bright notes, up a fifth. */
    overtake() {
      beep(880, 0.07, 'triangle', 0.12);
      beep(1318, 0.13, 'triangle', 0.12, 0.06);
    },
    /** The launch was perfect: a short green-light chirp. */
    perfect() {
      beep(784, 0.09, 'square', 0.13);
      beep(1175, 0.17, 'square', 0.13, 0.07);
    },
    /** Bodywork met bodywork; strength 0..1 scales the hit. */
    thud(strength = 1) {
      beep(74, 0.1, 'sine', 0.08 + 0.18 * Math.max(0, Math.min(1, strength)));
    },
  };
}
