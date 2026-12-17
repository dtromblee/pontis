/**
 * Original synthesized feedback sounds (WebAudio, no samples): a soft two-note
 * chime for correct, a muted low knock for wrong, an arpeggio for a finished
 * lesson and a brighter fanfare for a crown. Short, quiet, never nagging.
 */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSfxEnabled(on: boolean): void {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, opts: { type?: OscillatorType; gain?: number; bend?: number } = {}) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (opts.bend) o.frequency.exponentialRampToValueAtTime(freq * opts.bend, c.currentTime + start + dur);
  const peak = opts.gain ?? 0.12;
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(peak, c.currentTime + start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.02);
}

/** marimba-ish: a sine plus a quiet octave partial */
function mallet(c: AudioContext, freq: number, start: number, dur = 0.35, gain = 0.11) {
  tone(c, freq, start, dur, { gain });
  tone(c, freq * 4, start, dur * 0.25, { gain: gain * 0.18 });
}

export const sfx = {
  correct() {
    const c = ac(); if (!c) return;
    mallet(c, 659.25, 0); // E5
    mallet(c, 987.77, 0.09, 0.45); // B5
  },
  typo() {
    const c = ac(); if (!c) return;
    mallet(c, 659.25, 0, 0.3, 0.08);
    mallet(c, 830.61, 0.1, 0.35, 0.08);
  },
  wrong() {
    const c = ac(); if (!c) return;
    tone(c, 196, 0, 0.22, { type: 'triangle', gain: 0.1, bend: 0.8 });
    tone(c, 146.83, 0.11, 0.28, { type: 'triangle', gain: 0.08, bend: 0.85 });
  },
  tap() {
    const c = ac(); if (!c) return;
    tone(c, 1320, 0, 0.05, { gain: 0.03 });
  },
  complete() {
    const c = ac(); if (!c) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => mallet(c, f, i * 0.1, 0.5, 0.1));
  },
  crown() {
    const c = ac(); if (!c) return;
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => mallet(c, f, i * 0.08, 0.6, 0.09));
    tone(c, 2349.3, 0.45, 0.6, { gain: 0.025 });
  }
};

export function buzz(pattern: number | number[]): void {
  if (enabled && 'vibrate' in navigator) navigator.vibrate(pattern);
}
