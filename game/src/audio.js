// audio.js — tiny WebAudio synth: engine hum pitched by speed, countdown
// beeps, boost whoosh, scrape noise and a finish jingle. No audio files;
// everything is oscillators and filtered noise. Starts on first gesture.

function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, dur, gainValue, type) {
    if (!ensure() || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue || 0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  function noise(dur, freqFrom, freqTo, gainValue) {
    if (!ensure() || muted) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqFrom, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(freqTo, ctx.currentTime + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (engineGain) engineGain.gain.value = 0;
    },
    engine(speed01, boosting) {
      if (!ctx || muted || !engineOsc) return;
      engineOsc.frequency.value = 55 + speed01 * 165 + (boosting ? 35 : 0);
      engineGain.gain.value = 0.035 + speed01 * 0.05;
    },
    countdown(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18, 0.14, 'square');
    },
    boost() {
      noise(0.5, 300, 2400, 0.16);
    },
    scrape() {
      noise(0.12, 1800, 900, 0.07);
    },
    lap() {
      beep(660, 0.12, 0.1, 'triangle');
      setTimeout(() => beep(990, 0.18, 0.1, 'triangle'), 110);
    },
    finish() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, 0.12, 'triangle'), i * 130));
    },
  };
}
