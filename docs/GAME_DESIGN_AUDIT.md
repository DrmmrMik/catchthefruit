# Game Design Audit — Catch the Fruit (Princess Penelope's Royal Orchard)

**Audit Date:** 2026-11-28  
**Methodology:** 14-Lens Code-Grounded Game Design Audit (`game-design-audit` skill)  
**Target Audience:** Grade 2 elementary students (ages 7–8), classroom literacy/math rotations, home portrait mobile PWA.

---

## Phase 1: Code-Grounded Extraction (Baseline Snapshot)

1. **FTUE Frame 1 & Pre-Play Bureaucracy:**
   - `src/scenes/PreloadScene.ts:51-137` — Loads packed texture atlas (`atlas.png` + `atlas.json`), then pauses on a full-screen "Tap Anywhere to Enter Kingdom!" audio-unlock screen.
   - `src/scenes/MenuScene.ts:36-290` — Displays 4 topic tabs (`Phonics`, `Prefix & Suffix`, `Vocabulary`, `Math 1-20`), 5 level cards (Level 1 unlocked, Levels 2–5 locked), top utility bar with duplicate Orchard entry (`x=36, y=26` icon AND `y=750` bottom CTA), stale subtitle `"Catch the Fruit — Grade 2 Reading"` omitting Math, and no immediate "Continue / Quick Play" cue.
   - `src/scenes/GameScene.ts:180-192` + `src/ui/LevelIntroModal.ts:63-245` — Full-screen blocking 5-block modal appears before *every* level start, including immediate `"PLAY AGAIN"` retries, without auto-speaking the mission prompt via TTS.
2. **Exact Economy & State Flags:**
   - Starting coins: `0` (`src/schema/progress.schema.ts:83`).
   - Baseline earnings: `10 + Math.min(combo * 2, 20)` per catch (`GameScene.ts:477`) + `50` completion + `100` mastery + `50` 3-star bonus (`GameScene.ts:778-780`) = up to **470 coins in a single 12-item round**.
   - Total cost of all 13 decorations in `data/decorations.json`: **1,650 coins** (660 outside + 990 inside) — completely bought out in ~3.5 rounds.
   - **Exploit / Contradiction:** `handleMissedFruit` (`GameScene.ts:560-568`) did not increment `totalAttempts`. Letting all 12 fruits fall still awarded `+50` bonus coins; catching 9/9 and missing 3 displayed **100% accuracy + 3 Crown Stars** while telling the learner they failed mastery (`attemptsCount < 10`).
   - **Phantom unlock key:** `storage.service.ts:156` unlocked `${topic}_${levelNumber + 1}` even on Boss Level 5 (`phonics_6`).
   - **Dead telemetry:** `storage.service.ts:190-191` persisted `patternErrors` and `wordErrors`, but `curriculum.service.ts:346-392` never read them.
3. **Station / Loop Handoffs & Spatial Integrity:**
   - `CastleScene.ts:32-46` hardcoded slot coordinates for a `540×960` canvas despite `main.ts:48-49` using `480×800`, causing right-side slots (`x=440, 445`) to clip offscreen and bottom slots (`y=680`) to overlap Princess Penelope (`y=695`).
   - `CastleScene.ts:183` recreated `viewToggleContainer` on every `switchView()` call without destroying the prior container.
   - `CastleScene.ts:863-870` Marketplace category tabs never updated their active visual highlight on click.
   - `OrchardView.ts:31-60` hardcoded stale `TOPIC_LEVEL_DATA` disagreeing with `data/*.json`.
   - Biased `.sort(() => 0.5 - Math.random())` used in `GameScene.ts:280` and `curriculum.service.ts:161,376`.
4. **Peak-End & Juice:**
   - `RoundSummaryScene.ts` celebrated stars/coins, but gave no celebration when `orchardGrowthStage` increased, no confetti burst on mastery, and no Zeigarnik bridge showing when the player could afford a new Marketplace decoration.
   - Wrong catches deducted `-25` score, shook the camera (`shake(200, 0.008)`), flashed a red `'x-mark'`, and showed a red `#ef4444` toast (`GameScene.ts:527-552`), contradicting `PRODUCT.md:32` and `DESIGN.md:188`.
5. **Accessibility Parity:**
   - `progress.schema.ts:17-22` had no `reducedMotion` or `muted` persistence, no in-app comfort/TTS toggles, and continuous ambient tweens (`GameScene.ts:717-761`, `CastleScene.ts:214-285`) ignored `prefers-reduced-motion`.
   - `GameScene.ts:276-277` never auto-spoke `question.spokenPrompt`, and `HUD.ts` lacked a `🔊` icon cue on its tappable prompt banner.

---

## Phase 2: 14-Lens Diagnosis

### 1. Core Loop Extractor
- **Minute-to-Minute Loop:** *Read/hear target prompt → scan 3 falling fruits → tap or slide basket to catch → receive audio/visual/pedagogical feedback + coins → next wave (12 waves) → Round Summary → unlock next level / grow Orchard tree / buy & place Castle decor.*
- **Defects:** Tracked `wordErrors`/`patternErrors` never fed back into question generation; missed target fruits were excluded from `totalAttempts`; Boss Level 5 wrote phantom `level_6` unlock keys.

### 2. Craft Critique (Koster 8-Step Method)
1. **Mechanical skeleton:** 3-lane vertical falling-item selector with dual input (tap-to-catch or horizontal basket slide), 12-wave rounds, 3-consecutive-mistake remediation pause, coin meta-currency, 10-slot cosmetic dollhouse.
2. **Systems & possibility space:** 4 topics × 5 levels, scaffolded fall duration (`2800ms` → `1800ms`), adaptive `+800ms` speed dampening after 3 mistakes, 13 decorations across 2 castle views.
3. **Systemic intent:** Low-anxiety literacy & math fluency practice with intrinsic collectible expression (Penelope's Castle & Orchard).
4. **Feel (separate from fiction):** Responsive tap + drag, deterministic 60Hz fixed-timestep physics, crisp audio chimes; undermined by jarring wrong-catch screen shake/score subtraction and HUD star flickering on early items.
5. **Experience layer:** Charming 16-bit Princess Penelope sprites, Lexend typography, thoughtful phonetic TTS normalizer (`normalizePhoneticsForSpeech`).
6. **Emotional intent:** Expressive, cozy, encouraging empowerment (*"Princesses get things done!"*).
7. **Systems-vs-experience alignment:** Misaligned in three places — punitive `-25`/red-flash wrong catches contradict cozy tone; 470-coin/round payouts trivialize Castle progression; silent wave prompts undermine emerging-reader accessibility.
8. **Fun (for Grade 2 learners):** Strong core tactile loop and delightful Castle payoff once friction, punishment, and silent prompts are fixed.

### 3. Design Red-Team Audit (Adversarial Pre-Mortem)
- **Verdict:** **Promising but fragile** (before refurbishment).
- **Failure Mechanisms:**
  1. *Trust-breaking mastery screen:* Missing 3 targets and catching 9 displays 3 full Crown Stars + 100% accuracy while rejecting level unlock.
  2. *Day-1 economy collapse:* Buying all 13 Castle items in 3.5 rounds eliminates coin motivation for 80% of the curriculum.
  3. *Broken Castle viewport:* Right-side decorations clip off the 480px canvas and collide with Princess Penelope.
  4. *Reading-barrier stall:* Emerging readers miss the silent prompt banner and tap randomly, hitting punitive red X / `-25` loops.
  5. *Sensory fatigue:* Unstoppable drifting particles, pulsing buttons, and camera shake overwhelm sensory-sensitive learners.

### 4. One Thing To Remove (Subtractive Critique)
- **Removed:** Punitive wrong-catch penalties — `-25` score deduction, camera shake (`shake(200, 0.008)`), harsh red `'x-mark'`, and red `#ef4444` error banner (`GameScene.ts:527-552`).
- **What improves:** Eliminates anxiety spikes and aligns gameplay 100% with `PRODUCT.md` and `DESIGN.md` ("no punishment states, only supportive teaching moments").
- **What value is lost:** Visceral contrast between correct and incorrect catches.
- **Lighter, value-preserving substitute:** Soft combo reset + gentle fruit wobble + **Warm Amber Learning Hint** (`#d97706`) showing `option.explanation` (why it didn't match) + Penelope's thoughtful pose, preserving clear feedback without punishment.

### 5. FTUE Hero's Journey Audit
- **Call to Adventure:** Preload tap-to-enter works well for mobile audio unlock, but MenuScene lacks a clear highlighted "Next / Continue" cue and repeats Orchard navigation twice.
- **Meeting the Mentor:** Princess Penelope appears in-game, but `LevelIntroModal` acts as a silent 5-block text wall even on immediate replays.
- **Crossing the Threshold:** Auto-speaking the intro mission, skipping `LevelIntroModal` on `"PLAY AGAIN"`, and auto-speaking wave prompts dramatically cut time-to-flow.

### 6. Goal Density & Immediacy Audit
- **Short (2m):** Complete 12-item round and beat 85% mastery.
- **Mid (10m):** Save coins for the next Castle decoration (restored by rebalancing payouts to ~160–200 coins/round + affordability badge on Shop/Summary).
- **Long (days):** Grow the Enchanted Orchard tree to Stage 5 and master all 20 levels across 4 topics.
- **Immediacy fix:** Highlight the recommended next unlocked level on `MenuScene` and surface Shop affordability badges so returning players choose in `<2s`.

### 7. Friction Journey Audit
- **Productive friction:** Reading/decoding target words before they reach the grass line; discriminating `/ē/` vs `/ĕ/` or synonyms vs antonyms.
- **Harmful friction (eliminated):** Clipped Castle slots (`540×960` coords on `480×800` canvas), non-updating Marketplace tab highlights, stacked `viewToggleContainer` leaks, forced intro modal on `"PLAY AGAIN"`, stale mismatched level names in `OrchardView`.

### 8. Perceived Randomness Audit
- **Defect:** `.sort(() => 0.5 - Math.random())` produces non-uniform permutations and lane streaks.
- **Fix:** Proper Fisher-Yates shuffle in `curriculum.service.ts` and `GameScene.ts` plus an anti-streak lane guard (correct answer never appears in the exact same lane more than 2 consecutive waves).

### 9. Fairness & Frustration Audit
- **Defect:** Missed target fruits didn't count in `totalAttempts`, creating a 100% / 3-star failure state; HUD stars flickered 3→0 on item 2.
- **Fix:** Count missed target fruits as attempts in `totalAttempts`, gate completion bonus on `correctAttempts > 0`, and stabilize live HUD stars until `totalAttempts >= 3`.

### 10. Peak-End Audit
- **Defects:** No fanfare when the Orchard tree grows a stage; no confetti/sparkle ceremony on `RoundSummaryScene`; no forward-looking Marketplace callout.
- **Fixes:** Add mastery sparkle burst, explicit `"🌳 Your Orchard Tree Grew!"` celebration banner, `"🛍️ You can afford a new Castle item!"` Zeigarnik bridge, and basket squash-and-stretch on catch.

### 11. Zeigarnik Effect Audit
- **Litmus test:** Curiosity/anticipation ("I almost have enough coins for the Velvet Crown Throne!" / "My Orchard tree is growing!") rather than chores.
- **Fix:** Surface affordability badge (`✨`) on Menu Shop button and RoundSummary CTA so open decorating goals stay legible across scenes.

### 12. Thinking Fast & Slow Audit
- **Fast mode:** Active fruit catching in `GameScene`.
- **Slow mode:** `LevelIntroModal` (untimed preview with `🔊 Hear Mission`), `TeachingCard` (remediation pause), `CastleScene` (cozy decorating).
- **Fix:** Ensure `LevelIntroModal` and `HUD` expose explicit `🔊` cues so slow-mode comprehension bridges cleanly into fast-mode catching.

### 13. Flow Audit
- **Fix:** Wire `errorStats.wordErrors` and `patternErrors` into `curriculumService.generateQuestionSet()` so struggling words resurface gently (spaced repetition), and rebalance coin pacing so midgame rewards stay meaningful across all 4 topics.

### 14. Player Need Satisfaction (SDT / PENS + Benevolence)
- **Autonomy:** Comfort settings toggle (TTS + Reduced Motion) in `MenuScene`; skip-intro on replay; free Castle decorating.
- **Competence:** Honest mastery math, non-punishing learning hints, spaced repetition, and visible Orchard growth.
- **Relatedness & Benevolence:** Princess Penelope celebrates catches, reacts thoughtfully without scolding, and welcomes learners in her Castle.

---

## Phase 3: Refurbishment Workstreams (Implemented)

1. **Economy Integrity & Schema Parity** — `progress.schema.ts`, `storage.service.ts`, `audio.service.ts`
2. **One Thing To Remove & Core Loop Fairness** — `GameScene.ts`, `curriculum.service.ts`
3. **FTUE Immediacy, TTS & Orchard Alignment** — `MenuScene.ts`, `HUD.ts`, `LevelIntroModal.ts`, `OrchardView.ts`
4. **Peak-End Celebrations & Zeigarnik Bridges** — `RoundSummaryScene.ts`
5. **CastleScene 480×800 Spatial & Marketplace Fixes** — `CastleScene.ts`
6. **Test Hardening & Verification** — `tests/gameplay.test.ts`, `tests/progression.test.ts`, `tests/marketplace.test.ts`
