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

  /** Very quiet sparkle tick, throttled. */
  tick(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.09) return;
    this.lastTick = now;
    this.tone(2600 + Math.random() * 900, 0.05, 'sine', 0.025);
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
