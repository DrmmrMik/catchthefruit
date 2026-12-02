/**
 * Curriculum Service - Data loader, runtime Zod validator, and Question Generator
 * 
 * Strict STACK.md compliance:
 * - Zero hardcoded curriculum in source code
 * - All content loaded from external JSON and validated with Zod at startup
 * - Generates structured questions (CurriculumItem) for GameScene
 * - Provides explanation lookups for teaching cards
 */
import {
  FruitType,
  FruitTypeSchema,
  GradeLevel,
  TopicType,
  PhonicsTopicSchema,
  MorphologyTopicSchema,
  VocabularyTopicSchema,
  MathTopicSchema,
  MasterCurriculumSchema,
  MasterCurriculum,
  PhonicsTopic,
  MorphologyTopic,
  VocabularyTopic,
  MathTopic,
  PhonicsItem,
  MorphologyItem,
  VocabularyItem,
  MathItem,
  LevelConfig,
  CurriculumItem,
  OptionItem
} from '../schema/curriculum.schema';

import rawPhonics from '../../data/phonics.json';
import rawMorphology from '../../data/morphology.json';
import rawVocabulary from '../../data/vocabulary.json';
import rawMath from '../../data/math.json';

import rawG3Phonics from '../../data/grade3/phonics.json';
import rawG3Morphology from '../../data/grade3/morphology.json';
import rawG3Vocabulary from '../../data/grade3/vocabulary.json';
import rawG3Math from '../../data/grade3/math.json';

const ALL_FRUIT_TYPES = FruitTypeSchema.options;

export class CurriculumService {
  private curricula: Record<GradeLevel, MasterCurriculum> = {} as Record<GradeLevel, MasterCurriculum>;
  private activeGrade: GradeLevel = 'grade2';
  private masterCurriculum!: MasterCurriculum;
  private itemsById: Map<string, PhonicsItem | MorphologyItem | VocabularyItem | MathItem> = new Map();

  constructor(customCurriculum?: MasterCurriculum) {
    if (customCurriculum) {
      this.setCurriculum(customCurriculum);
    } else {
      this.loadDefaultCurriculum();
    }
  }

  /**
   * Loads and validates default external JSON datasets for Grade 2 and Grade 3 through Zod schemas.
   * Throws ZodError immediately if any dataset fails validation.
   */
  public loadDefaultCurriculum(): MasterCurriculum {
    const grade2 = MasterCurriculumSchema.parse({
      version: '1.0.0',
      phonics: PhonicsTopicSchema.parse(rawPhonics),
      morphology: MorphologyTopicSchema.parse(rawMorphology),
      vocabulary: VocabularyTopicSchema.parse(rawVocabulary),
      math: MathTopicSchema.parse(rawMath)
    });

    const grade3 = MasterCurriculumSchema.parse({
      version: '1.0.0',
      phonics: PhonicsTopicSchema.parse(rawG3Phonics),
      morphology: MorphologyTopicSchema.parse(rawG3Morphology),
      vocabulary: VocabularyTopicSchema.parse(rawG3Vocabulary),
      math: MathTopicSchema.parse(rawG3Math)
    });

    this.curricula = { grade2, grade3 };
    this.activeGrade = 'grade2';
    this.setCurriculum(grade2, 'grade2');
    this.indexCurriculumItems(grade3);
    return this.masterCurriculum;
  }

  private indexCurriculumItems(curriculum: MasterCurriculum): void {
    for (const item of curriculum.phonics.items) {
      this.itemsById.set(item.id, item);
    }
    for (const item of curriculum.morphology.items) {
      this.itemsById.set(item.id, item);
    }
    for (const item of curriculum.vocabulary.items) {
      this.itemsById.set(item.id, item);
    }
    for (const item of curriculum.math.items) {
      this.itemsById.set(item.id, item);
    }
  }

  /**
   * Switches active grade level ('grade2' | 'grade3')
   */
  public setGrade(grade: GradeLevel): void {
    this.activeGrade = grade;
    if (this.curricula[grade]) {
      this.masterCurriculum = this.curricula[grade];
    }
  }

  public getGrade(): GradeLevel {
    return this.activeGrade;
  }

  /**
   * Sets and indexes an externally provided, validated MasterCurriculum
   */
  public setCurriculum(curriculum: MasterCurriculum, grade: GradeLevel = this.activeGrade): void {
    const parsed = MasterCurriculumSchema.parse(curriculum);
    this.curricula[grade] = parsed;
    if (grade === this.activeGrade) {
      this.masterCurriculum = parsed;
    }
    if (grade === 'grade2' && !this.curricula.grade3) {
      this.itemsById.clear();
    }
    this.indexCurriculumItems(parsed);
  }

  /**
   * Returns the complete validated MasterCurriculum object for the active (or specified) grade
   */
  public getMasterCurriculum(grade?: GradeLevel): MasterCurriculum {
    const target = grade ?? this.activeGrade;
    return this.curricula[target] ?? this.masterCurriculum;
  }

  /**
   * Returns topic-specific manifest
   */
  public getTopic(topic: TopicType, grade?: GradeLevel): PhonicsTopic | MorphologyTopic | VocabularyTopic | MathTopic {
    const curr = this.getMasterCurriculum(grade);
    switch (topic) {
      case 'phonics':
        return curr.phonics;
      case 'morphology':
        return curr.morphology;
      case 'vocabulary':
        return curr.vocabulary;
      case 'math':
        return curr.math;
    }
  }

  /**
   * Returns all level configs for a given topic
   */
  public getLevelsForTopic(topic: TopicType, grade?: GradeLevel): LevelConfig[] {
    return this.getTopic(topic, grade).levels;
  }

  /**
   * Returns a specific level config for a given topic and levelNumber
   */
  public getLevel(topic: TopicType, levelNumber: number, grade?: GradeLevel): LevelConfig | undefined {
    const levels = this.getLevelsForTopic(topic, grade);
    return levels.find((l) => l.levelNumber === levelNumber);
  }

  /**
   * Returns all items for a given topic
   */
  public getItemsForTopic(topic: TopicType, grade?: GradeLevel): (PhonicsItem | MorphologyItem | VocabularyItem | MathItem)[] {
    return this.getTopic(topic, grade).items;
  }

  /**
   * Look up any item by its unique ID
   */
  public getItemById(id: string): (PhonicsItem | MorphologyItem | VocabularyItem | MathItem) | undefined {
    return this.itemsById.get(id);
  }

  /**
   * Look up teaching explanation for a given item ID (used by TeachingCard after mistakes)
   */
  public getExplanation(itemId: string): string | undefined {
    const item = this.itemsById.get(itemId);
    return item?.explanation;
  }

  /**
   * Unbiased Fisher-Yates shuffle (replaces biased .sort(() => 0.5 - Math.random()))
   */
  public static fisherYatesShuffle<T>(items: readonly T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    return arr;
  }

  /**
   * Generates a randomized list of distinct fruit types excluding the given one
   */
  private getDistractorFruitTypes(excluded: FruitType, count: number): FruitType[] {
    const available = ALL_FRUIT_TYPES.filter((f) => f !== excluded);
    const shuffled = CurriculumService.fisherYatesShuffle(available);
    return shuffled.slice(0, count);
  }

  /**
   * Converts a curriculum item into a runtime CurriculumItem with options for GameScene
   */
  public createQuestion(
    item: PhonicsItem | MorphologyItem | VocabularyItem | MathItem,
    levelPrompt?: string,
    levelSpokenPrompt?: string
  ): CurriculumItem {
    let subTopic = '';
    let prompt = levelPrompt || '';
    let spokenPrompt = levelSpokenPrompt || prompt;
    let targetAnswer = '';
    const targetFruitType: FruitType = item.fruitType;
    const options: OptionItem[] = [];

    if ('ruleName' in item) {
      // PhonicsItem
      subTopic = item.ruleName;
      targetAnswer = item.word;

      // In sound-discrimination levels (e.g. ea_long_e vs ea_short_e), the prompt must explicitly
      // state which sound is being tested so the prompt matches the target answer!
      if (item.ruleName === 'ea_long_e') {
        prompt = "Catch words where 'ea' says /ē/ like beach!";
        spokenPrompt = prompt;
      } else if (item.ruleName === 'ea_short_e') {
        prompt = "Catch the trickster word where 'ea' says /ĕ/ like bread!";
        spokenPrompt = prompt;
      } else if (!prompt) {
        prompt = `Catch words with '${item.ruleName}' that say ${item.sound} (like ${item.word})!`;
        spokenPrompt = prompt;
      }

      options.push({
        text: item.word,
        fruitType: item.fruitType,
        isCorrect: true,
        explanation: item.explanation
      });

      const distractorFruits = this.getDistractorFruitTypes(item.fruitType, item.distractorWords.length);
      item.distractorWords.forEach((dw, idx) => {
        const fruit = distractorFruits[idx] ?? 'lemon';
        const distractorItem = this.getItemsForTopic('phonics').find(
          (pi) => 'word' in pi && pi.word.toLowerCase() === dw.toLowerCase()
        );
        const distractorExplanation = distractorItem?.explanation || item.explanation;
        options.push({
          text: dw,
          fruitType: fruit,
          isCorrect: false,
          explanation: distractorExplanation
        });
      });

      return {
        id: item.id,
        topic: 'phonics',
        subTopic,
        prompt,
        spokenPrompt,
        targetAnswer,
        targetFruitType,
        options,
        explanation: item.explanation
      };
    } else if ('affix' in item) {
      // MorphologyItem
      subTopic = item.affix;
      targetAnswer = item.combinedWord;
      prompt = `Catch: ${item.visualSegmentation}`;
      spokenPrompt = `Catch ${item.combinedWord}!`;

      options.push({
        text: item.combinedWord,
        fruitType: item.fruitType,
        isCorrect: true,
        explanation: item.explanation
      });

      const distractorFruits = this.getDistractorFruitTypes(item.fruitType, item.distractorWords.length);
      item.distractorWords.forEach((dw, idx) => {
        const fruit = distractorFruits[idx] ?? 'grape';
        options.push({
          text: dw,
          fruitType: fruit,
          isCorrect: false,
          explanation: item.explanation
        });
      });

      return {
        id: item.id,
        topic: 'morphology',
        subTopic,
        prompt,
        spokenPrompt,
        targetAnswer,
        targetFruitType,
        options,
        explanation: item.explanation
      };
    } else if ('relationship' in item) {
      // VocabularyItem
      subTopic = item.relationship;
      targetAnswer = item.matchWord;
      if (item.relationship === 'homophone') {
        prompt = `Homophone for "${item.targetWord}"!`;
        spokenPrompt = `Catch the homophone that means ${item.targetWord}! ${item.sentenceContext}`;
      } else if (item.relationship === 'context_clue') {
        prompt = `Clue: "${item.targetWord}" means...`;
        spokenPrompt = `${item.sentenceContext} What does ${item.targetWord.split(' ')[0]} mean?`;
      } else {
        const relLabel = item.relationship === 'synonym' ? 'SAME as' : 'OPPOSITE of';
        prompt = `Catch the word that means the ${relLabel} "${item.targetWord}"!`;
        spokenPrompt = `Catch the word that means the ${relLabel} ${item.targetWord}! ${item.sentenceContext}`;
      }

      options.push({
        text: item.matchWord,
        fruitType: item.fruitType,
        isCorrect: true,
        explanation: item.explanation
      });

      const distractorFruits = this.getDistractorFruitTypes(item.fruitType, item.distractorWords.length);
      item.distractorWords.forEach((dw, idx) => {
        const fruit = distractorFruits[idx] ?? 'plum';
        options.push({
          text: dw,
          fruitType: fruit,
          isCorrect: false,
          explanation: item.explanation
        });
      });

      return {
        id: item.id,
        topic: 'vocabulary',
        subTopic,
        prompt,
        spokenPrompt,
        targetAnswer,
        targetFruitType,
        options,
        explanation: item.explanation
      };
    } else {
      // MathItem
      subTopic = item.operation;
      targetAnswer = String(item.result);
      prompt = item.prompt;
      spokenPrompt = item.prompt.replace('?', 'what number?');

      options.push({
        text: String(item.result),
        fruitType: item.fruitType,
        isCorrect: true,
        explanation: item.explanation
      });

      const distractorFruits = this.getDistractorFruitTypes(item.fruitType, item.distractorResults.length);
      item.distractorResults.forEach((dr, idx) => {
        const fruit = distractorFruits[idx] ?? 'kiwi';
        options.push({
          text: String(dr),
          fruitType: fruit,
          isCorrect: false,
          explanation: item.explanation
        });
      });

      return {
        id: item.id,
        topic: 'math',
        subTopic,
        prompt,
        spokenPrompt,
        targetAnswer,
        targetFruitType,
        options,
        explanation: item.explanation
      };
    }
  }

  /**
   * Generates a round's worth of questions for a specific topic and level.
   * When errorStats is provided, previously missed patterns/words receive gentle spaced-repetition priority.
   */
  public generateQuestionSet(
    topic: TopicType,
    levelNumber: number,
    count?: number,
    errorStats?: { patternErrors?: Record<string, number>; wordErrors?: Record<string, number> },
    lockedSubTopic?: string
  ): CurriculumItem[] {
    const level = this.getLevel(topic, levelNumber);
    const items = this.getItemsForTopic(topic);
    const targetCount = count ?? (level?.itemsRequired ?? 10);

    // Filter by targetPatterns if level defines them
    let pool = items;
    if (level?.targetPatterns && level.targetPatterns.length > 0) {
      const patterns = new Set(level.targetPatterns);
      const filtered = items.filter((item) => {
        if ('ruleName' in item) {
          return patterns.has(item.ruleName);
        }
        if ('affix' in item) {
          return patterns.has(item.affix);
        }
        if ('relationship' in item) {
          return patterns.has(item.relationship);
        }
        if ('operation' in item) {
          return patterns.has(item.operation);
        }
        return true;
      });
      if (filtered.length > 0) {
        pool = filtered;
      }
    }

    // Phonics single-rule-per-round invariant: never flip mid-round between opposing rules
    // (e.g. regular long /ē/ 'ea' vs trickster short /ĕ/ 'ea').
    if (topic === 'phonics') {
      const ruleNames = new Set(
        pool.map((i) => ('ruleName' in i ? i.ruleName : '')).filter(Boolean)
      );
      const hasBothEa = ruleNames.has('ea_long_e') && ruleNames.has('ea_short_e');
      if (hasBothEa) {
        if (ruleNames.size > 2) {
          // Mixed/Boss level: exclude opposing ea_long_e/ea_short_e items that would hijack the level prompt mid-round
          const nonOpposing = pool.filter(
            (i) => !('ruleName' in i) || (i.ruleName !== 'ea_long_e' && i.ruleName !== 'ea_short_e')
          );
          if (nonOpposing.length > 0) {
            pool = nonOpposing;
          }
        } else {
          // Dedicated 'ea' discrimination level: lock the entire round to ONE consistent rule
          const chosenRule =
            lockedSubTopic === 'ea_long_e' || lockedSubTopic === 'ea_short_e'
              ? lockedSubTopic
              : Math.random() < 0.5
                ? 'ea_long_e'
                : 'ea_short_e';
          const lockedPool = pool.filter((i) => 'ruleName' in i && i.ruleName === chosenRule);
          if (lockedPool.length > 0) {
            pool = lockedPool;
          }
        }
      }
    }

    // Spaced-repetition weighting: prioritize up to ~35% of the round with previously missed items/patterns
    const wordErrors = errorStats?.wordErrors ?? {};
    const patternErrors = errorStats?.patternErrors ?? {};
    const hasErrors = Object.keys(wordErrors).length > 0 || Object.keys(patternErrors).length > 0;

    let orderedPool: (PhonicsItem | MorphologyItem | VocabularyItem | MathItem)[];
    if (hasErrors) {
      const reviewItems: (PhonicsItem | MorphologyItem | VocabularyItem | MathItem)[] = [];
      const freshItems: (PhonicsItem | MorphologyItem | VocabularyItem | MathItem)[] = [];

      for (const item of pool) {
        const keyWord =
          'word' in item
            ? item.word
            : 'combinedWord' in item
            ? item.combinedWord
            : 'matchWord' in item
            ? item.matchWord
            : String(item.result);
        const keyPattern =
          'ruleName' in item
            ? item.ruleName
            : 'affix' in item
            ? item.affix
            : 'relationship' in item
            ? item.relationship
            : item.operation;

        if ((wordErrors[keyWord] ?? 0) > 0 || (patternErrors[keyPattern] ?? 0) > 0) {
          reviewItems.push(item);
        } else {
          freshItems.push(item);
        }
      }

      const shuffledReview = CurriculumService.fisherYatesShuffle(reviewItems);
      const shuffledFresh = CurriculumService.fisherYatesShuffle(freshItems);
      const maxReview = Math.min(shuffledReview.length, Math.max(2, Math.floor(targetCount * 0.35)));
      orderedPool = CurriculumService.fisherYatesShuffle([
        ...shuffledReview.slice(0, maxReview),
        ...shuffledFresh,
        ...shuffledReview.slice(maxReview)
      ]);
    } else {
      orderedPool = CurriculumService.fisherYatesShuffle(pool);
    }

    const selected: (PhonicsItem | MorphologyItem | VocabularyItem | MathItem)[] = [];

    // Fill up to targetCount (repeating if pool is smaller than required, avoiding immediate back-to-back duplicate)
    let idx = 0;
    while (selected.length < targetCount) {
      const item = orderedPool[idx % orderedPool.length];
      if (item) {
        if (
          selected.length > 0 &&
          orderedPool.length > 1 &&
          selected[selected.length - 1]?.id === item.id
        ) {
          const alt = orderedPool[(idx + 1) % orderedPool.length];
          if (alt) selected.push(alt);
        } else {
          selected.push(item);
        }
      }
      idx++;
    }

    return selected.map((item) =>
      this.createQuestion(item, level?.prompt, level?.spokenPrompt)
    );
  }
}

// Singleton instance export for game-wide usage
export const curriculumService = new CurriculumService();
