# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary users are Grade 2 and Grade 3 elementary school students (ages 7–9, aligned with Pittsburgh Public Schools ELA & Math benchmarks), learning to decode multisyllabic words, build vocabulary/roots, and master mental math (addition/subtraction within 20, multiplication, division, and rounding). Secondary users are elementary educators and parents seeking distraction-free, privacy-preserving literacy and math practice.

## Product Purpose
"Catch the Fruit" (Princess Penelope's Royal Orchard) is an educational 2D arcade Progressive Web App spanning **Grade 2 and Grade 3** across Phonics, Morphology (prefixes, suffixes, and Greek/Latin roots), Vocabulary (synonyms, antonyms, homophones, and context clues), and Math (addition/subtraction within 20, skip counting, multiplication, division within 100, and rounding). Its goal is to make foundational elementary mastery joyful, non-punishing, and scaffolded — rewarded by growing Penelope's Enchanted Orchard and decorating her Royal Castle — working fully offline without external accounts or data collection.

## Positioning
Unlike generic gamified flashcards, Catch the Fruit combines authentic 16-bit retro arcade mechanics with deep pedagogical structure: explicit phonological discrimination (including the dual sounds of "ea", diphthongs, silent letters, and soft c/g), live visual morphological segmentation on catch (`re + play → replay`, `tele + scope → telescope`), context-rich vocabulary sentences, mental math fluency, spaced-repetition error weighting, and adaptive pacing that slows down and remediates with spoken `TeachingCard` hints before frustration sets in.

## Operating Context
Used primarily in classroom literacy and math rotations, after-school programs, and home devices across **both portrait mobile phones and landscape tablets, Chromebooks, and desktops** (`Phaser.Scale.RESIZE` responsive viewport with dedicated portrait and 16:9 landscape backdrops). Frequently operated in school environments with spotty or restricted Wi-Fi, making zero-latency offline operation essential.

## Capabilities and Constraints
- **Arcade Engine & Crisp Rendering**: Phaser 4 fixed-timestep physics ensuring identical fall mechanics across 60Hz and 120Hz displays, with `Phaser.Scale.RESIZE`, `roundPixels: true`, HiDPI (`2×–3×`) Lexend text rendering, crisp vector-drawn HUD controls, and dynamically calibrated fall speeds so reading time is identical in portrait and landscape. Touch targets are centered and at least 48px in diameter.
- **Visual Pipeline**: 16-bit retro pixel art sprites rendered with `NEAREST` filtering, clean 1-bit alpha, and dedicated portrait + 16:9 landscape backdrops packed into a single power-of-two `2048×1024` texture atlas (`public/assets/atlas.png` + `public/assets/atlas.json`). Zero unbatched individual image requests.
- **Pedagogical Engine**: External JSON curriculum files for Grade 2 (`data/*.json`) and Grade 3 (`data/grade3/*.json`) validated via runtime Zod schemas, with an instant Grade 2 / Grade 3 switcher in `MenuScene` and independent grade-scoped progress keys. Scaffolded progression requiring >85% accuracy over 10+ items to unlock subsequent levels, with spaced-repetition priority for missed words/patterns.
- **Remediation & Non-Punishing Feedback**: Wrong catches never deduct score or trigger harsh red flashes; instead they show warm amber learning hints. After 3 consecutive mistakes, fall speed is automatically dampened (+800ms fall duration) and an explanatory `TeachingCard` modal is presented with spoken voice instruction before resuming.
- **Meta-Progression & Castle Marketplace**: Players earn Princess Coins through gameplay to buy and place 13 outside/inside decorations (`data/decorations.json`) in Princess Penelope's Castle, while level mastery grows the 5-stage Enchanted Orchard tree.
- **Audio Synthesis & Spoken Prompts**: Procedural Web Audio API sound synthesis (ascending chimes, gentle miss tones, pentatonic combo chords) with mobile touch gesture audio unlocking. Auto-spoken Web Speech API TTS prompts with phonetic and math (`+`, `-`, `×`, `÷`) normalization (`normalizePhoneticsForSpeech`).
- **Offline & Persistence**: Vite + Workbox offline PWA with individual asset precaching (no bare `cache.addAll`). Progress, unlocked stages, stars, coins, decorations, error tracking, grade preference, and comfort settings persist locally in IndexedDB without external network telemetry.

## Brand Commitments
- High-contrast, dyslexia-friendly typography utilizing the Lexend font family.
- Authentic 16-bit retro pixel art aesthetic starring Princess Penelope ("Princesses Wear Pants" empowerment ethos) with vibrant orchard and castle visuals.
- Encouraging, gentle educational tone with positive error framing (no punishment states, only supportive teaching moments).

## Evidence on Hand
- Full Grade 2 curriculum datasets in `data/`: `phonics.json`, `morphology.json`, `vocabulary.json`, `math.json`, plus `decorations.json` (13 Royal Marketplace items).
- Full Grade 3 curriculum datasets in `data/grade3/`: `phonics.json` (20 items), `morphology.json` (20 items), `vocabulary.json` (20 items), `math.json` (22 items) across 20 scaffolded Grade 3 levels.
- 16-bit texture atlas at `public/assets/atlas.png` and `public/assets/atlas.json`.
- Comprehensive automated test suite: 22 test files, 523 tests passed (100% pass rate), plus permanent 14-lens audit record in `docs/GAME_DESIGN_AUDIT.md`.
- PWA manifest and icons: 192px and 512px full-bleed maskable PNG icons.

## Product Principles
1. **Zero Reading Barrier to Play**: Auto-spoken Web Speech TTS prompts, tappable `🔊` prompt banners, and clear color-coded visual cues ensure emerging readers can immediately understand round objectives.
2. **Pedagogical Integrity Over Guesswork**: Real morphological breakdowns, phonetic discrimination, and spaced-repetition reinforcement rather than arbitrary matching.
3. **Fair, Deterministic Physics**: Identical gameplay feel across flagship 120Hz phones, standard 60Hz tablets, and desktop browsers, with unbiased Fisher-Yates lane shuffling.
4. **Offline Autonomy & Student Privacy**: 100% client-side execution; zero accounts, trackers, advertisements, or cloud dependencies.

## Accessibility & Inclusion
- Touch target hitboxes >= 48px diameter with no swipe or drag requirements (single tap / thumb play, plus keyboard arrow/A-D support).
- High contrast dyslexia-friendly Lexend typography targeting WCAG AAA (`>= 7:1`) contrast.
- Dual-channel instruction (auto-spoken Web Speech TTS voice instructions paired with visual prompt banners and `#sr-announcements` live region).
- In-app Comfort Settings (`⚙️`) for toggling Voice Prompts (TTS) and Calm Motion (`reducedMotion` + OS `prefers-reduced-motion` parity) to avoid sensory overload or reading anxiety.
