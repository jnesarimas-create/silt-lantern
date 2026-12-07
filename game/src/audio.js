// CLOCKWORK ATTIC — audio.js
// One job: every sound, synthesized live with WebAudio. No audio files:
// the game ships no network requests and no media, so all effects are
// oscillators and filtered noise built at runtime.

let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur, filterFreq, gain) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = filterFreq;
  f.Q.value = 1.2;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

// Named effects, one per game event. Each is short; nothing makes the
// player wait for a sound to finish.
export const sfx = {
  click() {
    tone(660, 0.07, 'triangle', 0.12);
  },
  pickup() {
    tone(523, 0.09, 'sine', 0.14);
    setTimeout(() => tone(784, 0.12, 'sine', 0.14), 70);
  },
  unlock() {
    tone(220, 0.16, 'square', 0.06, 330);
    noise(0.12, 900, 0.05);
  },
  lantern() {
    noise(0.7, 1200, 0.1);
    tone(392, 0.5, 'sine', 0.08, 523);
  },
  gate() {
    tone(90, 0.6, 'sawtooth', 0.07, 55);
    noise(0.4, 300, 0.06);
  },
  bell() {
    tone(880, 1.1, 'sine', 0.16);
    tone(1318, 0.9, 'sine', 0.07);
    tone(587, 1.2, 'sine', 0.05);
  },
  horn() {
    tone(110, 1.4, 'triangle', 0.12, 98);
    tone(165, 1.4, 'triangle', 0.06, 147);
  },
  denied() {
    tone(180, 0.12, 'square', 0.05, 140);
  },
};
