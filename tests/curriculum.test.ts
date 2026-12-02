import { describe, it, expect } from 'vitest';
import {
  FruitTypeSchema,
  PhonicsTopicSchema,
  MorphologyTopicSchema,
  VocabularyTopicSchema,
  MathTopicSchema,
  MasterCurriculumSchema,
  CurriculumItemSchema,
  PhonicsItemSchema
} from '../src/schema/curriculum.schema';
import { CurriculumService, curriculumService } from '../src/services/curriculum.service';

import rawPhonics from '../data/phonics.json';
import rawMorphology from '../data/morphology.json';
import rawVocabulary from '../data/vocabulary.json';
import rawMath from '../data/math.json';

describe('Milestone 2 Curriculum & Zod Schema Validation', () => {
  describe('Zod Schema Validation of Datasets', () => {
    it('parses and validates data/phonics.json cleanly through PhonicsTopicSchema', () => {
      const parsed = PhonicsTopicSchema.safeParse(rawPhonics);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        console.error(parsed.error);
      }
    });

    it('parses and validates data/morphology.json cleanly through MorphologyTopicSchema', () => {
      const parsed = MorphologyTopicSchema.safeParse(rawMorphology);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        console.error(parsed.error);
      }
    });

    it('parses and validates data/vocabulary.json cleanly through VocabularyTopicSchema', () => {
      const parsed = VocabularyTopicSchema.safeParse(rawVocabulary);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        console.error(parsed.error);
      }
    });

    it('parses and validates data/math.json cleanly through MathTopicSchema', () => {
      const parsed = MathTopicSchema.safeParse(rawMath);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        console.error(parsed.error);
      }
    });

    it('validates combined master curriculum via MasterCurriculumSchema', () => {
      const master = {
        version: '1.0.0',
        phonics: rawPhonics,
        morphology: rawMorphology,
        vocabulary: rawVocabulary,
        math: rawMath
      };
      const parsed = MasterCurriculumSchema.safeParse(master);
      expect(parsed.success).toBe(true);
    });

    it('rejects invalid curriculum items with descriptive Zod errors', () => {
      // Invalid fruit type
      const invalidFruit = {
        id: 'bad_fruit',
        pattern: 'vowel_team',
        ruleName: 'ai',
        sound: '/ā/',
        word: 'rain',
        sentence: 'The rain fell.',
        distractorWords: ['ran', 'run'],
        explanation: 'Invalid fruit',
        fruitType: 'dragonfruit' // Not in FruitTypeSchema
      };
      expect(() => PhonicsItemSchema.parse(invalidFruit)).toThrow();

      // Less than 2 distractors
      const tooFewDistractors = {
        id: 'bad_distractors',
        pattern: 'vowel_team',
        ruleName: 'ai',
        sound: '/ā/',
        word: 'rain',
        sentence: 'The rain fell.',
        distractorWords: ['ran'], // Min 2 required
        explanation: 'Too few distractors',
        fruitType: 'apple'
      };
      expect(() => PhonicsItemSchema.parse(tooFewDistractors)).toThrow();
    });
  });

  describe('Topic A: Phonics Dataset Pedagogical Requirements', () => {
    const phonics = PhonicsTopicSchema.parse(rawPhonics);

    it('contains at least 40 curriculum words (has >= 50)', () => {
      expect(phonics.items.length).toBeGreaterThanOrEqual(40);
      expect(phonics.items.length).toBeGreaterThanOrEqual(50);
    });

    it('covers all 9 required vowel teams', () => {
      const rules = new Set(phonics.items.map((i) => i.ruleName));
      const requiredTeams = ['ai', 'ay', 'ea_long_e', 'ea_short_e', 'ee', 'ie', 'oa', 'oe', 'ui', 'ue'];
      for (const team of requiredTeams) {
        expect(rules.has(team), `Missing vowel team: ${team}`).toBe(true);
      }
    });

    it('covers all 5 required r-controlled vowels', () => {
      const rules = new Set(phonics.items.map((i) => i.ruleName));
      const requiredRControlled = ['ar', 'er', 'ir', 'or', 'ur'];
      for (const r of requiredRControlled) {
        expect(rules.has(r), `Missing r-controlled vowel: ${r}`).toBe(true);
      }
    });

    it('explicitly separates /ē/ vs /ĕ/ in "ea" vowel team with distinct sounds and explanations', () => {
      const eaLongItems = phonics.items.filter((i) => i.ruleName === 'ea_long_e');
      const eaShortItems = phonics.items.filter((i) => i.ruleName === 'ea_short_e');

      expect(eaLongItems.length).toBeGreaterThanOrEqual(5);
      expect(eaShortItems.length).toBeGreaterThanOrEqual(5);

      for (const item of eaLongItems) {
        expect(item.sound).toBe('/ē/');
        expect(item.word.includes('ea')).toBe(true);
        expect(item.explanation.toLowerCase()).toContain('/ē/');
      }

      for (const item of eaShortItems) {
        expect(item.sound).toBe('/ĕ/');
        expect(item.word.includes('ea')).toBe(true);
        expect(item.explanation.toLowerCase()).toContain('/ĕ/');
        expect(item.explanation.toLowerCase()).toContain('trickster');
      }

      // Check key exemplars mentioned in brief
      const words = new Set(phonics.items.map((i) => i.word));
      expect(words.has('beach')).toBe(true);
      expect(words.has('bread')).toBe(true);
    });

    it('ensures all phonics distractors are valid and do not equal target word', () => {
      for (const item of phonics.items) {
        expect(item.distractorWords.length).toBeGreaterThanOrEqual(2);
        for (const distractor of item.distractorWords) {
          expect(distractor.toLowerCase()).not.toBe(item.word.toLowerCase());
        }
      }
    });

    it('ensures every phonics fruitType is in FruitTypeSchema', () => {
      for (const item of phonics.items) {
        expect(FruitTypeSchema.safeParse(item.fruitType).success).toBe(true);
      }
    });
  });

  describe('Topic B: Morphology Dataset Pedagogical Requirements', () => {
    const morphology = MorphologyTopicSchema.parse(rawMorphology);

    it('covers all 12 required affixes across prefixes and suffixes', () => {
      const affixes = new Set(morphology.items.map((i) => i.affix));
      const requiredAffixes = [
        're-', 'un-', 'dis-', 'pre-',
        '-s / -es', '-ed', '-ing', '-er',
        '-est', '-ful', '-less', '-ly'
      ];
      for (const affix of requiredAffixes) {
        expect(affixes.has(affix), `Missing affix: ${affix}`).toBe(true);
      }
    });

    it('includes >= 30 distinct base words (has >= 40)', () => {
      const baseWords = new Set(morphology.items.map((i) => i.baseWord.toLowerCase()));
      expect(baseWords.size).toBeGreaterThanOrEqual(30);
      expect(baseWords.size).toBeGreaterThanOrEqual(40);
    });

    it('enforces visual morphological segmentation format e.g. "re + play → replay"', () => {
      const segmentationRegex = /^.+ \+ .+ → .+$/;
      for (const item of morphology.items) {
        expect(item.visualSegmentation).toMatch(segmentationRegex);
        expect(item.visualSegmentation).toContain(item.combinedWord);
      }
    });

    it('ensures all morphology distractors are valid and do not equal combined word', () => {
      for (const item of morphology.items) {
        expect(item.distractorWords.length).toBeGreaterThanOrEqual(2);
        for (const distractor of item.distractorWords) {
          expect(distractor.toLowerCase()).not.toBe(item.combinedWord.toLowerCase());
        }
      }
    });
  });

  describe('Topic C: Vocabulary Dataset Pedagogical Requirements', () => {
    const vocabulary = VocabularyTopicSchema.parse(rawVocabulary);

    it('includes >= 40 synonym/antonym pairs (has >= 40)', () => {
      expect(vocabulary.items.length).toBeGreaterThanOrEqual(40);
    });

    it('includes both synonyms and antonyms with balanced coverage', () => {
      const synonyms = vocabulary.items.filter((i) => i.relationship === 'synonym');
      const antonyms = vocabulary.items.filter((i) => i.relationship === 'antonym');

      expect(synonyms.length).toBeGreaterThanOrEqual(20);
      expect(antonyms.length).toBeGreaterThanOrEqual(20);
    });

    it('contextualizes all vocabulary items in grade-level sentences', () => {
      for (const item of vocabulary.items) {
        expect(item.sentenceContext.length).toBeGreaterThan(10);
        expect(item.explanation.length).toBeGreaterThan(10);
      }
    });

    it('ensures all vocabulary distractors are valid and do not equal match word', () => {
      for (const item of vocabulary.items) {
        expect(item.distractorWords.length).toBeGreaterThanOrEqual(2);
        for (const distractor of item.distractorWords) {
          expect(distractor.toLowerCase()).not.toBe(item.matchWord.toLowerCase());
        }
      }
    });
  });

  describe('Extensible Domain: PPS Grade 2 Math Dataset', () => {
    const math = MathTopicSchema.parse(rawMath);

    it('includes addition, subtraction, and skip counting items', () => {
      const ops = new Set(math.items.map((i) => i.operation));
      expect(ops.has('addition')).toBe(true);
      expect(ops.has('subtraction')).toBe(true);
      expect(ops.has('skip_counting')).toBe(true);
      expect(math.items.length).toBeGreaterThanOrEqual(35);
    });

    it('verifies addition and subtraction calculations are mathematically correct within 20', () => {
      for (const item of math.items) {
        if (item.operation === 'addition') {
          expect(item.operand1 + item.operand2).toBe(item.result);
          expect(item.result).toBeLessThanOrEqual(20);
        } else if (item.operation === 'subtraction') {
          expect(item.operand1 - item.operand2).toBe(item.result);
          expect(item.operand1).toBeLessThanOrEqual(20);
        }
      }
    });

    it('ensures all math distractor results do not equal the correct result', () => {
      for (const item of math.items) {
        expect(item.distractorResults.length).toBeGreaterThanOrEqual(2);
        for (const distractor of item.distractorResults) {
          expect(distractor).not.toBe(item.result);
        }
      }
    });
  });

  describe('CurriculumService Runtime Features', () => {
    const service = new CurriculumService();

    it('loads and validates default curriculum on instantiation', () => {
      const master = service.getMasterCurriculum();
      expect(master).toBeDefined();
      expect(master.phonics.items.length).toBeGreaterThanOrEqual(40);
      expect(master.morphology.items.length).toBeGreaterThanOrEqual(30);
      expect(master.vocabulary.items.length).toBeGreaterThanOrEqual(40);
      expect(master.math.items.length).toBeGreaterThanOrEqual(30);
    });

    it('retrieves topic manifests and level configs', () => {
      const phonicsLevels = service.getLevelsForTopic('phonics');
      expect(phonicsLevels.length).toBe(5);

      const level2 = service.getLevel('phonics', 2);
      expect(level2).toBeDefined();
      expect(level2?.name).toContain("The Trickster 'ea'");
      expect(level2?.scaffoldStage).toBe('discrimination');
    });

    it('retrieves items and explanations by ID', () => {
      const beachItem = service.getItemById('phonics_ea_beach');
      expect(beachItem).toBeDefined();
      expect(beachItem?.fruitType).toBe('peach');

      const explanation = service.getExplanation('phonics_ea_beach');
      expect(explanation).toContain('/ē/');
    });

    it('creates runtime CurriculumItem matching GameScene contract', () => {
      const beachItem = service.getItemById('phonics_ea_beach')!;
      const question = service.createQuestion(beachItem);

      expect(CurriculumItemSchema.safeParse(question).success).toBe(true);
      expect(question.targetAnswer).toBe('beach');
      expect(question.targetFruitType).toBe('peach');
      expect(question.options.length).toBeGreaterThanOrEqual(3);

      const correctOption = question.options.find((o) => o.isCorrect);
      expect(correctOption?.text).toBe('beach');
      expect(correctOption?.fruitType).toBe('peach');

      const wrongOptions = question.options.filter((o) => !o.isCorrect);
      expect(wrongOptions.length).toBeGreaterThanOrEqual(2);
      for (const opt of wrongOptions) {
        expect(opt.text).not.toBe('beach');
      }
    });

    it('generates a full round question set for a level', () => {
      const questions = service.generateQuestionSet('phonics', 1, 10);
      expect(questions.length).toBe(10);
      for (const q of questions) {
        expect(CurriculumItemSchema.safeParse(q).success).toBe(true);
        expect(q.options.some((o) => o.isCorrect)).toBe(true);
      }
    });

    it('generates sound-discriminated questions in Phonics Level 2 (/ē/ vs /ĕ/) matching educator requirements', () => {
      const questions = service.generateQuestionSet('phonics', 2, 12);
      expect(questions.length).toBe(12);

      for (const q of questions) {
        expect(CurriculumItemSchema.safeParse(q).success).toBe(true);
        const correctOpt = q.options.find((o) => o.isCorrect);
        expect(correctOpt).toBeDefined();

        if (q.subTopic === 'ea_long_e') {
          // Long E question
          expect(q.prompt).toContain('/ē/');
          expect(q.prompt).toContain('beach');
          expect(['beach', 'teach', 'leaf', 'dream', 'clean', 'peach']).toContain(correctOpt!.text);

          // Distractor fruits must share the 'ea' pattern (trickster short E words), requiring sound discrimination
          const wrongOpts = q.options.filter((o) => !o.isCorrect);
          for (const wrong of wrongOpts) {
            expect(wrong.text.includes('ea'), `Distractor ${wrong.text} should have 'ea' for sound discrimination`).toBe(true);
            expect(['bread', 'head', 'thread', 'sweat', 'spread', 'heavy']).toContain(wrong.text);
          }
        } else if (q.subTopic === 'ea_short_e') {
          // Trickster short E question
          expect(q.prompt).toContain('/ĕ/');
          expect(q.prompt).toContain('trickster');
          expect(q.prompt).toContain('bread');
          expect(['bread', 'head', 'thread', 'sweat', 'spread', 'heavy']).toContain(correctOpt!.text);

          // Distractor fruits must share the 'ea' pattern (long E words)
          const wrongOpts = q.options.filter((o) => !o.isCorrect);
          for (const wrong of wrongOpts) {
            expect(wrong.text.includes('ea'), `Distractor ${wrong.text} should have 'ea' for sound discrimination`).toBe(true);
            expect(['beach', 'teach', 'leaf', 'dream', 'clean', 'peach']).toContain(wrong.text);
          }
        }
      }
    });

    it('keeps a single consistent prompt across the entire round for all Phonics levels (never flips trickster vs regular mid-round)', () => {
      for (let lvl = 1; lvl <= 5; lvl++) {
        const questions = service.generateQuestionSet('phonics', lvl, 12);
        expect(questions.length).toBe(12);
        const uniquePrompts = new Set(questions.map((q) => q.prompt));
        expect(uniquePrompts.size, `Phonics Level ${lvl} switched prompts mid-round: ${[...uniquePrompts].join(' | ')}`).toBe(1);
      }

      // Explicitly verify both locked modes work cleanly in Level 2 without mixing
      const longRound = service.generateQuestionSet('phonics', 2, 12, undefined, 'ea_long_e');
      expect(longRound.every((q) => q.subTopic === 'ea_long_e')).toBe(true);
      expect(new Set(longRound.map((q) => q.prompt)).size).toBe(1);

      const tricksterRound = service.generateQuestionSet('phonics', 2, 12, undefined, 'ea_short_e');
      expect(tricksterRound.every((q) => q.subTopic === 'ea_short_e')).toBe(true);
      expect(new Set(tricksterRound.map((q) => q.prompt)).size).toBe(1);
    });

    it('generates item-specific prompts in Vocabulary Level 3 rather than blanket text', () => {
      const questions = service.generateQuestionSet('vocabulary', 3, 6);
      for (const q of questions) {
        expect(q.prompt).toMatch(/Catch the word that means the (SAME as|OPPOSITE of) ".*"!/);
      }
    });

    it('preserves exact arithmetic equation prompts in Math', () => {
      const questions = service.generateQuestionSet('math', 1, 6);
      for (const q of questions) {
        expect(q.prompt).toMatch(/\d+\s*\+\s*\d+\s*=\s*\?/);
      }
    });

    it('provides an initialized default singleton instance', () => {
      expect(curriculumService).toBeDefined();
      expect(curriculumService.getMasterCurriculum().version).toBe('1.0.0');
    });
  });

  describe('Strict Answer-Set Accuracy & Unambiguous-Distractor Gate (Grade 2 & Grade 3)', () => {
    const service = new CurriculumService();
    const ALL_G2_TARGET_PATTERNS = [
      'ai', 'ay', 'ee', 'ea', 'ie', 'oa', 'oe', 'ui', 'ue',
      'ar', 'er', 'ir', 'or', 'ur', 'oi', 'oy', 'ou', 'ow', 'oo'
    ];
    const EA_LONG_WORDS = new Set(['beach', 'teach', 'leaf', 'dream', 'clean', 'peach']);
    const EA_SHORT_WORDS = new Set(['bread', 'head', 'thread', 'sweat', 'spread', 'heavy']);

    it('guarantees zero ambiguous distractors across every Grade 2 Phonics item and level', () => {
      const phonics = service.getMasterCurriculum('grade2').phonics;
      for (const item of phonics.items) {
        expect(item.distractorWords).not.toContain(item.word);
        expect(new Set(item.distractorWords).size).toBe(item.distractorWords.length);

        if (item.ruleName === 'ea_long_e') {
          expect(EA_LONG_WORDS.has(item.word), `Expected long /ē/ word: ${item.word}`).toBe(true);
          for (const d of item.distractorWords) {
            expect(EA_SHORT_WORDS.has(d), `ea_long_e distractor "${d}" for "${item.word}" must be a short /ĕ/ word`).toBe(true);
          }
        } else if (item.ruleName === 'ea_short_e') {
          expect(EA_SHORT_WORDS.has(item.word), `Expected short /ĕ/ word: ${item.word}`).toBe(true);
          for (const d of item.distractorWords) {
            expect(EA_LONG_WORDS.has(d), `ea_short_e distractor "${d}" for "${item.word}" must be a long /ē/ word`).toBe(true);
          }
        } else {
          for (const d of item.distractorWords) {
            const lower = d.toLowerCase();
            for (const pat of ALL_G2_TARGET_PATTERNS) {
              expect(
                lower.includes(pat),
                `Ambiguous distractor "${d}" on ${item.id} (target="${item.word}") contains pattern "${pat}"`
              ).toBe(false);
            }
          }
        }
      }
    });

    it('guarantees zero ambiguous distractors across every Grade 3 Phonics item', () => {
      const phonics = service.getMasterCurriculum('grade3').phonics;
      const forbiddenDiphthongs = ['oi', 'oy', 'ou', 'ow'];
      const forbiddenSilent = ['kn', 'wr', 'mb', 'gn'];

      for (const item of phonics.items) {
        expect(item.distractorWords).not.toContain(item.word);
        expect(new Set(item.distractorWords).size).toBe(item.distractorWords.length);

        for (const d of item.distractorWords) {
          const lower = d.toLowerCase();
          for (const pat of [...forbiddenDiphthongs, ...forbiddenSilent]) {
            expect(
              lower.includes(pat),
              `Ambiguous Grade 3 distractor "${d}" on ${item.id} contains "${pat}"`
            ).toBe(false);
          }
          if (item.ruleName === 'soft_c' || item.ruleName === 'soft_g') {
            expect(/(?:ci|ce|cy|gi|ge|gy)/.test(lower), `Soft c/g distractor "${d}" on ${item.id} is ambiguous`).toBe(false);
          }
        }
      }
    });

    it('guarantees zero ambiguous or target-affix-colliding distractors across Grade 2 & Grade 3 Morphology', () => {
      const g2L3Suffixes = ['s', 'es', 'ed', 'ing'];
      const g2L4Suffixes = ['er', 'est', 'ful', 'less', 'ly'];
      const g2L3Affixes = new Set(['-s / -es', '-ed', '-ing']);
      const g2L4Affixes = new Set(['-er', '-est', '-ful', '-less', '-ly']);

      for (const grade of ['grade2', 'grade3'] as const) {
        const morph = service.getMasterCurriculum(grade).morphology;
        for (const item of morph.items) {
          expect(item.distractorWords).not.toContain(item.combinedWord);
          expect(new Set(item.distractorWords).size).toBe(item.distractorWords.length);

          // visualSegmentation right-hand side must match combinedWord exactly
          const rhs = item.visualSegmentation.split('→')[1]?.trim();
          expect(rhs, `Segmentation mismatch on ${item.id}`).toBe(item.combinedWord);

          for (const d of item.distractorWords) {
            const lower = d.toLowerCase();
            // Prefix items: distractor must not start with the item's own prefix
            if (item.affix.endsWith('-')) {
              const prefix = item.affix.slice(0, -1).toLowerCase();
              expect(
                lower.startsWith(prefix),
                `Ambiguous morphology distractor "${d}" on ${item.id} starts with prefix "${prefix}"`
              ).toBe(false);
            }
            // Suffix items: distractor must not end with the item's own suffix
            if (item.affix.startsWith('-')) {
              const suffixes = item.affix
                .split('/')
                .map((s) => s.trim().replace(/^-/, '').toLowerCase());
              for (const suf of suffixes) {
                expect(
                  lower.endsWith(suf),
                  `Ambiguous morphology distractor "${d}" on ${item.id} ends with suffix "${suf}"`
                ).toBe(false);
              }
            }
            // Grade 2 Level 3 & Level 4 mixed-suffix levels: no distractor may carry any target suffix of that level
            if (grade === 'grade2' && g2L3Affixes.has(item.affix)) {
              for (const suf of g2L3Suffixes) {
                expect(
                  lower.endsWith(suf),
                  `Level 3 suffix collision: "${d}" on ${item.id} ends with "-${suf}"`
                ).toBe(false);
              }
            }
            if (grade === 'grade2' && g2L4Affixes.has(item.affix)) {
              for (const suf of g2L4Suffixes) {
                expect(
                  lower.endsWith(suf),
                  `Level 4 suffix collision: "${d}" on ${item.id} ends with "-${suf}"`
                ).toBe(false);
              }
            }
          }
        }
      }
    });

    it('guarantees zero ambiguous or conflicting options across Grade 2 & Grade 3 Vocabulary', () => {
      for (const grade of ['grade2', 'grade3'] as const) {
        const vocab = service.getMasterCurriculum(grade).vocabulary;
        // Build known synonym/antonym sets per targetWord to ensure no valid match appears as a distractor
        const validMatchesByKey = new Map<string, Set<string>>();
        for (const item of vocab.items) {
          const key = `${item.relationship}:${item.targetWord.toLowerCase()}`;
          if (!validMatchesByKey.has(key)) validMatchesByKey.set(key, new Set());
          validMatchesByKey.get(key)!.add(item.matchWord.toLowerCase());
        }

        for (const item of vocab.items) {
          const matchLower = item.matchWord.toLowerCase();
          const targetLower = item.targetWord.toLowerCase();
          const lowerDists = item.distractorWords.map((d) => d.toLowerCase());

          expect(lowerDists).not.toContain(matchLower);
          expect(lowerDists).not.toContain(targetLower);
          expect(new Set(lowerDists).size).toBe(lowerDists.length);

          const key = `${item.relationship}:${targetLower}`;
          const knownValid = validMatchesByKey.get(key) ?? new Set();
          for (const d of lowerDists) {
            expect(
              knownValid.has(d),
              `Ambiguous vocab distractor "${d}" on ${item.id} is also a valid ${item.relationship} for "${item.targetWord}"`
            ).toBe(false);
          }
        }
      }
    });

    it('guarantees 100% exact arithmetic, skip counting, and rounding across Grade 2 and Grade 3 Math', () => {
      for (const grade of ['grade2', 'grade3'] as const) {
        const math = service.getMasterCurriculum(grade).math;
        for (const item of math.items) {
          expect(item.distractorResults).not.toContain(item.result);
          expect(new Set(item.distractorResults).size).toBe(item.distractorResults.length);

          const arithMatch = item.prompt.match(/(\d+)\s*([+\-×÷])\s*(\d+)/);
          if (arithMatch) {
            const a = Number(arithMatch[1]);
            const op = arithMatch[2];
            const b = Number(arithMatch[3]);
            const expected = op === '+' ? a + b : op === '-' ? a - b : op === '×' ? a * b : a / b;
            expect(item.result, `Wrong math result on ${item.id}: ${item.prompt}`).toBe(expected);
          }

          const skipMatch = item.prompt.match(/Skip count by (\d+):\s*([\d,\s]+),\s*\[\s*\?\s*\]/);
          if (skipMatch) {
            const step = Number(skipMatch[1]);
            const nums = skipMatch[2]!.split(',').map((n) => Number(n.trim()));
            for (let i = 1; i < nums.length; i++) {
              expect(nums[i]! - nums[i - 1]!, `Inconsistent skip sequence on ${item.id}`).toBe(step);
            }
            expect(item.result, `Wrong skip-count answer on ${item.id}`).toBe(nums[nums.length - 1]! + step);
          }

          const roundMatch = item.prompt.match(/Round (\d+) to nearest (\d+)/);
          if (roundMatch) {
            const value = Number(roundMatch[1]);
            const base = Number(roundMatch[2]);
            const expected = Math.round(value / base) * base;
            expect(item.result, `Wrong rounding answer on ${item.id}: ${item.prompt}`).toBe(expected);
          }
        }
      }
    });

    it('guarantees strictly 1 correct option and 0 duplicate texts in every generated question across all topics & grades', () => {
      for (const grade of ['grade2', 'grade3'] as const) {
        service.setGrade(grade);
        for (const topic of ['phonics', 'morphology', 'vocabulary', 'math'] as const) {
          for (let lvl = 1; lvl <= 5; lvl++) {
            const questions = service.generateQuestionSet(topic, lvl, 10);
            for (const q of questions) {
              const correctOpts = q.options.filter((o) => o.isCorrect);
              expect(correctOpts.length, `${grade} ${topic} L${lvl} ${q.id} must have exactly 1 correct option`).toBe(1);
              const texts = q.options.map((o) => o.text.toLowerCase());
              expect(new Set(texts).size, `${grade} ${topic} L${lvl} ${q.id} has duplicate option texts: ${texts.join(', ')}`).toBe(texts.length);
            }
          }
        }
      }
      service.setGrade('grade2');
    });
  });
});
