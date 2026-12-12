// Synthesised sound effects with WebAudio — no audio files, nothing to
// download. The context is created lazily on the first user gesture, as
// browsers require, and every effect is a few oscillators with envelopes.

let ctx = null;
let muted = false;

export function setMuted(value) {
  muted = value;
}
export const isMuted = () => muted;

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, { dur = 0.15, type = 'sine', gain = 0.12, slideTo = null, delay = 0 } = {}) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const EFFECTS = {
  step: () => tone(180 + Math.random() * 40, { dur: 0.05, type: 'triangle', gain: 0.03 }),
  bump: () => tone(90, { dur: 0.09, type: 'square', gain: 0.04 }),
  shard: () => { tone(880, { dur: 0.14, gain: 0.1 }); tone(1318, { dur: 0.2, gain: 0.08, delay: 0.06 }); },
  key: () => [659, 880, 1174].forEach((f, i) => tone(f, { dur: 0.18, type: 'triangle', gain: 0.11, delay: i * 0.09 })),
  locked: () => { tone(220, { dur: 0.12, type: 'square', gain: 0.05 }); tone(185, { dur: 0.16, type: 'square', gain: 0.05, delay: 0.1 }); },
  trap: () => tone(320, { dur: 0.25, type: 'sawtooth', gain: 0.07, slideTo: 90 }),
  hurt: () => tone(520, { dur: 0.3, type: 'sawtooth', gain: 0.09, slideTo: 140 }),
  dash: () => tone(300, { dur: 0.16, type: 'sine', gain: 0.06, slideTo: 720 }),
  click: () => tone(660, { dur: 0.06, type: 'triangle', gain: 0.06 }),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, { dur: 0.32, type: 'triangle', gain: 0.12, delay: i * 0.12 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, { dur: 0.34, type: 'triangle', gain: 0.1, delay: i * 0.16 })),
};

export function sfx(name) {
  if (muted) return;
  EFFECTS[name]?.();
}
