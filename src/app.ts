// The game app: screens (level select, play, result, settings), the frame loop,
// input wiring, juice, ads/analytics call sites.
import { ads } from './ads/ads.ts';
import { analytics } from './analytics/analytics.ts';
import { getLang, setLang, t, TITLE_AR, TITLE_EN, type Lang } from './i18n/i18n.ts';
import { loadSettings, saveSettings, type Settings } from './settings.ts';
import { Sfx } from './game/audio.ts';
import { renderCard } from './game/card.ts';
import { drawHand, drawInk, drawStar, easeOutCubic, HAND_CENTRE, HENNA, lerpColor, PASTE, popScale, strokeLine } from './game/draw.ts';
import { dist, polylineLength, type Point } from './game/geometry.ts';
import { HapticFeedback } from './game/haptics.ts';
import { BONUS_LEVEL_ID, getLevel, LEVEL_COUNT, type Level } from './game/levels.ts';
import { Sparkles } from './game/particles.ts';
import { Progress, shouldShowInterstitial } from './game/progress.ts';
import { Viewport } from './game/renderer.ts';
import { LevelSession } from './game/session.ts';
import { shareCard } from './game/share.ts';
import { createStorage, type Storage } from './storage/storage.ts';

type Mode = 'idle' | 'trace' | 'reveal' | 'fail' | 'result';

// Dry reveal timeline (seconds).
const ZOOM_END = 0.4;
const COLOR_START = 0.4;
const COLOR_END = 1.4;
const STARS_START = 1.4;
const STAR_STAGGER = 0.04;
const STAR_POP = 0.12;
const REVEAL_END = 1.6;
const ZOOM = 0.08;
const FAIL_FADE_MS = 400;
const HINT_MS = 2000;
/** Touches shorter than this are treated as accidental taps and ignored. */
const MIN_TRACE_PX = 12;

const STAR_Y = 250;
/** Dark henna brown for the guide, arrow and dot outline (contrast on light skin). */
const GUIDE = '#5A2410';

export class App {
  private readonly vp: Viewport;
  private readonly ui: HTMLElement;
  private readonly storage: Storage;
  private readonly progress: Progress;
  private settings!: Settings;
  private readonly sfx = new Sfx();
  private readonly haptics = new HapticFeedback();
  private readonly sparkles = new Sparkles();

  private level: Level | null = null;
  private session: LevelSession | null = null;
  private mode: Mode = 'idle';
  private levelStart = 0;
  private revealStart = 0;
  private failStart = 0;
  private hintStart: number | null = null;
  /** Relative tracing: finger position at touch-down and the ink point it maps to. */
  private grabFinger: Point = [0, 0];
  private grabInk: Point = [0, 0];
  private starsPlayed = 0;
  private activePointer: number | null = null;
  private liveFlags: boolean[] = [];
  private cardCanvas: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.vp = new Viewport(canvas);
    this.ui = ui;
    this.storage = createStorage();
    this.progress = new Progress(this.storage);
  }

  async start(): Promise<void> {
    await this.progress.load();
    this.settings = await loadSettings(this.storage);
    this.applySettings();
    this.bindInput();
    window.addEventListener('resize', () => this.vp.resize());
    this.ui.addEventListener('click', (e) => this.onClick(e));
    analytics.track('session_start');
    let ended = false;
    const end = () => {
      if (!ended) analytics.track('session_end');
      ended = true;
    };
    window.addEventListener('pagehide', end);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') end();
      else ended = false;
    });
    this.showLevels();
    this.loop();
  }

  private applySettings(): void {
    setLang(this.settings.lang);
    this.sfx.enabled = this.settings.sound;
    this.haptics.enabled = this.settings.haptics;
  }

  private async updateSettings(patch: Partial<Settings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    this.applySettings();
    await saveSettings(this.storage, this.settings);
  }

  // ---------------------------------------------------------------- screens

  private levelLabel(id: number): string {
    return id === BONUS_LEVEL_ID ? t('bonus') : t('level_n', { n: id });
  }

  private showLevels(): void {
    this.mode = 'idle';
    this.level = null;
    this.session = null;
    const cells: string[] = [];
    for (let id = 1; id <= LEVEL_COUNT; id++) {
      const open = this.progress.isUnlocked(id);
      const stars = this.progress.stars(id);
      cells.push(
        `<button class="cell ${open ? '' : 'locked'}" data-action="play" data-id="${id}" ${open ? '' : 'disabled'}>` +
          `<span class="num">${open ? id : '🔒'}</span><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span></button>`,
      );
    }
    let bonus = '';
    if (this.progress.isBonusOffered()) {
      bonus = this.progress.bonusUnlocked
        ? `<button class="cell bonus" data-action="play" data-id="${BONUS_LEVEL_ID}"><span class="num">✦ ${t('bonus')}</span><span class="stars">${'★'.repeat(this.progress.stars(BONUS_LEVEL_ID))}</span></button>`
        : `<button class="cell bonus" data-action="unlock-bonus"><span class="num">✦ ${t('bonus_locked')}</span><span class="badge">▶ ${t('ad')}</span></button>`;
    }
    this.ui.innerHTML = `
      <section class="screen levels">
        <header class="top">
          <div class="titles"><h1>${TITLE_EN}</h1><h2 dir="rtl" lang="ar">${TITLE_AR}</h2></div>
          <button class="icon" data-action="settings" aria-label="${t('settings')}">⚙</button>
        </header>
        <div class="grid">${cells.join('')}</div>
        ${bonus}
      </section>`;
    this.renderDebug();
  }

  private showSettings(): void {
    this.mode = 'idle';
    const toggle = (key: 'sound' | 'haptics') =>
      `<button class="toggle ${this.settings[key] ? 'on' : ''}" data-action="toggle-${key}">${this.settings[key] ? t('on') : t('off')}</button>`;
    const langBtn = (l: Lang, label: string) =>
      `<button class="toggle ${this.settings.lang === l ? 'on' : ''}" data-action="lang" data-lang="${l}">${label}</button>`;
    this.ui.innerHTML = `
      <section class="screen settings">
        <header class="top"><button class="icon" data-action="levels" aria-label="${t('back')}">‹</button><h1>${t('settings')}</h1><span></span></header>
        <div class="rows">
          <div class="row"><span>${t('sound')}</span>${toggle('sound')}</div>
          <div class="row"><span>${t('haptics')}</span>${toggle('haptics')}</div>
          <div class="row"><span>${t('language')}</span><span class="pair">${langBtn('ar', 'العربية')}${langBtn('en', 'English')}</span></div>
        </div>
      </section>`;
    this.renderDebug();
  }

  private showSoon(): void {
    this.mode = 'idle';
    this.session = null;
    this.ui.innerHTML = `
      <section class="screen soon">
        <h1>${t('coming_soon')}</h1><p>${t('coming_soon_body')}</p>
        <button class="primary" data-action="levels">${t('levels')}</button>
      </section>`;
    this.renderDebug();
  }

  private hud(): string {
    const s = this.session!;
    const n = s.targets.length;
    const i = Math.min(s.current + 1, n);
    const firstHint = this.level!.id === 1 && s.current === 0 ? `<div class="coach">${t('trace_from_dot')}</div>` : '';
    return `
      <div class="hud">
        <header class="top">
          <button class="icon" data-action="levels" aria-label="${t('back')}">‹</button>
          <h1>${this.levelLabel(this.level!.id)}</h1>
          <button class="icon" data-action="mute" aria-label="${t('sound')}">${this.settings.sound ? '🔊' : '🔇'}</button>
        </header>
        ${firstHint}
        <footer class="bottom">
          <span class="progress">${t('stroke_progress', { i, n })}</span>
          <button class="hint" data-action="hint">💡 ${t('hint')} <span class="badge">▶ ${t('ad')}</span></button>
        </footer>
      </div>`;
  }

  private startLevel(id: number): void {
    const level = getLevel(id);
    if (!level || !this.progress.isUnlocked(id)) return this.showLevels();
    this.level = level;
    this.session = new LevelSession(level);
    this.mode = 'trace';
    this.levelStart = performance.now();
    this.hintStart = null;
    this.sparkles.clear();
    this.ui.innerHTML = this.hud();
    this.renderDebug();
    analytics.track('level_start', { level_id: id });
  }

  private refreshHud(): void {
    if (this.mode === 'trace') {
      this.ui.innerHTML = this.hud();
      this.renderDebug();
    }
  }

  private showFail(): void {
    const s = this.session!;
    this.ui.innerHTML = `
      <div class="sheet fail">
        <h2>${t('fail_title')}</h2>
        <p class="pct">${t('accuracy')}: ${s.percent}%</p>
        <button class="primary" data-action="retry">${t('try_again')}</button>
        <button class="secondary" data-action="redo">${t('redo_worst')} <span class="badge">▶ ${t('ad')}</span></button>
        <button class="link" data-action="levels">${t('levels')}</button>
      </div>`;
    this.renderDebug();
  }

  private showResult(): void {
    const s = this.session!;
    this.mode = 'result';
    this.cardCanvas = renderCard({ levelLabel: this.levelLabel(this.level!.id), percent: s.percent, stars: s.stars, ink: s.ink });
    this.ui.innerHTML = `
      <div class="result">
        <img class="card" alt="" src="${this.cardCanvas.toDataURL('image/png')}" />
        <div class="actions">
          <button class="secondary" data-action="share">${t('share')}</button>
          <button class="primary" data-action="next">${t('next')}</button>
        </div>
        <button class="link" data-action="levels">${t('levels')}</button>
      </div>`;
    this.renderDebug();
  }

  private toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  // ---------------------------------------------------------------- actions

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    this.sfx.unlock();
    const action = btn.dataset.action;
    switch (action) {
      case 'play':
        this.startLevel(Number(btn.dataset.id));
        break;
      case 'levels':
        this.showLevels();
        break;
      case 'settings':
        this.showSettings();
        break;
      case 'toggle-sound':
        void this.updateSettings({ sound: !this.settings.sound }).then(() => this.showSettings());
        break;
      case 'toggle-haptics':
        void this.updateSettings({ haptics: !this.settings.haptics }).then(() => this.showSettings());
        break;
      case 'lang':
        void this.updateSettings({ lang: btn.dataset.lang as Lang }).then(() => this.showSettings());
        break;
      case 'mute':
        void this.updateSettings({ sound: !this.settings.sound }).then(() => this.refreshHud());
        break;
      case 'hint':
        if (this.mode !== 'trace') break;
        ads.showRewarded('hint_trace', () => {
          analytics.track('booster_used', { type: 'hint_trace' });
          this.hintStart = performance.now();
        });
        break;
      case 'retry':
        this.startLevel(this.level!.id);
        break;
      case 'redo':
        ads.showRewarded('redo_worst_stroke', () => {
          analytics.track('booster_used', { type: 'redo_worst_stroke' });
          this.session!.startRedoWorst();
          this.mode = 'trace';
          this.hintStart = null;
          this.ui.innerHTML = this.hud();
          this.renderDebug();
        });
        break;
      case 'unlock-bonus':
        ads.showRewarded('unlock_bonus', () => {
          void this.progress.unlockBonus().then(() => this.showLevels());
        });
        break;
      case 'share':
        void this.share();
        break;
      case 'next':
        this.next();
        break;
    }
  }

  private next(): void {
    const id = this.level!.id;
    const go = () => {
      if (id === BONUS_LEVEL_ID) this.showLevels();
      else if (id >= LEVEL_COUNT) this.showSoon();
      else this.startLevel(id + 1);
    };
    if (shouldShowInterstitial(id)) ads.showInterstitial('level_complete', go);
    else go();
  }

  private async share(): Promise<void> {
    if (!this.cardCanvas || !this.level || !this.session) return;
    analytics.track('share_tapped', { level_id: this.level.id });
    const text = t('share_text', { pct: this.session.percent, n: this.level.id });
    const out = await shareCard(this.cardCanvas, `henna-night-${this.level.id}.png`, `${TITLE_EN} – حنّاء`, text);
    if (out === 'downloaded') this.toast(t('share_saved'));
    else if (out === 'failed') this.toast(t('share_failed'));
  }

  private finishLevel(): void {
    const s = this.session!;
    const id = this.level!.id;
    const duration = Math.round(performance.now() - this.levelStart);
    if (s.passed) {
      this.mode = 'reveal';
      this.revealStart = performance.now();
      this.starsPlayed = 0;
      this.ui.innerHTML = '';
      this.renderDebug();
      void this.progress.recordPass(id, s.stars);
      analytics.track('level_complete', { level_id: id, accuracy: s.percent, stars: s.stars, duration_ms: duration, avg_error_px: Math.round(s.meanErrorPx * 10) / 10, tolerance: s.tolerance });
    } else {
      this.mode = 'fail';
      this.failStart = performance.now();
      this.sfx.fail();
      analytics.track('level_fail', { level_id: id, accuracy: s.percent, duration_ms: duration, avg_error_px: Math.round(s.meanErrorPx * 10) / 10, tolerance: s.tolerance });
      this.showFail();
    }
  }

  // ---------------------------------------------------------------- input

  private bindInput(): void {
    const c = this.vp.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.sfx.unlock();
      if (this.mode !== 'trace' || !this.session || this.activePointer !== null) return;
      // Touch anywhere: the ink starts on the start dot and follows the finger's
      // movement 1:1 (like a trackpad), so the finger never hides the path.
      const start = this.session.currentTarget![0];
      if (this.session.begin(start)) {
        this.activePointer = e.pointerId;
        c.setPointerCapture(e.pointerId);
        this.grabFinger = this.vp.toLogical(e.clientX, e.clientY);
        this.grabInk = start;
        this.liveFlags = [true];
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointer || !this.session) return;
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const now = performance.now();
      for (const ev of events.length ? events : [e]) {
        const f = this.vp.toLogical(ev.clientX, ev.clientY);
        const p: Point = [this.grabInk[0] + f[0] - this.grabFinger[0], this.grabInk[1] + f[1] - this.grabFinger[1]];
        const on = this.session.move(p);
        if (on === null) continue;
        this.liveFlags.push(on);
        if (on) {
          this.sparkles.emit(p[0], p[1], now, 2 + (Math.random() < 0.5 ? 1 : 0));
          this.sfx.tick();
        }
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointer || !this.session) return;
      this.activePointer = null;
      if (e.type === 'pointercancel' || polylineLength(this.session.liveInk) < MIN_TRACE_PX) {
        this.session.cancel();
        return;
      }
      this.session.end();
      this.sfx.dab();
      this.haptics.tick();
      this.hintStart = null;
      if (this.session.phase === 'finished') this.finishLevel();
      else this.refreshHud();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  // ---------------------------------------------------------------- frame

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    this.frame(performance.now());
  };

  private frame(now: number): void {
    const vp = this.vp;
    const ctx = vp.ctx;
    const s = this.session;
    if (!s || this.mode === 'idle') {
      vp.beginFrame();
      drawHand(ctx);
      return;
    }

    let zoom = 1;
    let inkColor = PASTE;
    let glow = 0;
    let inkAlpha = 1;
    let faint = 0.22;
    let rt = 0;
    if (this.mode === 'reveal' || this.mode === 'result') {
      rt = this.mode === 'result' ? REVEAL_END : (now - this.revealStart) / 1000;
      const zf = easeOutCubic(Math.min(1, rt / ZOOM_END));
      zoom = 1 + ZOOM * zf;
      const cf = Math.max(0, Math.min(1, (rt - COLOR_START) / (COLOR_END - COLOR_START)));
      inkColor = lerpColor(PASTE, HENNA, cf);
      glow = Math.sin(Math.PI * Math.min(1, cf * 1.2)) * 0.8 + cf * 0.4;
      faint = 0.15 * (1 - cf);
    } else if (this.mode === 'fail') {
      inkAlpha = 1 - 0.5 * Math.min(1, (now - this.failStart) / FAIL_FADE_MS);
    }

    vp.beginFrame(zoom, HAND_CENTRE);
    drawHand(ctx);
    if (faint > 0) for (const tgt of s.targets) strokeLine(ctx, tgt, HENNA, 12, faint);
    s.ink.forEach((ink) => ink && drawInk(ctx, ink, inkColor, inkAlpha, glow));

    if (this.mode === 'trace') {
      const tgt = s.currentTarget!;
      this.drawGuide(tgt, now);
      if (this.hintStart !== null) this.drawHintDot(tgt, now);
      const live = s.liveInk;
      this.drawLiveInk(live);
      this.drawNib(live);
    }
    this.sparkles.draw(ctx, now);

    if (this.mode === 'reveal' || this.mode === 'result') {
      vp.beginFrameOverlay();
      this.drawStars(s.stars, rt);
      if (this.mode === 'reveal') {
        // Chime + haptic as each star pops.
        while (this.starsPlayed < s.stars && rt >= STARS_START + this.starsPlayed * STAR_STAGGER) {
          this.sfx.chime(this.starsPlayed);
          this.haptics.medium();
          this.starsPlayed++;
        }
        if (rt >= REVEAL_END + 0.35) this.showResult();
      }
    }
  }

  private drawGuide(tgt: Point[], now: number): void {
    const ctx = this.vp.ctx;
    ctx.save();
    // Dark dotted guide with a light halo: readable on the light skin.
    strokeLine(ctx, tgt, '#FFF6E5', 16, 0.35);
    ctx.setLineDash([1, 17]);
    strokeLine(ctx, tgt, GUIDE, 11, 0.9);
    ctx.restore();

    // Direction arrow a little way along the stroke.
    let acc = 0;
    let k = 1;
    for (; k < tgt.length && acc < 46; k++) acc += dist(tgt[k - 1], tgt[k]);
    const a = tgt[Math.max(0, k - 2)];
    const b = tgt[Math.min(tgt.length - 1, k - 1)];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ctx.save();
    ctx.translate(b[0], b[1]);
    ctx.rotate(ang);
    ctx.fillStyle = GUIDE;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Pulsing start dot (radius 22).
    const [sx, sy] = tgt[0];
    const pulse = (Math.sin(now / 260) + 1) / 2;
    if (!this.session!.isRecording) {
      ctx.globalAlpha = 0.35 * (1 - pulse);
      ctx.fillStyle = '#F2C14E';
      ctx.beginPath();
      ctx.arc(sx, sy, 22 + 18 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#F2C14E';
    ctx.beginPath();
    ctx.arc(sx, sy, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = GUIDE;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFF6E5';
    ctx.beginPath();
    ctx.arc(sx, sy, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** Ring at the ink tip while tracing, so the player sees where the "pen" is. */
  private drawNib(pts: Point[]): void {
    const p = pts[pts.length - 1];
    if (!p) return;
    const ctx = this.vp.ctx;
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#FFF6E5';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = GUIDE;
    ctx.stroke();
  }

  private drawHintDot(tgt: Point[], now: number): void {
    const f = (now - this.hintStart!) / HINT_MS;
    if (f >= 1) {
      this.hintStart = null;
      return;
    }
    const total = polylineLength(tgt);
    let want = total * f;
    let p: Point = tgt[0];
    for (let i = 1; i < tgt.length; i++) {
      const d = dist(tgt[i - 1], tgt[i]);
      if (want <= d) {
        const u = d === 0 ? 0 : want / d;
        p = [tgt[i - 1][0] + (tgt[i][0] - tgt[i - 1][0]) * u, tgt[i - 1][1] + (tgt[i][1] - tgt[i - 1][1]) * u];
        break;
      }
      want -= d;
      p = tgt[i];
    }
    const ctx = this.vp.ctx;
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 40);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.35, 'rgba(242,193,78,0.8)');
    g.addColorStop(1, 'rgba(242,193,78,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 40, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Live ink: full opacity on the path, 30% more transparent off it. */
  private drawLiveInk(pts: Point[]): void {
    if (pts.length === 0) return;
    const ctx = this.vp.ctx;
    const on = (i: number) => this.liveFlags[i] ?? true; // segment (i-1 → i) uses point i's flag
    if (pts.length === 1) return strokeLine(ctx, pts, PASTE, 14, on(0) ? 1 : 0.7);
    let start = 0;
    for (let i = 1; i < pts.length; i++) {
      if (i === pts.length - 1 || on(i + 1) !== on(i)) {
        strokeLine(ctx, pts.slice(start, i + 1), PASTE, 14, on(i) ? 1 : 0.7);
        start = i;
      }
    }
  }

  private drawStars(stars: number, rt: number): void {
    const ctx = this.vp.ctx;
    for (let i = 0; i < 3; i++) {
      const x = 540 + (i - 1) * 150;
      const local = (rt - STARS_START - i * STAR_STAGGER) / STAR_POP;
      const sc = i < stars ? popScale(local) : rt >= STARS_START ? 1 : 0;
      if (sc <= 0) continue;
      ctx.save();
      ctx.translate(x, STAR_Y);
      ctx.scale(sc, sc);
      drawStar(ctx, 0, 0, 58, i < stars);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- debug

  private debugOpen = false;

  private renderDebug(): void {
    if (!new URLSearchParams(location.search).has('debug')) return;
    let btn = document.getElementById('debug-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'debug-btn';
      btn.textContent = 'events';
      btn.addEventListener('click', () => {
        this.debugOpen = !this.debugOpen;
        this.renderDebugPanel();
      });
      document.body.appendChild(btn);
      analytics.onChange(() => this.renderDebugPanel());
    }
    this.renderDebugPanel();
  }

  private renderDebugPanel(): void {
    let panel = document.getElementById('debug-panel');
    if (!this.debugOpen) {
      panel?.remove();
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'debug-panel';
      document.body.appendChild(panel);
    }
    const rows = [...analytics.events]
      .reverse()
      .map((e) => `<li><b>${e.event}</b> ${e.params ? JSON.stringify(e.params) : ''}</li>`)
      .join('');
    panel.innerHTML = `<h3>${t('debug_events')} · ${getLang()}</h3><ol>${rows}</ol>`;
  }
}
