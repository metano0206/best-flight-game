// audio.js — every sound is synthesised with WebAudio: a propeller
// engine whose pitch follows the throttle, wind that rises with speed,
// a chime for a ring flown clean, warnings, and the thud of arrival.
// No audio files, nothing to load.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    // Engine: two detuned saws through a lowpass, gain modest.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    engineOsc2.frequency.value = 55;
    engineOsc.detune.value = 4;
    audioNodes.engineOsc2 = engineOsc2;
    audioNodes.engineFilter = engineFilter;

    // Wind: looped noise buffer through a bandpass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    noise.start();
    return true;
  }
  const audioNodes = {};

  function tone(freq, at, dur, type = 'sine', vol = 0.16) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + at);
    gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur + 0.05);
  }

  return {
    unlock() {
      return ensureContext();
    },
    // Per-frame: engine note and wind from the state of flight.
    update(plane, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = 42 + plane.throttle * 68 + plane.speed * 0.22;
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
      if (audioNodes.engineOsc2) audioNodes.engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 3, t, 0.08);
      if (audioNodes.engineFilter) {
        audioNodes.engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 620, t, 0.1);
      }
      const target = muted || !flying ? 0 : 0.05 + plane.throttle * 0.035;
      engineGain.gain.setTargetAtTime(target, t, 0.12);
      const wind = muted || !flying ? 0 : Math.min(0.14, plane.speed * 0.0013);
      windGain.gain.setTargetAtTime(wind, t, 0.15);
    },
    ring(perfect = false) {
      tone(880, 0, 0.22);
      tone(1318, 0.09, 0.3);
      if (perfect) tone(1760, 0.18, 0.36, 'sine', 0.13); // a PERFECT pass rings higher
    },
    warning() {
      tone(392, 0, 0.16, 'square', 0.07);
      tone(392, 0.22, 0.16, 'square', 0.07);
    },
    thud() {
      tone(74, 0, 0.35, 'sine', 0.3);
      tone(49, 0.02, 0.5, 'sine', 0.22);
    },
    jingle() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.34, 'triangle', 0.14));
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
