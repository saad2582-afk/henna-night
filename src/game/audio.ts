// Synthesised sound effects (Web Audio API): no audio files.
import { Capacitor } from '@capacitor/core';

/**
 * Owner decision: sound plays even when the iPhone's Ring/Silent switch is on
 * silent; players turn it down with the volume buttons or the in-game toggle.
 * - Safari (iOS 16.4+): the Audio Session API's "playback" type ignores the switch.
 *   Safari offers no type that both ignores the switch and mixes with other apps'
 *   audio, so a podcast or music playing in the background pauses while the game
 *   makes sound.
 * - Native iOS app: AppDelegate.swift sets the app's audio session to .playback
 *   with .mixWithOthers, so the switch is ignored and other audio keeps playing.
 */
function preferPlaybackSession(): void {
  if (Capacitor.isNativePlatform()) return;
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) {
    try {
      session.type = 'playback';
    } catch {
      /* unsupported value: keep the default */
    }
  }
}

/** C major pentatonic, two octaves, for the tracing notes. */
const FLOW_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export class Sfx {
  enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lastTick = 0;

  /** Must be called from a user gesture (iOS/Android autoplay rules). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    preferPlaybackSession();
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** Soft "dab" of paste: a short low thump plus a filtered noise puff. */
  dab(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    this.tone(180, 0.12, 'sine', 0.5, 0, 90);
    const len = Math.floor(this.ctx.sampleRate * 0.08);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = this.ctx.createGain();
    g.gain.value = 0.35;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  /**
   * Quiet tracing note, throttled. `flow` (0–1) is how long the player has stayed
   * on the line: the notes climb a pentatonic scale as it builds, so careful
   * tracing plays a rising melody and a slip drops it back down.
   */
  tick(flow = 0): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.085) return;
    this.lastTick = now;
    const top = Math.min(FLOW_SCALE.length - 1, Math.floor(flow * FLOW_SCALE.length));
    // At full flow, wander among the top notes instead of repeating one.
    const i = flow >= 1 ? top - Math.floor(Math.random() * 3) : top;
    this.tone(FLOW_SCALE[i], 0.09, 'sine', 0.035 + 0.03 * flow);
  }

  /** Stroke grade: 3 = perfect, 2 = great, 1 = good, 0 = off the line. `chain` raises the pitch. */
  grade(level: number, chain = 0): void {
    const lift = 2 ** (Math.min(chain, 6) / 12);
    if (level >= 3) {
      this.tone(1047 * lift, 0.22, 'sine', 0.22);
      this.tone(1568 * lift, 0.4, 'sine', 0.2, 0.09);
      this.tone(3136 * lift, 0.3, 'sine', 0.05, 0.09);
    } else if (level === 2) {
      this.tone(880, 0.2, 'sine', 0.18);
      this.tone(1175, 0.3, 'sine', 0.14, 0.08);
    } else if (level === 1) {
      this.tone(784, 0.22, 'sine', 0.14);
    } else {
      this.tone(240, 0.18, 'triangle', 0.16, 0, 190);
    }
  }

  /** Soft click for buttons. */
  tap(): void {
    this.tone(520, 0.06, 'sine', 0.12, 0, 380);
  }

  /** Rising arpeggio for an unlock, a gift or a new best. */
  fanfare(): void {
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.tone(f, 0.45, 'sine', 0.2, i * 0.09);
      this.tone(f * 2, 0.3, 'sine', 0.05, i * 0.09);
    });
  }

  /** Shimmer while the henna dries. */
  shimmer(): void {
    for (let i = 0; i < 6; i++) this.tone(1800 + Math.random() * 2200, 0.25, 'sine', 0.03, i * 0.12);
  }

  /** Star chime; index raises the pitch. */
  chime(index: number): void {
    const base = [784, 988, 1175][index] ?? 1175;
    this.tone(base, 0.5, 'sine', 0.28);
    this.tone(base * 2, 0.35, 'sine', 0.08);
  }

  /** Gentle downward "hmm". */
  fail(): void {
    this.tone(330, 0.28, 'triangle', 0.22, 0, 290);
    this.tone(262, 0.4, 'triangle', 0.2, 0.22, 220);
  }
}
