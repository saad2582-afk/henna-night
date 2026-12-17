# Henna Night – حنّاء

A henna-tracing mobile game: plain TypeScript + Canvas 2D, Vite, Vitest, Capacitor.

## Commands

| Command | What it does |
|---|---|
| `npm run gen` | Generates `src/content/levels.json` (30 levels + bonus) with the seeded pattern generator in `tools/pattern-gen/`, validates every level, and prints the acceptance summary. |
| `npm test` | Unit tests: RNG, geometry, scoring, every validator rule, bots, generator determinism, the shipped levels. |
| `npm run build` | Type-checks and builds the web app into `dist/`. |
| `npm run dev` | Local dev server. |
| `npx cap sync` | Copies the web build into the Android/iOS projects (needs Node ≥ 24). |

`npm run gen` runs the TypeScript directly with Node's built-in type stripping (Node ≥ 22.18), so no extra tool is needed.

## Store builds (milestone M4)

- `capacitor.config.json`: app ID `com.hennanight.app` (placeholder), name "Henna Night", web assets from `dist/`.
- `android/` and `ios/`: native projects (Capacitor 9), portrait only, iPhone only, release signing from Codemagic.
  After changing web code, nothing needs doing by hand: CI runs `npx cap sync` before each store build.
- `codemagic.yaml`: tag `v*` → signed Android App Bundle + signed iOS build uploaded to TestFlight; plus a one-off job
  that creates the Android upload keystore.
- **`RELEASE.md`: the step-by-step browser guide for the store accounts.**
- `tools/icons/render.ts`: regenerates the app icons, splash screens and store graphics (`node tools/icons/render.ts`).
- `public/privacy.html`: privacy policy page (served on GitHub Pages).

Requirements from the Capacitor 9 templates: Node ≥ 24 for the Capacitor CLI, JDK 21, Android target SDK 36
(min 24), iOS 15+, Swift Package Manager (no CocoaPods).

## v1: no ads

v1 ships without an ad network. `ADS_ENABLED` in `src/ads/ads.ts` is `false`, and with it off:

- **Hints** come only from the 3 starting hints and the daily gift. With none left, the button shows ×0 and
  a message points to today's unopened gift, or says how long until the next one.
- **Redo worst stroke** and the **bonus pattern** (after level 10) are free, with no "Ad" badge.
- **No interstitial** after "Next".

The `Ads` interface, the placements and the cadence rule stay in place. Adding ads later means a real `Ads`
implementation (for example AdMob) and turning `ADS_ENABLED` on; the grey "AD (stub)" screens are what you see
if you turn it on before that.

## Feel and retention (milestone M6)

Goal: a player who finishes one design wants the next one, and has a reason to come back tomorrow.

- **Flow while tracing.** Staying on the line fills a hidden flow meter: sparkles grow, the pen tip glows gold and the tracing notes climb a pentatonic scale. Slipping off drops it.
- **Stroke grades.** Each stroke gets an instant Perfect / Great / Good / Wobbly pop-up (the star cut-offs: 90 / 75 / 60%), its own sound and haptic, and a "Perfect ×N" chain. The HUD shows one segment per stroke coloured by grade.
- **Bigger reveal.** Stars pop one at a time with confetti, the accuracy counts up; a tap skips it.
- **Result screen.** Headline by stars, "New best!", the streak, a near-miss line ("Just 3% more for 3 stars") with a retry button, and a bar that fills toward the next ink.
- **Ink colours** (`src/game/inks.ts`): eight inks unlocked by total stars (0, 6, 15, 26, 38, 52, 68, 85). The first unlock lands after two levels.
- **Daily design + streak** (`src/game/daily.ts`, `src/game/meta.ts`): a new generated pattern each calendar day, a streak for finishing any design each day, and a daily gift of free hints on a 7-day cycle. Free hints are used before the rewarded-ad hint (no ad hint in v1, see above). Missing a day resets the streak but nothing else; the countdown is the real time to local midnight.
- **Endless designs.** After level 30 the game generates new patterns on the device instead of showing "coming soon". The app bundles `tools/pattern-gen` for this (about 50 ms per design; every design passes the same validator, see `daily.test.ts`).
- **Screens.** A new player starts straight in level 1. Home has one big Continue button, the daily design, streak and ink goal; Levels shows a preview of every design by chapter; Inks is the collection.
- **Look.** Night-sky theme with twinkling stars and lantern glow, the El Messiri typeface (Latin + Arabic, bundled via `@fontsource/el-messiri`), SVG icons instead of emoji.

Not changed: scoring, tolerances, the 30 levels, ad placements (interstitials stay on journey levels only; daily and endless designs show none). v1 turns all ads off; see above.

## Content tool (milestone M0)

- `src/content/hand.ts`: the hand outline polygon (82 points) and its regions (`palm`, `thumb`, `index`, `middle`, `ring`, `pinky`, `wrist`).
- `tools/pattern-gen/rng.ts`: mulberry32 seeded RNG.
- `tools/pattern-gen/motifs.ts`: the brief's `vine` (round or leafy loops), `dotRow` (straight or curved), `petalFlower`, `paisley`, `leafCluster`, `mandalaRing` (1–3 rings, optional centre swirl), `fingerBand`, plus `fingertipCap`, `loopChain`, `lattice`, `wristCuff` and `swirl` (added in M5, owner-approved).
- `tools/pattern-gen/validator.ts`: the five §5.3 rules (margin, length, separation, stroke count, bot check).
- `tools/pattern-gen/bots.ts`: the careful and sloppy bots.
- `tools/pattern-gen/generator.ts`: composes, validates (up to 50 tries a level), orders by difficulty and exports.

### Decisions made where the brief was silent or contradictory

1. **Sloppy bot σ is 2.0 × tolerance, not 1.2 ×.** With the §3 scoring, a bot that wobbles with σ = 1.2 × tolerance keeps ≈ 60% of its points within tolerance (P(|N(0,1)| < 1/1.2) ≈ 0.595), and coverage adds a bit more. Measured sloppy scores were 65–85%, so it passes and no level could satisfy "sloppy < 60%". 2.0 × is the smallest round value that fails clearly. The careful bot stays at 0.3 ×. Both bots wobble smoothly (offsets every 80 px of stroke) and are averaged over 5 seeded runs per level, so the check is deterministic.
2. **Small closed motifs are forgiving under §3 scoring.** A sloppy trace of a spiral dot, a narrow petal or a leaf still lands "near" the target, so the bot check rejects levels built only from them. Levels therefore mix them with long open strokes (vines, finger bands, the mandala circle).
3. **Shared start points** (leaf clusters): the separation rule ignores points within 2.5 × tolerance of a start point that two strokes share.
4. **Petal flowers** draw k ∈ {3, 4, 5} rose lobes (`r = a·cos(kθ)`) whose tips sit on a small ring, so petals don't overlap at the centre.
5. **Difficulty windows** per band (easy ≤ 120, medium 120–280, hard ≥ 280): within its 50 tries, the generator prefers a valid level inside its band's window, so the band means rise clearly.
6. The `unlock_bonus` pattern ships in `levels.json` as `bonus` (id 100), generated as a medium level from seed + 999.
7. **Trackpad-style tracing (playtest feedback).** The player can touch anywhere and drag: the ink starts on the start dot and copies the finger's movement 1:1, so the finger never covers the path. This replaces the §3 rule that ignores touches starting more than 2 × tolerance from the dot. A ring marks the ink tip.
8. **Higher-contrast guide (playtest feedback).** The dotted guide, arrow and start-dot outline are dark henna brown (`#5A2410`) instead of light cream, and the faint goal pattern is at alpha 0.22 instead of 0.15.
9. **`@capacitor/filesystem` added (owner approved).** Native apps save the result card to the app's cache and pass the file to the system share sheet, so Share sends the PNG natively as it does in the browser.
10. **Graded scoring (M5, owner playtest: 98–100% everywhere).** A point earns full credit within ¼ of the tolerance and partial credit falling linearly to zero at the tolerance, rather than §3's all-or-nothing "within tolerance". Sparkles and solid ink show while the finger is within ½ of the tolerance. With this formula the bot check rarely rejects levels (careful ≈ 94%, sloppy ≈ 40%).
11. **Tolerance schedule (M5).** Levels 1–3 keep 28 for onboarding; then each band tightens: easy 26 → 22, medium 20 → 15, hard 14 → 11, instead of one value per band. Onboarding levels target a lower difficulty so they stay first after the per-band difficulty sort.
12. **Tuning metric.** `level_complete` / `level_fail` carry `avg_error_px` (length-weighted mean distance of the ink from the pattern, in logical px) and `tolerance`, visible in the `?debug=1` events panel.
13. **More motifs and variety rules (M5 C1 + C2, owner playtest: "patterns are the same and repeated").**
    - Five new motifs: fingertip caps, cursive loop chains, a one-stroke lattice, wrist cuffs and large swirls. Leafy vines, curved dot trails and multi-ring mandalas were added as variants of existing motifs.
    - Band motif lists grow beyond the brief's table: easy adds caps and swirls; medium adds loop chains and cuffs; hard adds the lattice.
    - Each level is built around a main motif, rotating through the band's list. After the difficulty sort, a level that shares its neighbour's main motif, or its exact motif set, is regenerated.
    - The palm, fingers and wrist can hold more than one motif in medium and hard levels. A fit check keeps new motifs inside the hand and clear of those already placed.
    - `levels.json` records each level's `motifs` (main first).
14. **Design styles (M5 C3).** Levels follow a planned composition (`tools/pattern-gen/compose.ts`):
    - **Khaleeji:** a centrepiece on the palm (flower, leaf star, paisley or swirl; a mandala in hard levels), fingertip caps, and a wrist cuff or dots.
    - **Arabic:** a flower or leaf cluster low on the palm, a full-length diagonal vine toward the index finger, and the trail continuing up the index finger to a cap, with accents in medium/hard.
    - **Indian-inspired** (hard only): a multi-ring mandala, loop chains down 2–3 fingers, and caps on the rest.
    - **Free:** the C1 random mix around a rotating main motif.

    Bands rotate through their styles (easy: Khaleeji, Arabic, free ×2; medium: Khaleeji, Arabic, free; hard: Khaleeji, Arabic, Indian, free). Neighbouring styled levels never share a style. Motifs accept an `anchor` and `scale` so styles can place them deliberately. `levels.json` records each level's `style`.
15. **Higher stroke limits (owner: "designs look sparse").** Easy 3–6, medium 6–10, hard 10–16 strokes, instead of the brief's 2–4 / 4–7 / 7–12. After its core design, each style adds fitting details (more caps, finger bands, loop chains, leaves, swirls, wrist dots) until the level's stroke target is reached. Difficulty windows: onboarding ≤ 70, easy 70–130, medium 130–300, hard ≥ 300.
16. **Sound ignores the Ring/Silent switch (owner decision).** Players control loudness with the volume buttons or the in-game sound toggle. In Safari the Audio Session API's `playback` type is used; Safari has no mode that both ignores the switch and mixes with other apps, so background music pauses while the game plays sound. The native iOS app sets `AVAudioSession` to `.playback` with `.mixWithOthers` in `AppDelegate.swift`, so music keeps playing.
