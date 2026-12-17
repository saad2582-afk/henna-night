// The game app: screens (home, levels, inks, play, result, settings), the frame
// loop, input wiring, juice, ads/analytics call sites.
import { ads, ADS_ENABLED } from './ads/ads.ts';
import { analytics } from './analytics/analytics.ts';
import { getLang, setLang, t, TITLE_AR, TITLE_EN, type Key, type Lang } from './i18n/i18n.ts';
import { loadSettings, saveSettings, type Settings } from './settings.ts';
import { Sfx } from './game/audio.ts';
import { renderCard } from './game/card.ts';
import { dailyBand, dailyLevel, endlessLevel, ENDLESS_ID_BASE } from './game/daily.ts';
import { drawHand, drawInkStyled, drawStar, drawThumb, easeOutCubic, FONT, HAND_CENTRE, HENNA, PASTE, popScale, strokeLine } from './game/draw.ts';
import { dist, polylineLength, type Point } from './game/geometry.ts';
import { HapticFeedback } from './game/haptics.ts';
import { getInk, inkCss, INKS, isInkUnlocked, newlyUnlocked, nextInk, type Ink } from './game/inks.ts';
import { allLevels, BONUS_LEVEL_ID, getLevel, LEVEL_COUNT, type Band, type Level } from './game/levels.ts';
import { dayKey, Meta, msToNextDay } from './game/meta.ts';
import { Sparkles } from './game/particles.ts';
import { Progress, shouldShowInterstitial } from './game/progress.ts';
import { Viewport } from './game/renderer.ts';
import { accuracyPercent } from './game/scoring.ts';
import { LevelSession } from './game/session.ts';
import { shareCard } from './game/share.ts';
import { createStorage, type Storage } from './storage/storage.ts';
import { IC, stars as starsHtml } from './ui/icons.ts';

type Mode = 'idle' | 'trace' | 'reveal' | 'fail' | 'result';
/** Where the design being played comes from. */
type Kind = 'journey' | 'bonus' | 'daily' | 'endless';
type Tab = 'home' | 'levels' | 'inks';
/** Stroke grade: 3 perfect, 2 great, 1 good, 0 off the line (same cut-offs as the stars). */
type Grade = 0 | 1 | 2 | 3;

// Dry reveal timeline (seconds).
const ZOOM_END = 0.4;
const COLOR_START = 0.4;
const COLOR_END = 1.5;
const STARS_START = 1.5;
const STAR_STAGGER = 0.28;
const STAR_POP = 0.22;
const REVEAL_END = STARS_START + 2 * STAR_STAGGER + STAR_POP + 0.3;
const ZOOM = 0.08;
const FAIL_FADE_MS = 400;
const HINT_MS = 2000;
/** Touches shorter than this are treated as accidental taps and ignored. */
const MIN_TRACE_PX = 12;
/** On-line tracing distance (logical px) that fills the flow meter. */
const FLOW_BUILD_PX = 380;
/** Off-line distance that empties it. */
const FLOW_DROP_PX = 70;
const POPUP_MS = 950;

const STAR_Y = 175;
const PCT_Y = 305;
/** Dark henna brown for the guide, arrow and dot outline (contrast on light skin). */
const GUIDE = '#5A2410';

const GRADE_KEY: readonly Key[] = ['grade_miss', 'grade_good', 'grade_great', 'grade_perfect'];
const GRADE_COLOR = ['#FFA694', '#F7E7CE', '#9EE5CB', '#FFD95E'] as const;
const CHAPTER_KEY: Record<Band, Key> = { easy: 'chapter_easy', medium: 'chapter_medium', hard: 'chapter_hard' };
const BAND_LIST: readonly Band[] = ['easy', 'medium', 'hard'];

function gradeOf(score: number): Grade {
  const pct = accuracyPercent(score);
  return pct >= 90 ? 3 : pct >= 75 ? 2 : pct >= 60 ? 1 : 0;
}

interface Popup {
  text: string;
  x: number;
  y: number;
  born: number;
  color: string;
  size: number;
}

/** What finishing a design earned, shown on the result screen. */
interface Outcome {
  newBest: boolean;
  streak: number;
  streakExtended: boolean;
  starsBefore: number;
  starsAfter: number;
  unlocked: Ink[];
}

export class App {
  private readonly vp: Viewport;
  private readonly ui: HTMLElement;
  private readonly storage: Storage;
  private readonly progress: Progress;
  private readonly meta: Meta;
  private settings!: Settings;
  private readonly sfx = new Sfx();
  private readonly haptics = new HapticFeedback();
  private readonly sparkles = new Sparkles();

  private level: Level | null = null;
  private kind: Kind = 'journey';
  private tab: Tab = 'home';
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
  /** 0–1: how long the player has stayed on the line in this stroke. */
  private flow = 0;
  private lastInkPt: Point | null = null;
  /** Perfect strokes in a row. */
  private chain = 0;
  private levelPerfects = 0;
  private popups: Popup[] = [];
  private outcome: Outcome | null = null;
  private shimmerPlayed = false;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.vp = new Viewport(canvas);
    this.ui = ui;
    this.storage = createStorage();
    this.progress = new Progress(this.storage);
    this.meta = new Meta(this.storage);
  }

  async start(): Promise<void> {
    await this.progress.load();
    await this.meta.load();
    this.settings = await loadSettings(this.storage);
    this.applySettings();
    // Canvas text (grade pop-ups, the share card) needs the display font loaded.
    void document.fonts?.load('700 40px "El Messiri"', 'Henna حنّاء');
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
    window.setInterval(() => this.tickCountdown(), 20_000);
    // A new player goes straight into the first design: fun before menus.
    if (this.progress.levelsPassed() === 0 && this.meta.bestPct(1) === 0) this.startJourney(1);
    else this.showTab('home');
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

  // ---------------------------------------------------------------- helpers

  private get today(): string {
    return dayKey();
  }

  private get ink(): Ink {
    return getInk(this.meta.ink);
  }

  private totalStars(): number {
    return this.progress.totalStars() + this.meta.extraStars;
  }

  private levelLabel(): string {
    const id = this.level!.id;
    switch (this.kind) {
      case 'bonus':
        return t('bonus');
      case 'daily':
        return t('daily_title');
      case 'endless':
        return t('endless_n', { n: id - ENDLESS_ID_BASE + 1 });
      default:
        return t('level_n', { n: id });
    }
  }

  private todaysDaily(): Level {
    return dailyLevel(this.today, dailyBand(this.progress.levelsPassed()));
  }

  private setScreen(html: string): void {
    this.ui.innerHTML = html;
    this.paintThumbs();
    this.renderDebug();
  }

  /** Draws every design preview on the current screen. */
  private paintThumbs(): void {
    for (const c of this.ui.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb]')) {
      const spec = c.dataset.thumb!;
      const level = spec === 'daily' ? this.todaysDaily() : spec === 'endless' ? endlessLevel(this.meta.endless) : getLevel(Number(spec));
      if (!level) continue;
      const ink = c.dataset.ink ? getInk(c.dataset.ink) : this.ink;
      drawThumb(
        c,
        level.strokes.map((s) => s.points),
        ink,
        Number(c.dataset.alpha ?? 1),
      );
    }
  }

  /** Progress bar toward the next ink colour. `from` animates the bar up from an earlier total. */
  private goalHtml(from?: number): string {
    const total = this.totalStars();
    const next = nextInk(total);
    if (!next) return `<div class="goal done">${IC.sparkle}<span>${t('all_inks')}</span></div>`;
    const prev = [...INKS].reverse().find((i) => i.stars <= total)?.stars ?? 0;
    const pct = (n: number) => Math.max(0, Math.min(100, ((n - prev) / (next.stars - prev)) * 100));
    const start = from === undefined ? pct(total) : pct(from);
    return `
      <div class="goal">
        <span class="swatch" style="background:${inkCss(next)}">${IC.lock}</span>
        <div class="goal-body">
          <div class="goal-line"><span>${t('next_ink', { name: t(next.name) })}</span><span class="goal-count"><bdi dir="ltr">${total} / ${next.stars}</bdi> ${IC.star}</span></div>
          <div class="bar"><i style="width:${start}%" data-to="${pct(total)}"></i></div>
        </div>
      </div>`;
  }

  /** Lets a freshly rendered goal bar grow to its new value. */
  private animateBars(): void {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        for (const el of this.ui.querySelectorAll<HTMLElement>('.bar i[data-to]')) el.style.width = `${el.dataset.to}%`;
      }),
    );
  }

  /** Hours and minutes until local midnight (new daily design and gift). */
  private untilTomorrow(): { h: number; m: number } {
    const mins = Math.max(1, Math.ceil(msToNextDay() / 60_000));
    return { h: Math.floor(mins / 60), m: mins % 60 };
  }

  private countdownText(): string {
    return t('daily_next', this.untilTomorrow());
  }

  private tickCountdown(): void {
    const el = this.ui.querySelector<HTMLElement>('[data-countdown]');
    if (el) el.textContent = this.countdownText();
  }

  // ---------------------------------------------------------------- screens

  private showTab(tab: Tab): void {
    this.mode = 'idle';
    this.level = null;
    this.session = null;
    this.tab = tab;
    if (tab === 'levels') this.showLevels();
    else if (tab === 'inks') this.showInks();
    else this.showHome();
  }

  private header(): string {
    const today = this.today;
    const streak = this.meta.streak(today);
    return `
      <header class="top">
        <div class="titles"><h1>${TITLE_EN}</h1><h2 dir="rtl" lang="ar">${TITLE_AR}</h2></div>
        <div class="chips">
          <span class="chip streak ${this.meta.playedToday(today) ? 'lit' : ''}" title="${t('streak_hint')}">${IC.flame}${streak}</span>
          <span class="chip gold">${IC.star}${this.totalStars()}</span>
          <button class="icon" data-action="settings" aria-label="${t('settings')}">${IC.gear}</button>
        </div>
      </header>`;
  }

  private tabs(): string {
    const tab = (id: Tab, icon: string, label: string) =>
      `<button class="tab ${this.tab === id ? 'on' : ''}" data-action="tab" data-tab="${id}">${icon}<span>${label}</span></button>`;
    return `<nav class="tabs">${tab('home', IC.home, t('home'))}${tab('levels', IC.grid, t('levels'))}${tab('inks', IC.drop, t('inks'))}</nav>`;
  }

  private showHome(): void {
    const today = this.today;
    const next = this.progress.nextLevel();
    const passed = this.progress.levelsPassed();

    let hero: string;
    if (next !== null) {
      const band = getLevel(next)!.band;
      hero = `
        <button class="hero" data-action="play" data-id="${next}">
          <canvas class="thumb" data-thumb="${next}" data-alpha="0.55"></canvas>
          <span class="hero-text">
            <span class="eyebrow">${passed === 0 ? t('start') : t('continue')}</span>
            <strong>${t('level_n', { n: next })}</strong>
            <span class="sub">${t(CHAPTER_KEY[band])} · <bdi dir="ltr">${next} / ${LEVEL_COUNT}</bdi></span>
            <span class="cta">${IC.play}${t('play')}</span>
          </span>
        </button>`;
    } else {
      hero = `
        <button class="hero" data-action="endless">
          <canvas class="thumb" data-thumb="endless" data-alpha="0.55"></canvas>
          <span class="hero-text">
            <span class="eyebrow">${IC.infinity}${t('endless_title')}</span>
            <strong>${t('endless_n', { n: this.meta.endless + 1 })}</strong>
            <span class="sub">${t('endless_sub')}</span>
            <span class="cta">${IC.play}${t('play')}</span>
          </span>
        </button>`;
    }

    const dStars = this.meta.dailyStars(today);
    const daily = `
      <button class="card daily ${dStars ? 'done' : ''}" data-action="daily">
        <canvas class="thumb" data-thumb="daily" data-alpha="${dStars ? 1 : 0.5}"></canvas>
        <span class="card-text">
          <strong>${t('daily_title')}</strong>
          ${dStars ? `<span class="done-line">${IC.check}${t('daily_done')} ${starsHtml(dStars)}</span>` : `<span class="sub">${t('daily_sub')}</span>`}
          <span class="sub" data-countdown>${this.countdownText()}</span>
        </span>
        ${dStars ? '' : `<span class="pill">${IC.play}</span>`}
      </button>`;

    const gift = this.meta.giftAvailable(today)
      ? `<button class="card gift" data-action="gift">
          <span class="gift-ic">${IC.gift}</span>
          <span class="card-text"><strong>${t('gift_ready')}</strong><span class="sub">${t('gift_day', { n: this.meta.giftStep })}</span></span>
          <span class="pill wide">${t('gift_open')}</span>
        </button>`
      : '';

    this.setScreen(`
      <section class="screen home">
        ${this.header()}
        <div class="scroll">
          ${gift}
          ${hero}
          ${daily}
          <div class="card streak-card ${this.meta.playedToday(today) ? 'lit' : ''}">
            <span class="gift-ic">${IC.flame}</span>
            <span class="card-text"><strong>${this.meta.streak(today) > 0 ? t('streak_days', { n: this.meta.streak(today) }) : t('streak_start')}</strong><span class="sub">${t('streak_hint')}</span></span>
          </div>
          ${this.goalHtml()}
        </div>
        ${this.tabs()}
      </section>`);
  }

  private showLevels(): void {
    const next = this.progress.nextLevel();
    const chapters = BAND_LIST.map((band, bi) => {
      const levels = allLevels().filter((l) => l.band === band);
      let got = 0;
      const cells = levels.map((l) => {
        const open = this.progress.isUnlocked(l.id);
        const st = this.progress.stars(l.id);
        got += st;
        return (
          `<button class="cell ${open ? '' : 'locked'} ${l.id === next ? 'current' : ''}" data-action="play" data-id="${l.id}" ${open ? '' : 'disabled'}>` +
          `<canvas class="thumb" data-thumb="${l.id}" data-alpha="${st ? 1 : open ? 0.4 : 0.18}"></canvas>` +
          `<span class="num">${open ? l.id : IC.lock}</span>${starsHtml(st)}</button>`
        );
      });
      return `
        <h3 class="chapter"><span>${t('chapter_n', { n: bi + 1 })} · ${t(CHAPTER_KEY[band])}</span><span class="count">${IC.star}<bdi dir="ltr">${got} / ${levels.length * 3}</bdi></span></h3>
        <div class="grid">${cells.join('')}</div>`;
    });

    let extra = '';
    if (this.progress.isBonusOffered()) {
      extra += this.progress.bonusUnlocked
        ? `<button class="card" data-action="play" data-id="${BONUS_LEVEL_ID}"><canvas class="thumb" data-thumb="${BONUS_LEVEL_ID}"></canvas><span class="card-text"><strong>${t('bonus')}</strong>${starsHtml(this.progress.stars(BONUS_LEVEL_ID))}</span><span class="pill">${IC.play}</span></button>`
        : `<button class="card" data-action="unlock-bonus"><span class="gift-ic">${IC.sparkle}</span><span class="card-text"><strong>${t('bonus')}</strong><span class="sub">${t(ADS_ENABLED ? 'bonus_locked' : 'bonus_free')}</span></span><span class="badge">${t(ADS_ENABLED ? 'ad' : 'free')}</span></button>`;
    }
    if (next === null) {
      extra += `<button class="card" data-action="endless"><canvas class="thumb" data-thumb="endless" data-alpha="0.5"></canvas><span class="card-text"><strong>${t('endless_title')}</strong><span class="sub">${t('endless_n', { n: this.meta.endless + 1 })}</span></span><span class="pill">${IC.play}</span></button>`;
    }

    this.setScreen(`
      <section class="screen levels">
        ${this.header()}
        <div class="scroll">${chapters.join('')}${extra}</div>
        ${this.tabs()}
      </section>`);
    this.ui.querySelector('.cell.current')?.scrollIntoView({ block: 'center' });
  }

  private showInks(): void {
    const total = this.totalStars();
    // Preview on the last design the player finished (or the first level).
    const previewId = Math.max(1, (this.progress.nextLevel() ?? LEVEL_COUNT + 1) - 1);
    const cards = INKS.map((ink) => {
      const open = isInkUnlocked(ink, total);
      const using = ink.id === this.meta.ink;
      const state = using
        ? `<span class="state on">${IC.check}${t('in_use')}</span>`
        : open
          ? `<span class="state">${t('use_it')}</span>`
          : `<span class="state need">${IC.star}<bdi dir="ltr">${total} / ${ink.stars}</bdi></span>`;
      return (
        `<button class="ink-card ${using ? 'using' : ''} ${open ? '' : 'locked'}" data-action="ink" data-ink="${ink.id}" ${open ? '' : 'disabled'}>` +
        `<span class="swatch big" style="background:${inkCss(ink)}">${open ? '' : IC.lock}</span>` +
        `<span class="ink-name">${t(ink.name)}</span>${state}</button>`
      );
    });
    this.setScreen(`
      <section class="screen inks">
        ${this.header()}
        <div class="scroll">
          <div class="ink-preview"><canvas class="thumb" data-thumb="${previewId}"></canvas></div>
          ${this.goalHtml()}
          <div class="ink-grid">${cards.join('')}</div>
        </div>
        ${this.tabs()}
      </section>`);
  }

  private showSettings(): void {
    this.mode = 'idle';
    const toggle = (key: 'sound' | 'haptics') =>
      `<button class="toggle ${this.settings[key] ? 'on' : ''}" data-action="toggle-${key}">${this.settings[key] ? t('on') : t('off')}</button>`;
    const langBtn = (l: Lang, label: string) =>
      `<button class="toggle ${this.settings.lang === l ? 'on' : ''}" data-action="lang" data-lang="${l}">${label}</button>`;
    this.setScreen(`
      <section class="screen settings">
        <header class="top"><button class="icon" data-action="home" aria-label="${t('back')}">${IC.back}</button><h1>${t('settings')}</h1><span class="spacer"></span></header>
        <div class="scroll rows">
          <div class="row"><span>${t('sound')}</span>${toggle('sound')}</div>
          <div class="row"><span>${t('haptics')}</span>${toggle('haptics')}</div>
          <div class="row"><span>${t('language')}</span><span class="pair">${langBtn('ar', 'العربية')}${langBtn('en', 'English')}</span></div>
          <div class="row stat"><span>${t('best_streak')}</span><b>${IC.flame} ${this.meta.bestStreak}</b></div>
          <div class="row stat"><span>${t('perfect_strokes')}</span><b>${this.meta.perfectStrokes}</b></div>
        </div>
      </section>`);
  }

  /** One segment per stroke, coloured by its grade: the level's quality at a glance. */
  private segBar(): string {
    const s = this.session!;
    const segs = s.scores.map((sc, i) => {
      const cls = sc ? `g${gradeOf(sc.score)}` : s.phase === 'tracing' && i === s.current ? 'cur' : '';
      return `<i class="${cls}"></i>`;
    });
    return `<div class="segs">${segs.join('')}</div>`;
  }

  private hud(): string {
    const s = this.session!;
    const firstHint = this.kind === 'journey' && this.level!.id === 1 && s.current === 0 ? `<div class="coach">${t('trace_from_dot')}</div>` : '';
    const hints = this.meta.hints;
    return `
      <div class="hud">
        <header class="top">
          <button class="icon" data-action="home" aria-label="${t('back')}">${IC.back}</button>
          <div class="hud-mid"><h1>${this.levelLabel()}</h1>${this.segBar()}</div>
          <button class="icon" data-action="mute" aria-label="${t('sound')}">${this.settings.sound ? IC.soundOn : IC.soundOff}</button>
        </header>
        ${firstHint}
        <footer class="bottom">
          <button class="hint${hints > 0 || ADS_ENABLED ? '' : ' empty'}" data-action="hint">${IC.bulb}${t('hint')} <span class="badge">${hints > 0 || !ADS_ENABLED ? `×${hints}` : t('ad')}</span></button>
        </footer>
      </div>`;
  }

  private startJourney(id: number): void {
    const level = getLevel(id);
    if (!level || !this.progress.isUnlocked(id)) return this.showTab('levels');
    this.startLevel(level, id === BONUS_LEVEL_ID ? 'bonus' : 'journey');
  }

  private startLevel(level: Level, kind: Kind): void {
    this.level = level;
    this.kind = kind;
    this.session = new LevelSession(level);
    this.mode = 'trace';
    this.levelStart = performance.now();
    this.hintStart = null;
    this.chain = 0;
    this.levelPerfects = 0;
    this.flow = 0;
    this.popups = [];
    this.outcome = null;
    this.sparkles.clear();
    this.setScreen(this.hud());
    analytics.track('level_start', { level_id: level.id, kind });
  }

  private refreshHud(): void {
    if (this.mode === 'trace') this.setScreen(this.hud());
  }

  private showFail(): void {
    const s = this.session!;
    const gap = 60 - s.percent;
    this.setScreen(`
      <div class="sheet fail">
        <h2>${t('fail_title')}</h2>
        ${this.segBar()}
        <p class="pct">${t('accuracy')}: ${s.percent}%${gap <= 12 ? `<br><span class="near">${t('near_pass', { n: gap })}</span>` : ''}</p>
        <button class="primary" data-action="retry">${IC.retry}${t('try_again')}</button>
        <button class="secondary" data-action="redo">${t('redo_worst')}${ADS_ENABLED ? ` <span class="badge">${t('ad')}</span>` : ''}</button>
        <button class="link" data-action="home">${t('home')}</button>
      </div>`);
  }

  private showResult(): void {
    const s = this.session!;
    const o = this.outcome!;
    this.mode = 'result';
    this.cardCanvas = renderCard({ levelLabel: this.levelLabel(), percent: s.percent, stars: s.stars, ink: s.ink, inkStyle: this.ink });
    const badges: string[] = [];
    if (o.newBest) badges.push(`<span class="chip gold pop">${IC.sparkle}${t('new_best')}</span>`);
    if (o.streakExtended) badges.push(`<span class="chip streak lit pop">${IC.flame}${t('streak_days', { n: o.streak })}</span>`);
    let near = '';
    if (s.stars < 3) {
      const gap = (s.stars === 1 ? 75 : 90) - s.percent;
      if (gap <= 8) near = `<p class="near">${t('near_stars', { n: gap, stars: s.stars + 1 })}</p>`;
    }
    this.setScreen(`
      <div class="result">
        <h2 class="headline">${t(`result_${s.stars || 1}` as Key)}</h2>
        ${badges.length ? `<div class="badges">${badges.join('')}</div>` : ''}
        <img class="card-img" alt="" src="${this.cardCanvas.toDataURL('image/png')}" />
        ${near}
        ${this.goalHtml(o.starsBefore)}
        <div class="actions">
          <button class="secondary sq" data-action="share" aria-label="${t('share')}">${IC.share}</button>
          ${s.stars < 3 ? `<button class="secondary sq" data-action="retry" aria-label="${t('try_again')}">${IC.retry}</button>` : ''}
          <button class="primary" data-action="next">${t('next')}${IC.play}</button>
        </div>
      </div>`);
    this.animateBars();
    const ink = o.unlocked[o.unlocked.length - 1];
    if (ink) {
      o.unlocked = [];
      window.setTimeout(() => this.showInkUnlocked(ink), 900);
    }
  }

  private modal(html: string): void {
    this.ui.querySelector('.modal')?.remove();
    const el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = `<div class="dialog">${html}</div>`;
    this.ui.appendChild(el);
  }

  private showInkUnlocked(ink: Ink): void {
    if (this.mode !== 'result') return;
    this.sfx.fanfare();
    this.haptics.success();
    analytics.track('ink_unlocked', { ink: ink.id });
    this.modal(`
      <div class="rays"></div>
      <span class="swatch huge" style="background:${inkCss(ink)}"></span>
      <h2>${t('ink_unlocked')}</h2>
      <p class="ink-name">${t(ink.name)}</p>
      <button class="primary" data-action="use-ink" data-ink="${ink.id}">${t('use_it')}</button>
      <button class="link" data-action="close-modal">${t('later')}</button>`);
  }

  private async claimGift(): Promise<void> {
    const step = this.meta.giftStep;
    const n = await this.meta.claimGift(this.today);
    if (n === 0) return;
    analytics.track('gift_claimed', { day: step, hints: n });
    this.sfx.fanfare();
    this.haptics.success();
    this.showHome();
    this.modal(`
      <div class="rays"></div>
      <span class="gift-ic huge">${IC.gift}</span>
      <h2>${t('gift_got', { n })}</h2>
      <p class="sub">${t('gift_day', { n: step })}</p>
      <button class="primary" data-action="close-modal">${t('ok')}</button>`);
  }

  private toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ---------------------------------------------------------------- actions

  private onClick(e: Event): void {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    this.sfx.unlock();
    this.sfx.tap();
    const action = btn.dataset.action;
    switch (action) {
      case 'play':
        this.startJourney(Number(btn.dataset.id));
        break;
      case 'daily':
        this.startLevel(this.todaysDaily(), 'daily');
        break;
      case 'endless':
        this.startLevel(endlessLevel(this.meta.endless), 'endless');
        break;
      case 'tab':
        this.showTab(btn.dataset.tab as Tab);
        break;
      case 'home':
        this.showTab(this.tab);
        break;
      case 'gift':
        void this.claimGift();
        break;
      case 'ink':
        void this.meta.setInk(btn.dataset.ink!).then(() => this.showInks());
        break;
      case 'use-ink':
        void this.meta.setInk(btn.dataset.ink!).then(() => {
          // Repaint the finished design and its card in the new ink.
          if (this.mode === 'result') this.showResult();
        });
        break;
      case 'close-modal':
        this.ui.querySelector('.modal')?.remove();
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
      case 'hint': {
        if (this.mode !== 'trace') break;
        const show = (source: string) => {
          analytics.track('booster_used', { type: 'hint_trace', source });
          this.hintStart = performance.now();
        };
        // Free hints (daily gift) first; an ad only when they run out.
        if (this.meta.hints > 0) {
          void this.meta.useHint();
          show('free');
          this.refreshHud();
        } else if (ADS_ENABLED) {
          ads.showRewarded('hint_trace', () => show('ad'));
        } else {
          // No ads in v1: point to today's gift if it's still unopened, else to tomorrow's.
          this.toast(this.meta.giftAvailable(this.today) ? t('hints_out_gift') : t('hints_out', this.untilTomorrow()));
        }
        break;
      }
      case 'retry':
        this.startLevel(this.level!, this.kind);
        break;
      case 'redo': {
        const redo = () => {
          analytics.track('booster_used', { type: 'redo_worst_stroke' });
          this.session!.startRedoWorst();
          this.mode = 'trace';
          this.hintStart = null;
          this.chain = 0;
          this.setScreen(this.hud());
        };
        if (ADS_ENABLED) ads.showRewarded('redo_worst_stroke', redo);
        else redo();
        break;
      }
      case 'unlock-bonus': {
        const unlock = () => void this.progress.unlockBonus().then(() => this.showTab('levels'));
        if (ADS_ENABLED) ads.showRewarded('unlock_bonus', unlock);
        else unlock();
        break;
      }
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
    const kind = this.kind;
    const go = () => {
      if (kind === 'endless') this.startLevel(endlessLevel(this.meta.endless), 'endless');
      else if (kind !== 'journey') this.showTab('home');
      else if (id >= LEVEL_COUNT) {
        this.toast(t('journey_done'));
        this.showTab('home');
      } else this.startJourney(id + 1);
    };
    if (ADS_ENABLED && kind === 'journey' && shouldShowInterstitial(id)) ads.showInterstitial('level_complete', go);
    else go();
  }

  private async share(): Promise<void> {
    if (!this.cardCanvas || !this.level || !this.session) return;
    analytics.track('share_tapped', { level_id: this.level.id });
    const text = t('share_text', { pct: this.session.percent, label: this.levelLabel() });
    const out = await shareCard(this.cardCanvas, `henna-night-${this.level.id}.png`, `${TITLE_EN} – حنّاء`, text);
    if (out === 'downloaded') this.toast(t('share_saved'));
    else if (out === 'failed') this.toast(t('share_failed'));
  }

  private finishLevel(): void {
    const s = this.session!;
    const id = this.level!.id;
    const duration = Math.round(performance.now() - this.levelStart);
    const tuning = { avg_error_px: Math.round(s.meanErrorPx * 10) / 10, tolerance: s.tolerance, kind: this.kind };
    if (s.passed) {
      this.mode = 'reveal';
      this.revealStart = performance.now();
      this.starsPlayed = 0;
      this.shimmerPlayed = false;
      this.popups = [];
      this.setScreen('');
      this.outcome = this.recordPass(id, s.stars, s.percent);
      analytics.track('level_complete', { level_id: id, accuracy: s.percent, stars: s.stars, duration_ms: duration, perfect_strokes: this.levelPerfects, ...tuning });
    } else {
      this.mode = 'fail';
      this.failStart = performance.now();
      this.sfx.fail();
      analytics.track('level_fail', { level_id: id, accuracy: s.percent, duration_ms: duration, ...tuning });
      this.showFail();
    }
  }

  /** Saves a pass and works out what it earned (new best, streak, stars, inks). */
  private recordPass(id: number, stars: number, pct: number): Outcome {
    const today = this.today;
    const starsBefore = this.totalStars();
    const prevBest = this.meta.bestPct(id);
    const streakExtended = !this.meta.playedToday(today);
    // Each call updates its data before its first await, so the totals below are current.
    if (this.kind === 'daily') void this.meta.recordDaily(today, stars);
    else if (this.kind === 'endless') void this.meta.recordEndless(stars);
    else void this.progress.recordPass(id, stars);
    void this.meta.recordPct(id, pct);
    void this.meta.recordPlay(today);
    void this.meta.addPerfectStrokes(this.levelPerfects);
    const starsAfter = this.totalStars();
    const streak = this.meta.streak(today);
    if (streakExtended) analytics.track('streak_extended', { streak });
    return {
      newBest: prevBest > 0 && pct > prevBest,
      streak,
      streakExtended,
      starsBefore,
      starsAfter,
      unlocked: newlyUnlocked(starsBefore, starsAfter),
    };
  }

  // ---------------------------------------------------------------- input

  private bindInput(): void {
    const c = this.vp.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.sfx.unlock();
      // A tap skips the rest of the drying animation.
      if (this.mode === 'reveal' && performance.now() - this.revealStart > 500) return this.showResult();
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
        this.flow = 0;
        this.lastInkPt = start;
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
        const d = this.lastInkPt ? dist(this.lastInkPt, p) : 0;
        this.lastInkPt = p;
        if (on) {
          // Staying on the line builds flow: more sparkle, and the notes climb.
          this.flow = Math.min(1, this.flow + d / FLOW_BUILD_PX);
          this.sparkles.emit(p[0], p[1], now, 1 + Math.round(this.flow * 2) + (Math.random() < 0.5 ? 1 : 0), 1 + this.flow * 0.7);
          this.sfx.tick(this.flow);
        } else {
          this.flow = Math.max(0, this.flow - d / FLOW_DROP_PX);
        }
      }
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointer || !this.session) return;
      this.activePointer = null;
      this.flow = 0;
      if (e.type === 'pointercancel' || polylineLength(this.session.liveInk) < MIN_TRACE_PX) {
        this.session.cancel();
        return;
      }
      const index = this.session.current;
      const score = this.session.end();
      this.sfx.dab();
      this.hintStart = null;
      if (score) this.gradeStroke(gradeOf(score.score), this.session.ink[index] ?? []);
      if (this.session.phase === 'finished') this.finishLevel();
      else this.refreshHud();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  /** Instant feedback for a finished stroke: a word, a sound, a buzz, and sparkle for a perfect one. */
  private gradeStroke(grade: Grade, ink: readonly Point[]): void {
    const now = performance.now();
    if (grade === 3) {
      this.chain++;
      this.levelPerfects++;
      this.haptics.success();
      // Sparkle runs along the whole stroke.
      const step = Math.max(1, Math.floor(ink.length / 14));
      for (let i = 0; i < ink.length; i += step) this.sparkles.emit(ink[i][0], ink[i][1], now, 3, 1.5);
    } else {
      this.chain = 0;
      this.haptics.tick();
    }
    this.sfx.grade(grade, this.chain);
    const tip = ink[ink.length - 1];
    if (!tip) return;
    this.popups.push({
      text: grade === 3 && this.chain >= 2 ? t('chain', { n: this.chain }) : t(GRADE_KEY[grade]),
      x: Math.max(200, Math.min(880, tip[0])),
      y: Math.max(330, tip[1] - 70),
      born: now,
      color: GRADE_COLOR[grade],
      size: grade === 3 ? 84 : 68,
    });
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
      vp.beginFrame(now);
      drawHand(ctx);
      return;
    }

    let zoom = 1;
    let dry = 0;
    let glow = 0;
    let inkAlpha = 1;
    let faint = 0.22;
    let rt = 0;
    if (this.mode === 'reveal' || this.mode === 'result') {
      rt = this.mode === 'result' ? REVEAL_END : (now - this.revealStart) / 1000;
      const zf = easeOutCubic(Math.min(1, rt / ZOOM_END));
      zoom = 1 + ZOOM * zf;
      dry = Math.max(0, Math.min(1, (rt - COLOR_START) / (COLOR_END - COLOR_START)));
      glow = Math.sin(Math.PI * Math.min(1, dry * 1.2)) * 0.8 + dry * 0.4;
      faint = 0.15 * (1 - dry);
      if (this.mode === 'reveal' && !this.shimmerPlayed && rt >= COLOR_START) {
        this.shimmerPlayed = true;
        this.sfx.shimmer();
      }
    } else if (this.mode === 'fail') {
      inkAlpha = 1 - 0.5 * Math.min(1, (now - this.failStart) / FAIL_FADE_MS);
    }

    vp.beginFrame(now, zoom, HAND_CENTRE);
    drawHand(ctx);
    if (faint > 0) for (const tgt of s.targets) strokeLine(ctx, tgt, HENNA, 12, faint);
    const ink = this.ink;
    s.ink.forEach((pts) => pts && drawInkStyled(ctx, pts, ink, dry, inkAlpha, glow));

    if (this.mode === 'trace') {
      const tgt = s.currentTarget!;
      this.drawGuide(tgt, now);
      if (this.hintStart !== null) this.drawHintDot(tgt, now);
      const live = s.liveInk;
      this.drawLiveInk(live);
      this.drawNib(live);
    }

    if (this.mode === 'reveal' || this.mode === 'result') {
      vp.beginFrameOverlay();
      if (this.mode === 'reveal') {
        this.drawStars(s.stars, rt);
        this.drawPercent(s.percent, rt);
        // Chime, buzz and confetti as each star pops.
        while (this.starsPlayed < s.stars && rt >= STARS_START + this.starsPlayed * STAR_STAGGER) {
          this.sfx.chime(this.starsPlayed);
          this.haptics.medium();
          this.sparkles.confetti(540 + (this.starsPlayed - 1) * 170, STAR_Y, now, 22, 0.7);
          this.starsPlayed++;
          if (this.starsPlayed === 3) {
            this.sparkles.confetti(160, 900, now, 50);
            this.sparkles.confetti(920, 900, now, 50);
          }
        }
        if (rt >= REVEAL_END + 0.45) this.showResult();
      }
    }
    this.sparkles.draw(ctx, now);
    this.drawPopups(now);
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

  /** Ring at the ink tip while tracing; it glows gold as flow builds. */
  private drawNib(pts: Point[]): void {
    const p = pts[pts.length - 1];
    if (!p) return;
    const ctx = this.vp.ctx;
    if (this.flow > 0.05) {
      const r = 34 + 46 * this.flow;
      const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      g.addColorStop(0, `rgba(255,236,160,${0.75 * this.flow})`);
      g.addColorStop(0.5, `rgba(242,193,78,${0.4 * this.flow})`);
      g.addColorStop(1, 'rgba(242,193,78,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#FFF6E5';
    ctx.beginPath();
    ctx.arc(p[0], p[1], 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.flow >= 1 ? '#C8901A' : GUIDE;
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
      const x = 540 + (i - 1) * 170;
      const local = (rt - STARS_START - i * STAR_STAGGER) / STAR_POP;
      const sc = i < stars ? popScale(local) : rt >= STARS_START ? 1 : 0;
      if (sc <= 0) continue;
      ctx.save();
      ctx.translate(x, STAR_Y - (i === 1 ? 22 : 0));
      ctx.scale(sc, sc);
      drawStar(ctx, 0, 0, i === 1 ? 74 : 62, i < stars);
      ctx.restore();
    }
  }

  /** Accuracy counting up under the stars. */
  private drawPercent(percent: number, rt: number): void {
    const f = Math.max(0, Math.min(1, (rt - STARS_START) / 0.8));
    if (f <= 0) return;
    this.drawText(`${Math.round(percent * easeOutCubic(f))}%`, 540, PCT_Y, 78, '#F7E7CE', 1);
  }

  private drawText(text: string, x: number, y: number, size: number, color: string, alpha: number): void {
    const ctx = this.vp.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = getLang() === 'ar' ? 'rtl' : 'ltr';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.16;
    ctx.strokeStyle = 'rgba(34,14,36,0.9)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  /** Grade words that pop up where a stroke ended, then drift up and fade. */
  private drawPopups(now: number): void {
    if (this.popups.length === 0) return;
    this.popups = this.popups.filter((p) => now - p.born < POPUP_MS);
    for (const p of this.popups) {
      const f = (now - p.born) / POPUP_MS;
      const sc = popScale(Math.min(1, (now - p.born) / 160));
      const alpha = f < 0.7 ? 1 : (1 - f) / 0.3;
      this.drawText(p.text, p.x, p.y - 80 * easeOutCubic(f), p.size * sc, p.color, alpha);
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
