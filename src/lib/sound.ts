// All sounds are synthesized with WebAudio — no external audio files needed.
import type { UserSettings } from '../types';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}
/** Call from a click handler so later sounds are allowed to play. */
export function unlockAudio() {
  ac();
}

function tone(c: AudioContext, freq: number, start: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}

const ALARMS: Record<Exclude<UserSettings['alarmSound'], 'none'>, (c: AudioContext, t: number, v: number) => number> = {
  bell: (c, t, v) => { tone(c, 880, t, 1.4, v * 0.6); tone(c, 1320, t, 1.0, v * 0.25); tone(c, 1760, t, 0.6, v * 0.12); return 1.3; },
  digital: (c, t, v) => { for (let i = 0; i < 4; i++) tone(c, 2000, t + i * 0.12, 0.08, v * 0.35, 'square'); return 0.8; },
  kitchen: (c, t, v) => { for (let i = 0; i < 6; i++) tone(c, 3100, t + i * 0.09, 0.05, v * 0.25, 'triangle'); return 0.9; },
  bird: (c, t, v) => {
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator(); const g = c.createGain(); const s = t + i * 0.22;
      o.frequency.setValueAtTime(2400, s); o.frequency.exponentialRampToValueAtTime(4200, s + 0.12);
      g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(v * 0.3, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
      o.connect(g).connect(c.destination); o.start(s); o.stop(s + 0.2);
    }
    return 0.9;
  },
  wood: (c, t, v) => { tone(c, 420, t, 0.12, v * 0.8, 'triangle'); tone(c, 380, t + 0.18, 0.12, v * 0.8, 'triangle'); return 0.6; },
};

export function playAlarm(s: Pick<UserSettings, 'alarmSound' | 'alarmVolume' | 'alarmRepeat'>, repeatOverride?: number) {
  if (s.alarmSound === 'none') return;
  const c = ac();
  if (!c) return;
  let t = c.currentTime + 0.05;
  const n = Math.max(1, Math.min(10, repeatOverride ?? s.alarmRepeat));
  for (let i = 0; i < n; i++) t += ALARMS[s.alarmSound](c, t, s.alarmVolume) + 0.25;
}

// ───── focus sound (ambient loop while a pomodoro runs) ─────
let focusNodes: { stop(): void } | null = null;
let focusKey = '';

export function setFocusSound(kind: UserSettings['focusSound'], volume: number, on: boolean) {
  const key = on ? `${kind}:${volume}` : '';
  if (key === focusKey) return;
  focusNodes?.stop();
  focusNodes = null;
  focusKey = key;
  if (!on || kind === 'none') return;
  const c = ac();
  if (!c) return;
  const master = c.createGain();
  master.gain.value = volume * 0.35;
  master.connect(c.destination);
  if (kind === 'white_noise' || kind === 'brown_noise') {
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown_noise') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w * 0.5;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(master);
    src.start();
    focusNodes = { stop: () => { try { src.stop(); } catch {} master.disconnect(); } };
  } else {
    const interval = kind === 'ticking_fast' ? 500 : 1000;
    const id = window.setInterval(() => {
      const cc = ac();
      if (!cc) return;
      const t = cc.currentTime;
      const o = cc.createOscillator(); const g = cc.createGain();
      o.type = 'square'; o.frequency.value = 1600;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.04);
    }, interval);
    focusNodes = { stop: () => { window.clearInterval(id); master.disconnect(); } };
  }
}

export function previewFocusSound(kind: UserSettings['focusSound'], volume: number) {
  setFocusSound(kind, volume, true);
  window.setTimeout(() => setFocusSound(kind, volume, false), 2500);
}
