// All sound is synthesised with WebAudio — no audio files. A two-oscillator
// engine note follows the player's speed, a filtered noise band screeches
// while a car drifts, and short beeps and chimes mark the countdown, the
// lights and each lap. The context is created on the first user gesture, as
// browsers require; before that every call is a no-op.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let driftNode = null;
  let driftGain = null;
  let master = null;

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

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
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
    /** Call every frame while racing: speed 0..1, drifting, running. */
    engine(speedRatio, drifting, running) {
      if (!ctx || !engineOsc) return;
      const target = running ? 0.05 + speedRatio * 0.075 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.09);
      const rpm = 52 + speedRatio * 168;
      engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.06);
      engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 1.5, ctx.currentTime, 0.06);
      driftGain.gain.setTargetAtTime(drifting && running ? 0.055 : 0, ctx.currentTime, 0.07);
      if (driftNode) driftNode.frequency.setTargetAtTime(760 + speedRatio * 480, ctx.currentTime, 0.1);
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
    thud() {
      beep(74, 0.09, 'sine', 0.22);
    },
  };
}
