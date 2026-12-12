// audio.js — every sound is generated at runtime with WebAudio:
// lapping flood water, beacon chimes, wet footsteps, the gate's deep bell.
// No audio files, no network requests.

export function createTempleAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let ambienceStarted = false;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startWaterAmbience();
    return true;
  }

  function startWaterAmbience() {
    if (ambienceStarted || !ctx) return;
    ambienceStarted = true;
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 2.4;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.07;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    lfo.start();
  }

  function tone(freq, duration, type, volume, slideTo) {
    if (muted || !ensureContext()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst(duration, volume, filterFreq) {
    if (muted || !ensureContext()) return;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }

  return {
    unlock() { ensureContext(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() { return muted; },
    footstep(wet) {
      if (wet) noiseBurst(0.16, 0.20, 900);
      else noiseBurst(0.07, 0.07, 300);
    },
    bump() { tone(82, 0.12, "sine", 0.16, 55); },
    beaconChime() {
      tone(523.25, 0.7, "sine", 0.20);
      tone(783.99, 0.9, "sine", 0.16);
      tone(1046.5, 1.1, "triangle", 0.10);
    },
    relicSparkle() {
      tone(1174.7, 0.35, "triangle", 0.16);
      tone(1568, 0.5, "triangle", 0.12);
    },
    keyPickup() { tone(880, 0.3, "square", 0.06); tone(1318.5, 0.45, "square", 0.05); },
    gateBell() {
      tone(196, 1.6, "sine", 0.28);
      tone(392, 1.4, "sine", 0.16);
      tone(587.3, 1.2, "triangle", 0.10);
    },
    tideWarning() { tone(146.8, 0.5, "sawtooth", 0.05, 110); },
    drowned() { tone(220, 1.8, "sine", 0.22, 55); },
  };
}
