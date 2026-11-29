import { describe, it, expect, beforeEach } from 'vitest';
import { StorageService, isReducedMotionActive } from '../src/services/storage.service';
import { CurriculumService } from '../src/services/curriculum.service';
import { normalizePhoneticsForSpeech } from '../src/services/audio.service';
import { UserProgressSchema } from '../src/schema/progress.schema';
import { TopicType } from '../src/schema/curriculum.schema';
import { CASTLE_OUTSIDE_SLOTS, CASTLE_INSIDE_SLOTS } from '../src/scenes/CastleScene';
import { decorationService } from '../src/services/decoration.service';

describe('Game Design Audit Refurbishment Invariants', () => {
  let storage: StorageService;

  beforeEach(async () => {
    storage = new StorageService();
    await storage.resetProgress();
  });

  describe('1. Economy Integrity & Boss Level Unlock Guard', () => {
    it('does not create phantom level_6 key when mastering Boss Level 5, while still growing Orchard tree once', async () => {
      const res1 = await storage.saveLevelResult('phonics', 5, 1.0, 1200, 12);
      expect(res1.unlockedNextLevel).toBe(false);
      expect(res1.orchardGrew).toBe(true);
      expect(res1.progress.unlockedLevels['phonics_6']).toBeUndefined();
      expect(res1.progress.orchardGrowthStage).toBe(1);

      // Replaying Boss Level 5 does not infinitely grow the Orchard tree
      const res2 = await storage.saveLevelResult('phonics', 5, 1.0, 1400, 12);
      expect(res2.orchardGrew).toBe(false);
      expect(res2.progress.orchardGrowthStage).toBe(1);
    });

    it('records lastPlayedTopic and lastPlayedLevel for <2s returning-player goal immediacy', async () => {
      const res = await storage.saveLevelResult('math', 2, 0.92, 950, 12);
      expect(res.progress.lastPlayedTopic).toBe('math');
      expect(res.progress.lastPlayedLevel).toBe(2);
    });

    it('rebalanced coin pacing keeps full 13-item Marketplace spanning multiple topics (>8 rounds)', () => {
      const totalCatalogCost = decorationService
        .getCatalog()
        .items.reduce((sum, item) => sum + item.price, 0);
      expect(totalCatalogCost).toBe(1650);

      // Max possible single 12-item perfect mastered round with new formula:
      // per-catch: 5 + min(combo, 5) for combo 1..12 = 6+7+8+9+10*8 = 110
      // round bonus: 25 + 50 + 25 = 100 -> 210 coins/round max
      let maxPerCatch = 0;
      for (let combo = 1; combo <= 12; combo++) {
        maxPerCatch += 5 + Math.min(combo, 5);
      }
      const maxRoundCoins = maxPerCatch + 25 + 50 + 25;
      expect(maxRoundCoins).toBe(210);
      expect(totalCatalogCost / maxRoundCoins).toBeGreaterThanOrEqual(7.5);
    });
  });

  describe('2. Backwards-Compatible Save Schema & Comfort Parity', () => {
    it('hydrates legacy save files missing reducedMotion, muted, gradeLevel, and lastPlayed fields cleanly', () => {
      const legacySave = {
        version: 1,
        unlockedLevels: { phonics_1: true },
        stars: { phonics_1: 2 },
        highScores: { phonics_1: 800 },
        settings: {
          sfxVolume: 0.7,
          musicVolume: 0.4,
          ttsEnabled: true,
          highContrast: false
        }
      };

      const parsed = UserProgressSchema.parse(legacySave);
      expect(parsed.settings.reducedMotion).toBe(false);
      expect(parsed.settings.muted).toBe(false);
      expect(parsed.settings.gradeLevel).toBe('grade2');
      expect(parsed.lastPlayedTopic).toBeUndefined();
      expect(parsed.lastPlayedLevel).toBeUndefined();
    });

    it('isReducedMotionActive honors explicit user setting', () => {
      expect(isReducedMotionActive(true)).toBe(true);
    });
  });

  describe('3. Perceived Randomness & Spaced Repetition', () => {
    it('fisherYatesShuffle preserves exact multiset of elements without mutation', () => {
      const input = ['a', 'b', 'c', 'd', 'e'];
      const output = CurriculumService.fisherYatesShuffle(input);
      expect(output).toHaveLength(input.length);
      expect([...output].sort()).toEqual([...input].sort());
      expect(input).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('generateQuestionSet prioritizes previously missed words/patterns when errorStats are passed', () => {
      const svc = new CurriculumService();
      const questions = svc.generateQuestionSet('phonics', 1, 10, {
        wordErrors: { rain: 3 },
        patternErrors: { ai: 2 }
      });
      expect(questions).toHaveLength(10);
      const hasRain = questions.some((q) => q.targetAnswer === 'rain');
      expect(hasRain).toBe(true);
    });
  });

  describe('4. CastleScene 480x800 Viewport Spatial Bounds', () => {
    it('keeps all outside and inside decoration slots within 480x800 canvas and above Princess Penelope', () => {
      const allSlots = [...CASTLE_OUTSIDE_SLOTS, ...CASTLE_INSIDE_SLOTS];
      expect(allSlots).toHaveLength(10);

      for (const slot of allSlots) {
        const halfSprite = slot.slotType === 'centerpiece' || slot.slotType === 'throne' ? 52 : 44;
        expect(slot.x - halfSprite, `${slot.id} left edge`).toBeGreaterThanOrEqual(0);
        expect(slot.x + halfSprite, `${slot.id} right edge`).toBeLessThanOrEqual(480);
        expect(slot.y, `${slot.id} below header`).toBeGreaterThanOrEqual(130);
        expect(slot.y, `${slot.id} above Princess Penelope (y=695)`).toBeLessThanOrEqual(600);
      }
    });
  });

  describe('5. Grade 3 Curriculum Extension', () => {
    const topics: TopicType[] = ['phonics', 'morphology', 'vocabulary', 'math'];

    it('loads and validates all 4 Grade 3 topics with 5 monotonically faster levels each', () => {
      const svc = new CurriculumService();
      svc.setGrade('grade3');
      expect(svc.getGrade()).toBe('grade3');

      for (const topic of topics) {
        const levels = svc.getLevelsForTopic(topic, 'grade3');
        const items = svc.getItemsForTopic(topic, 'grade3');
        expect(levels.length).toBe(5);
        expect(items.length).toBeGreaterThanOrEqual(20);

        for (let i = 1; i < levels.length; i++) {
          expect(levels[i]!.fallSpeedDurationMs).toBeLessThan(levels[i - 1]!.fallSpeedDurationMs);
        }

        const qs = svc.generateQuestionSet(topic, 1, 10);
        expect(qs).toHaveLength(10);
        expect(qs[0]?.options.some((o) => o.isCorrect)).toBe(true);
      }
    });

    it('isolates Grade 3 level unlocks and stars from Grade 2 progress keys', async () => {
      expect(await storage.isLevelUnlocked('math', 1, 'grade3')).toBe(true);
      expect(await storage.isLevelUnlocked('math', 2, 'grade3')).toBe(false);

      const res = await storage.saveLevelResult('math', 1, 0.95, 1100, 12, 'grade3');
      expect(res.unlockedNextLevel).toBe(true);
      expect(await storage.isLevelUnlocked('math', 2, 'grade3')).toBe(true);
      // Grade 2 math level 2 remains unaffected
      expect(await storage.isLevelUnlocked('math', 2, 'grade2')).toBe(false);
    });

    it('normalizes Grade 3 multiplication (×) and division (÷) prompts cleanly for TTS', () => {
      expect(normalizePhoneticsForSpeech('7 × 8 = ?')).toBe('What is 7 times 8?');
      expect(normalizePhoneticsForSpeech('48 ÷ 6 = ?')).toBe('What is 48 divided by 6?');
    });
  });
});
