import Phaser from 'phaser';
import { GradeLevel, TopicType, CurriculumItem, OptionItem } from '../schema/curriculum.schema';
import { curriculumService, CurriculumService } from '../services/curriculum.service';
import { storageService, isMasteryAchieved, calculateStars, isReducedMotionActive } from '../services/storage.service';
import { audioService } from '../services/audio.service';
import { HUD } from '../ui/HUD';
import { TeachingCard } from '../ui/TeachingCard';
import { LevelIntroModal } from '../ui/LevelIntroModal';
import {
  applyHiDpiCamera,
  computeFallSpeed,
  fitCoverRect,
  getLogicalViewport,
  getViewportMetrics
} from '../ui/layout';
import {
  THEME_COLORS,
  createCrispText,
  createPillButton,
  drawOrchardTag,
  drawStoryCard
} from '../ui/theme';

export interface GameSceneData {
  topic: TopicType;
  levelNumber: number;
  grade?: GradeLevel;
  skipIntro?: boolean;
}

interface ActiveFruit {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  option: OptionItem;
  question: CurriculumItem;
  speed: number;
  isCaught: boolean;
  hasMissed: boolean;
}

export class GameScene extends Phaser.Scene {
  private topic: TopicType = 'phonics';
  private levelNumber: number = 1;
  private grade: GradeLevel = 'grade2';
  private skipIntro: boolean = false;

  private hud!: HUD;
  private bgImage?: Phaser.GameObjects.Image;
  private basket!: Phaser.GameObjects.Image;
  private princess!: Phaser.GameObjects.Sprite;
  private questions: CurriculumItem[] = [];
  private currentQuestionIndex: number = 0;
  private activeFruits: ActiveFruit[] = [];

  private score: number = 0;
  private combo: number = 0;
  private totalAttempts: number = 0;
  private correctAttempts: number = 0;
  private isPaused: boolean = false;
  private isRemediating: boolean = false;
  private reducedMotion: boolean = false;
  private fallDurationMs: number = 2800;
  private roundCoinsEarned: number = 0;
  private lastCorrectLane: number = -1;
  private sameLaneStreak: number = 0;

  private waveSpawnTimer?: Phaser.Time.TimerEvent;
  private pauseOverlay?: Phaser.GameObjects.Container;
  private resizeHandler?: () => void;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA?: Phaser.Input.Keyboard.Key;
  private keyD?: Phaser.Input.Keyboard.Key;

  constructor() {
    super({ key: 'GameScene' });
  }

  init(data: GameSceneData): void {
    this.topic = data.topic || 'phonics';
    this.levelNumber = data.levelNumber || 1;
    this.grade = data.grade ?? curriculumService.getGrade();
    curriculumService.setGrade(this.grade);
    this.skipIntro = Boolean(data.skipIntro);
    this.score = 0;
    this.combo = 0;
    this.totalAttempts = 0;
    this.correctAttempts = 0;
    this.currentQuestionIndex = 0;
    this.activeFruits = [];
    this.isPaused = false;
    this.isRemediating = false;
    this.reducedMotion = isReducedMotionActive(false);
    this.fallDurationMs = 2800;
    this.roundCoinsEarned = 0;
    this.lastCorrectLane = -1;
    this.sameLaneStreak = 0;
    this.bgImage = undefined;

    if (this.waveSpawnTimer) {
      this.waveSpawnTimer.remove();
      this.waveSpawnTimer = undefined;
    }
    if (this.pauseOverlay) {
      this.pauseOverlay.destroy();
      this.pauseOverlay = undefined;
    }
  }

  private updateBackdrop(width: number, height: number): void {
    const isLandscape = width > height;
    const bgKey =
      isLandscape && this.textures.exists('background-landscape')
        ? 'background-landscape'
        : this.textures.exists('background')
          ? 'background'
          : '';

    if (bgKey) {
      if (!this.bgImage) {
        this.bgImage = this.add.image(width / 2, height / 2, bgKey).setDepth(0);
      } else if (this.bgImage.texture.key !== bgKey) {
        this.bgImage.setTexture(bgKey);
      }
      const tex = this.textures.get(bgKey).getSourceImage();
      const cover = fitCoverRect(
        tex.width || (isLandscape ? 480 : 240),
        tex.height || (isLandscape ? 270 : 400),
        width,
        height
      );
      this.bgImage.x = cover.x + cover.width / 2;
      this.bgImage.y = cover.y + cover.height / 2;
      this.bgImage.setDisplaySize(cover.width, cover.height);
    } else {
      this.cameras.main.setBackgroundColor('#e0f2fe');
      const grass = this.add.graphics();
      grass.fillStyle(0x86efac, 1);
      grass.fillRect(0, height - 90, width, 90);
      grass.fillStyle(0x4ade80, 1);
      grass.fillRect(0, height - 90, width, 8);
    }
  }

  private getBasketY(height: number): number {
    return height < 520 ? height - 34 : height - 46;
  }

  private getPrincessY(height: number): number {
    return this.getBasketY(height) - 26;
  }

  create(): void {
    applyHiDpiCamera(this);
    const { width, height } = getLogicalViewport(this);
    const metrics = getViewportMetrics(width, height);

    // Magical Royal Orchard Backdrop (dedicated landscape art when wide, portrait art when tall)
    this.updateBackdrop(width, height);

    // Fixed-timestep Arcade Physics
    this.physics.world.fixedStep = true;

    // Load curriculum question set for this level (12 items)
    this.questions = curriculumService.generateQuestionSet(this.topic, this.levelNumber, 12);
    const levelConfig = curriculumService.getLevel(this.topic, this.levelNumber);
    // Scaffolded fall duration
    this.fallDurationMs = levelConfig?.fallSpeedDurationMs ?? 2800;

    const initialQuestion = this.questions[0];

    // Instantiate HUD with crisp controls and target prompt banner
    this.hud = new HUD(this, {
      score: this.score,
      combo: this.combo,
      stars: 0,
      prompt: initialQuestion?.prompt ?? 'Catch the Fruit!',
      subtext: 'Tap the fruit or catch with basket',
      onPause: () => this.togglePause()
    });

    // Synchronize reduced motion preference and spaced repetition from storage
    storageService.getProgress().then((progress) => {
      this.reducedMotion = isReducedMotionActive(progress.settings?.reducedMotion);
      if (!this.reducedMotion) {
        const vp = getLogicalViewport(this);
        this.createCozyAtmosphere(vp.width, vp.height);
      }
      // If wave 1 hasn't spawned yet and error history exists, apply spaced repetition weighting
      if (
        this.currentQuestionIndex === 0 &&
        progress.errorStats &&
        (Object.keys(progress.errorStats.wordErrors).length > 0 ||
          Object.keys(progress.errorStats.patternErrors).length > 0)
      ) {
        this.questions = curriculumService.generateQuestionSet(
          this.topic,
          this.levelNumber,
          12,
          progress.errorStats,
          initialQuestion?.subTopic
        );
      }
    });

    // Princess Penelope Character Sprite standing on the orchard path (behind basket)
    const princessH = metrics.isCompactHeight ? 84 : 108;
    const princessW = Math.round(princessH * (80 / 108));
    this.princess = this.add.sprite(width / 2, this.getPrincessY(height), 'atlas', 'princess-idle-1');
    this.princess.setDisplaySize(princessW, princessH);
    this.princess.setDepth(50);
    if (!this.reducedMotion && this.anims.exists('princess-idle')) {
      this.princess.play('princess-idle');
    }

    // Interactive Royal Basket held by Princess Penelope
    const basketW = metrics.isCompactHeight ? 84 : 96;
    const basketH = metrics.isCompactHeight ? 48 : 56;
    this.basket = this.add.image(width / 2, this.getBasketY(height), 'atlas', 'basket');
    this.basket.setDisplaySize(basketW, basketH);
    this.basket.setDepth(60);
    this.basket.setInteractive({ draggable: true });

    const clampBasketX = (rawX: number): number => {
      const vp = getLogicalViewport(this);
      const m = getViewportMetrics(vp.width, vp.height);
      return Phaser.Math.Clamp(rawX, m.playfield.left + 55, m.playfield.right - 55);
    };

    this.input.on('drag', (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject, dragX: number) => {
      if (gameObject === this.basket && !this.isPaused && !this.isRemediating) {
        const clampedX = clampBasketX(dragX);
        this.basket.x = clampedX;
        if (this.princess) this.princess.x = clampedX;
      }
    });

    // Tap to move basket directly in lower thumb-zone (pointer.y > curH - 140 in logical CSS coords)
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const { height: curH } = getLogicalViewport(this);
      const px = pointer.worldX ?? pointer.x;
      const py = pointer.worldY ?? pointer.y;
      if (py > curH - 140 && !this.isPaused && !this.isRemediating) {
        const clampedX = clampBasketX(px);
        this.basket.x = clampedX;
        if (this.princess) this.princess.x = clampedX;
      }
    });

    // Touch pointer drag across lower thumb-zone (pointer.y > curH - 140 in logical CSS coords)
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const { height: curH } = getLogicalViewport(this);
      const px = pointer.worldX ?? pointer.x;
      const py = pointer.worldY ?? pointer.y;
      if (pointer.isDown && py > curH - 140 && !this.isPaused && !this.isRemediating) {
        const clampedX = clampBasketX(px);
        this.basket.x = clampedX;
        if (this.princess) this.princess.x = clampedX;
      }
    });

    // Live resize reflow for portrait <-> landscape rotation
    this.resizeHandler = () => {
      if (!this.scene.isActive('GameScene')) return;
      applyHiDpiCamera(this);
      const { width: w, height: h } = getLogicalViewport(this);
      const m = getViewportMetrics(w, h);
      this.updateBackdrop(w, h);
      this.hud.layout(w, h);
      if (this.basket && this.basket.active) {
        const bw = m.isCompactHeight ? 84 : 96;
        const bh = m.isCompactHeight ? 48 : 56;
        this.basket.setDisplaySize(bw, bh);
        this.basket.setPosition(clampBasketX(this.basket.x), this.getBasketY(h));
      }
      if (this.princess && this.princess.active) {
        const ph = m.isCompactHeight ? 84 : 108;
        const pw = Math.round(ph * (80 / 108));
        this.princess.setDisplaySize(pw, ph);
        this.princess.setPosition(this.basket.x, this.getPrincessY(h));
      }
      if (this.pauseOverlay && this.pauseOverlay.active) {
        this.pauseOverlay.setPosition(w / 2, h / 2);
      }
    };
    this.scale?.on?.('resize', this.resizeHandler);
    this.events?.once?.('shutdown', () => {
      if (this.resizeHandler) {
        this.scale?.off?.('resize', this.resizeHandler);
      }
    });

    // Desktop keyboard arrow & A/D controls + ESC to pause
    this.cursors = this.input.keyboard?.createCursorKeys();
    this.keyA = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    if (typeof this.input?.keyboard?.on === 'function') {
      this.input.keyboard.on('keydown-ESC', () => {
        if (!this.isRemediating) {
          this.togglePause();
        }
      });
    }

    // Extract unique target anchor words to show as helpful examples
    const sampleWords = this.questions
      .map((q) => q.targetAnswer)
      .filter((w, idx, arr) => arr.indexOf(w) === idx)
      .slice(0, 3);

    if (this.skipIntro) {
      // Frictionless retry: skip pre-level modal on immediate "PLAY AGAIN"
      this.waveSpawnTimer = this.time.delayedCall(300, () => {
        this.spawnNextQuestionWave();
      });
    } else {
      // Present pre-level instructions screen before starting gameplay
      new LevelIntroModal(this, {
        topic: this.topic,
        levelNumber: this.levelNumber,
        title: levelConfig?.name ?? `Level ${this.levelNumber}`,
        prompt:
          (this.topic === 'phonics' ? initialQuestion?.prompt : levelConfig?.prompt) ??
          levelConfig?.prompt ??
          initialQuestion?.prompt ??
          'Catch the Target Fruit!',
        description: levelConfig?.description,
        targetPatterns: levelConfig?.targetPatterns,
        sampleWords,
        onStart: () => {
          // Start spawning question items once user clicks past intro instructions
          this.spawnNextQuestionWave();
        }
      });
    }
  }

  private togglePause(): void {
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      const { width, height } = getLogicalViewport(this);

      this.pauseOverlay = this.add.container(width / 2, height / 2).setName('pauseOverlay').setDepth(800);
      const bg = this.add.rectangle(0, 0, width * 2, height * 2, THEME_COLORS.nightBackdrop, 0.72);
      bg.setInteractive(); // Intercepts clicks on backdrop

      const cardW = Math.min(width - 32, 340);
      const cardH = 248;
      const pauseCard = this.add.graphics();
      drawStoryCard(pauseCard, -cardW / 2, -cardH / 2, cardW, cardH, {
        radius: 22,
        fillColor: THEME_COLORS.creamCard,
        borderColor: THEME_COLORS.skyPrimary,
        borderWidth: 3
      });

      const pausedTitle = createCrispText(this, 0, -82, 'GAME PAUSED', {
        fontSize: '22px',
        color: '#0f172a',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const helpTip = createCrispText(this, 0, -48, 'Tap fruit or move basket (← → / A D)', {
        fontSize: '13px',
        color: '#475569'
      }).setOrigin(0.5);

      const resumeBtn = createPillButton(this, {
        x: 0,
        y: 8,
        width: 210,
        height: 50,
        label: 'RESUME ▶',
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '16px',
        onClick: () => this.togglePause()
      });

      const quitBtn = createPillButton(this, {
        x: 0,
        y: 72,
        width: 210,
        height: 48,
        label: 'MAIN MENU',
        fillColor: 0xe2e8f0,
        borderColor: 0x94a3b8,
        textColor: '#1e293b',
        fontSize: '15px',
        onClick: () => this.scene.start('MenuScene', { topic: this.topic })
      });

      this.pauseOverlay.add([bg, pauseCard, pausedTitle, helpTip, resumeBtn, quitBtn]);
    } else {
      if (this.pauseOverlay) {
        this.pauseOverlay.destroy();
        this.pauseOverlay = undefined;
      }
    }
  }

  private spawnNextQuestionWave(): void {
    if (this.currentQuestionIndex >= this.questions.length) {
      // All questions completed! End round
      this.waveSpawnTimer = this.time.delayedCall(1200, () => {
        this.finishLevel();
      });
      return;
    }

    const question = this.questions[this.currentQuestionIndex]!;
    this.hud.updatePrompt(question.prompt, `Item ${this.currentQuestionIndex + 1} of ${this.questions.length}`);

    // Zero Reading Barrier: auto-speak wave prompt when TTS is enabled
    if (audioService.isTtsEnabled() && !audioService.isMuted() && question.spokenPrompt) {
      audioService.speakPrompt(question.spokenPrompt).catch(() => {});
    }

    // Unbiased Fisher-Yates shuffle with anti-streak lane guard (never same lane >2 waves in a row)
    const optionsToSpawn = CurriculumService.fisherYatesShuffle(question.options);
    const vp = getLogicalViewport(this);
    const metrics = getViewportMetrics(vp.width, vp.height);
    const laneCount = Math.min(optionsToSpawn.length, 3);
    const waveOptions = optionsToSpawn.slice(0, laneCount);

    let correctLane = waveOptions.findIndex(o => o.isCorrect);
    if (correctLane !== -1 && laneCount > 1 && correctLane === this.lastCorrectLane && this.sameLaneStreak >= 2) {
      const altLane = (correctLane + 1) % laneCount;
      const tmp = waveOptions[correctLane]!;
      waveOptions[correctLane] = waveOptions[altLane]!;
      waveOptions[altLane] = tmp;
      correctLane = altLane;
    }

    if (correctLane === this.lastCorrectLane) {
      this.sameLaneStreak++;
    } else {
      this.lastCorrectLane = correctLane;
      this.sameLaneStreak = 1;
    }

    const lanePad = 36;
    const laneSpan = Math.max(240, metrics.playfield.width - lanePad * 2);
    const laneWidth = laneSpan / laneCount;

    waveOptions.forEach((option, idx) => {
      const jitter = Math.random() * 18 - 9;
      const spawnX = Math.round(metrics.playfield.left + lanePad + idx * laneWidth + laneWidth / 2 + jitter);
      const spawnY = Math.round(metrics.playfield.top + Math.random() * 14);

      this.createFruitItem(spawnX, spawnY, option, question);
    });

    this.currentQuestionIndex++;
  }

  private createFruitItem(x: number, y: number, option: OptionItem, question: CurriculumItem): void {
    const container = this.add.container(x, y).setDepth(40);
    const vp = getLogicalViewport(this);
    const metrics = getViewportMetrics(vp.width, vp.height);

    // Fruit Sprite (64x64px, touch hit target >= 48px)
    const fruitFrame = option.fruitType || 'apple';
    const sprite = this.add.image(0, -14, 'atlas', fruitFrame);
    sprite.setDisplaySize(64, 64);

    // 16-Bit Carved-Oak & Sunlit-Parchment Orchard Word Tag
    const fontSize = metrics.isCompactHeight ? '15px' : '16px';
    const label = createCrispText(this, 0, 32, option.text, {
      fontSize,
      color: '#24140c',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const measuredW = Math.ceil(label.width || option.text.length * 11);
    const pillW = Math.max(measuredW + 28, 82);
    const pillH = 34;

    const pillBg = this.add.graphics();
    drawOrchardTag(pillBg, -pillW / 2, 15, pillW, pillH, {
      fillColor: THEME_COLORS.white,
      borderColor: THEME_COLORS.oakMid,
      radius: 9
    });

    container.add([sprite, pillBg, label]);
    const hitWidth = Math.max(pillW, 68);
    const hitHeight = 82;
    container.setSize(hitWidth, hitHeight);

    // Fair fall speed calibrated to actual playfield drop distance; Math gets 1/3 speed (3x thinking time)
    const dropDistance = Math.max(180, this.getBasketY(metrics.height) - y);
    const topicSpeedFactor = this.topic === 'math' ? 1 / 3 : 1;
    const speed = computeFallSpeed(dropDistance, this.fallDurationMs) * topicSpeedFactor;

    const activeFruit: ActiveFruit = {
      container,
      sprite,
      label,
      option,
      question,
      speed,
      isCaught: false,
      hasMissed: false
    };

    // Tap-to-Catch Handler (Centered touch hitArea >= 48px in both dimensions)
    container.setInteractive(
      new Phaser.Geom.Rectangle(-hitWidth / 2, -hitHeight / 2, hitWidth, hitHeight),
      Phaser.Geom.Rectangle.Contains
    );
    container.on('pointerdown', () => {
      if (!this.isPaused && !this.isRemediating && !activeFruit.isCaught) {
        this.catchFruit(activeFruit);
      }
    });

    this.activeFruits.push(activeFruit);
  }

  update(_time: number, delta: number): void {
    if (this.isPaused || this.isRemediating) return;

    const deltaSeconds = delta / 1000;
    const { width, height } = getLogicalViewport(this);
    const metrics = getViewportMetrics(width, height);

    // Desktop keyboard controls
    if (this.cursors || this.keyA || this.keyD) {
      const isLeft = (this.cursors?.left.isDown || this.keyA?.isDown) ?? false;
      const isRight = (this.cursors?.right.isDown || this.keyD?.isDown) ?? false;
      if (isLeft) {
        const nextX = Phaser.Math.Clamp(this.basket.x - 420 * deltaSeconds, metrics.playfield.left + 55, metrics.playfield.right - 55);
        this.basket.x = nextX;
        if (this.princess) this.princess.x = nextX;
      } else if (isRight) {
        const nextX = Phaser.Math.Clamp(this.basket.x + 420 * deltaSeconds, metrics.playfield.left + 55, metrics.playfield.right - 55);
        this.basket.x = nextX;
        if (this.princess) this.princess.x = nextX;
      }
    }

    for (let i = this.activeFruits.length - 1; i >= 0; i--) {
      const fruit = this.activeFruits[i]!;
      if (fruit.isCaught) continue;

      // Move fruit downward with delta time (deterministic across 60Hz and 120Hz displays)
      fruit.container.y += fruit.speed * deltaSeconds;

      // Zero-allocation AABB basket collision (eliminates per-frame getBounds() GC stutter on mobile)
      const fruitHalfW = (fruit.container.width || 72) * 0.45;
      const fruitHalfH = (fruit.container.height || 80) * 0.45;
      const basketHalfW = (this.basket.displayWidth || 96) * 0.5;
      const basketHalfH = (this.basket.displayHeight || 56) * 0.5;

      if (
        Math.abs(fruit.container.x - this.basket.x) < fruitHalfW + basketHalfW &&
        Math.abs(fruit.container.y - this.basket.y) < fruitHalfH + basketHalfH
      ) {
        this.catchFruit(fruit);
        continue;
      }

      // Check Miss (Fell past bottom grass line)
      if (fruit.container.y > height - 60 && !fruit.hasMissed) {
        fruit.hasMissed = true;
        this.handleMissedFruit(fruit);
      }

      // Cleanup offscreen fruit
      if (fruit.container.y > height + 50) {
        fruit.container.destroy();
        this.activeFruits.splice(i, 1);

        // Check if screen is clear to spawn next wave
        if (this.activeFruits.length === 0 && !this.isRemediating && !this.isPaused) {
          this.waveSpawnTimer = this.time.delayedCall(400, () => {
            this.spawnNextQuestionWave();
          });
        }
      }
    }
  }

  private catchFruit(fruit: ActiveFruit): void {
    if (fruit.isCaught) return;
    fruit.isCaught = true;
    this.totalAttempts++;

    if (fruit.option.isCorrect) {
      this.handleCorrectCatch(fruit);
    } else {
      // Guard race condition: if this is mistake #3, flag early to prevent wave timer spawn
      if (storageService.getConsecutiveMistakes() >= 2) {
        this.isRemediating = true;
      }
      this.handleIncorrectCatch(fruit);
    }

    // Lock out all other fruits in this wave immediately so sliding character does not bump wrong fruit
    const otherFruits = this.activeFruits.filter(f => f !== fruit && !f.isCaught);
    for (const other of otherFruits) {
      other.isCaught = true;
      other.container.disableInteractive();
      this.tweens.add({
        targets: other.container,
        alpha: 0,
        scale: 0.7,
        duration: 300,
        onComplete: () => {
          other.container.destroy();
        }
      });
    }

    // Animate caught fruit disappearance
    this.tweens.add({
      targets: fruit.container,
      scale: 1.3,
      alpha: 0,
      duration: 250,
      onComplete: () => {
        fruit.container.destroy();
        this.activeFruits = [];

        // If no remediation is active, spawn next wave
        if (!this.isRemediating && !this.isPaused) {
          this.waveSpawnTimer = this.time.delayedCall(500, () => {
            this.spawnNextQuestionWave();
          });
        }
      }
    });
  }

  private async handleCorrectCatch(fruit: ActiveFruit): Promise<void> {
    this.correctAttempts++;
    this.combo++;

    // Audio chime + combo tone
    audioService.playCatch(this.combo >= 3);
    if (this.combo > 1) {
      audioService.playCombo(this.combo);
    }

    // Update score
    const points = 100 * Math.min(this.combo, 5);
    this.score += points;

    // Rebalanced Princess Coins for correct answer (+5 base + up to +5 combo bonus)
    const coinGain = 5 + Math.min(this.combo, 5);
    this.roundCoinsEarned += coinGain;
    await storageService.addCoins(coinGain);
    this.showCoinFloatingText(fruit.container.x, fruit.container.y, `+${coinGain} 🪙`);

    // Record correct catch & reset consecutive mistakes
    await storageService.recordCorrect(this.topic, fruit.question.subTopic, fruit.option.text);

    // Sparkle Particle Burst + tactile basket squash-and-stretch (respecting reducedMotion)
    if (!this.reducedMotion) {
      this.createSparkleBurst(fruit.container.x, fruit.container.y);
      if (this.basket && this.basket.active) {
        this.tweens.add({
          targets: this.basket,
          scaleX: 1.12,
          scaleY: 0.9,
          duration: 90,
          yoyo: true,
          ease: 'Quad.easeOut'
        });
      }
    }

    // Update HUD with live projected star pace across the full round
    this.hud.updateScore(this.score);
    this.hud.updateCombo(this.combo);
    this.updateLiveHudStars();

    // Explanatory Positive Feedback Flash Banner / Visual Morphological Segmentation
    const rawItem = curriculumService.getItemById(fruit.question.id);
    if (this.topic === 'morphology' && rawItem && 'visualSegmentation' in rawItem) {
      this.showFeedbackToast(`✨ ${rawItem.visualSegmentation}`, '#047857');
    } else {
      const explanation = fruit.option.explanation || fruit.question.explanation;
      if (explanation) {
        this.showFeedbackToast(explanation, '#047857');
      }
    }

    // Princess Penelope celebrates with a victory hop and sparkle fountain
    this.triggerPrincessCelebration();
  }

  private async handleIncorrectCatch(fruit: ActiveFruit): Promise<void> {
    // Non-punishing cozy feedback (One Thing To Remove: no score subtraction, no camera shake, no harsh red X)
    this.combo = 0;
    this.hud.updateCombo(0);

    // Soft descending tone
    audioService.playMiss();

    // Princess Penelope thoughtful, encouraging reaction
    if (this.princess && this.princess.active) {
      this.princess.setFrame('princess-think');
      this.time.delayedCall(700, () => {
        if (this.princess && this.princess.active && !this.reducedMotion && this.anims.exists('princess-idle')) {
          this.princess.play('princess-idle');
        }
      });
    }

    // Update live projected stars (score is never deducted!)
    this.updateLiveHudStars();

    // Gentle fruit wobble (respecting reducedMotion)
    if (!this.reducedMotion && fruit.container && fruit.container.active) {
      this.tweens.add({
        targets: fruit.container,
        x: fruit.container.x + 8,
        duration: 60,
        yoyo: true,
        repeat: 2,
        ease: 'Sine.easeInOut'
      });
    }

    // Record error in storage for spaced repetition & 3-mistake remediation
    const patternKey = fruit.question.subTopic || this.topic;
    const mistakeResult = await storageService.recordMistake(this.topic, patternKey, fruit.option.text);

    // Warm Amber Learning Hint explaining why instead of punitive red error banner
    const hintMsg = fruit.option.explanation
      ? `💡 ${fruit.option.explanation}`
      : `💡 Almost! Listen for the ${fruit.question.subTopic} pattern!`;
    this.showFeedbackToast(hintMsg, '#b45309');

    // Check for 3 consecutive mistakes -> Trigger Teaching Card Remediation
    if (mistakeResult.shouldTriggerRemediation) {
      this.triggerRemediation(fruit);
    }
  }

  private handleMissedFruit(fruit: ActiveFruit): void {
    if (fruit.option.isCorrect) {
      // Count missed target fruit honestly toward round attempts so stars & mastery stay aligned
      this.totalAttempts++;
      this.combo = 0;
      this.hud.updateCombo(0);
      this.updateLiveHudStars();

      const reminder = `Missed: "${fruit.option.text}" (${fruit.question.subTopic})`;
      this.showFeedbackToast(reminder, '#b45309');
    }
  }

  /**
   * Computes live HUD stars from projected full-round accuracy so missing a single
   * early fruit steps smoothly from 3 -> 2 stars (matching end-of-round scoring)
   * instead of crashing from 3 -> 0 stars mid-round.
   */
  private updateLiveHudStars(): void {
    if (this.correctAttempts === 0) {
      this.hud.updateStars(0);
      return;
    }
    const totalQuestions = Math.max(this.totalAttempts, this.questions.length || 12);
    const mistakes = Math.max(0, this.totalAttempts - this.correctAttempts);
    const projectedAccuracy = ((totalQuestions - mistakes) / totalQuestions) * 100;
    this.hud.updateStars(calculateStars(projectedAccuracy));
  }

  private triggerRemediation(fruit: ActiveFruit): void {
    this.isRemediating = true;

    // Cancel any scheduled wave spawn timer immediately
    if (this.waveSpawnTimer) {
      this.waveSpawnTimer.remove();
      this.waveSpawnTimer = undefined;
    }

    // Dampen fall speed for next items
    this.fallDurationMs = Math.min(8000, this.fallDurationMs + 800);

    const rawItem = curriculumService.getItemById(fruit.question.id);
    const segmentation = rawItem && 'visualSegmentation' in rawItem ? rawItem.visualSegmentation : undefined;

    // Display TeachingCard remediation modal
    new TeachingCard(this, {
      word: fruit.question.targetAnswer,
      pattern: fruit.question.subTopic,
      explanation: fruit.question.explanation ?? `Remember: look for the '${fruit.question.subTopic}' pattern!`,
      ruleTitle: `Let's Review: ${fruit.question.subTopic}`,
      segmentation,
      topic: this.topic,
      autoSpeak: audioService.isTtsEnabled(),
      onResume: () => {
        this.isRemediating = false;
        this.waveSpawnTimer = this.time.delayedCall(400, () => {
          this.spawnNextQuestionWave();
        });
      }
    });
  }

  private createSparkleBurst(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const speed = 70 + Math.random() * 40;
      const sparkle = this.add.image(x, y, 'atlas', 'sparkle');
      sparkle.setDisplaySize(24, 24);

      this.tweens.add({
        targets: sparkle,
        x: x + Math.cos(angle) * speed,
        y: y + Math.sin(angle) * speed,
        alpha: 0,
        scale: 0.2,
        duration: 400,
        ease: 'Cubic.easeOut',
        onComplete: () => sparkle.destroy()
      });
    }
  }

  private showFeedbackToast(message: string, bgColor: string): void {
    const { width, height } = getLogicalViewport(this);
    const toastY = height < 520 ? 140 : 178;
    const toast = this.add.container(width / 2, toastY).setDepth(600);

    const label = createCrispText(this, 0, 0, message, {
      fontSize: '13px',
      color: '#ffffff',
      fontStyle: 'bold',
      wordWrap: { width: Math.min(width - 64, 460) },
      align: 'center'
    }).setOrigin(0.5);

    const toastW = Math.min(width - 32, Math.max(240, Math.ceil(label.width || message.length * 8) + 34));
    const toastH = Math.max(38, Math.ceil(label.height || 20) + 18);

    const bg = this.add.graphics();
    bg.fillStyle(Phaser.Display.Color.HexStringToColor(bgColor).color, 0.96);
    bg.fillRoundedRect(-toastW / 2, -toastH / 2, toastW, toastH, toastH / 2);

    toast.add([bg, label]);

    this.tweens.add({
      targets: toast,
      y: toastY - 14,
      alpha: 0,
      delay: 1050,
      duration: 400,
      onComplete: () => toast.destroy()
    });
  }

  private showCoinFloatingText(x: number, y: number, text: string): void {
    const coinText = createCrispText(this, x, y - 20, text, {
      fontSize: '17px',
      color: '#facc15',
      fontStyle: 'bold',
      stroke: '#78350f',
      strokeThickness: 3
    }).setOrigin(0.5).setDepth(60);

    this.tweens.add({
      targets: coinText,
      y: y - 55,
      alpha: 0,
      duration: 650,
      ease: 'Quad.easeOut',
      onComplete: () => coinText.destroy()
    });
  }

  private triggerPrincessCelebration(): void {
    if (!this.princess || !this.princess.active) return;

    this.princess.stop();
    this.princess.setFrame('princess-catch');

    // Celebratory victory hop
    const startY = this.getPrincessY(getLogicalViewport(this).height);
    this.tweens.add({
      targets: this.princess,
      y: startY - 22,
      duration: 200,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (this.princess && this.princess.active) {
          this.princess.y = this.getPrincessY(getLogicalViewport(this).height);
          if (this.anims.exists('princess-idle')) {
            this.princess.play('princess-idle');
          }
        }
      }
    });

    // Burst 3 golden sparkles around Penelope's head
    for (let i = 0; i < 3; i++) {
      const sp = this.add.image(
        this.princess.x + Phaser.Math.Between(-30, 30),
        this.princess.y - 45 + Phaser.Math.Between(-15, 15),
        'atlas',
        'sparkle'
      ).setDepth(55).setScale(0.8);

      this.tweens.add({
        targets: sp,
        y: sp.y - 25,
        alpha: 0,
        scale: 1.2,
        duration: 500 + i * 100,
        onComplete: () => sp.destroy()
      });
    }
  }

  private createCozyAtmosphere(width: number, height: number): void {
    // Spawn floating cherry blossom petals & golden fireflies drifting across the orchard
    const particleCount = 8;
    for (let i = 0; i < particleCount; i++) {
      const isPetal = i % 2 === 0;
      const p = this.add.image(
        Phaser.Math.Between(20, width - 20),
        Phaser.Math.Between(40, height - 100),
        'atlas',
        isPetal ? 'petal' : 'firefly'
      ).setDepth(20).setAlpha(Phaser.Math.FloatBetween(0.4, 0.75));

      const baseSpeed = Phaser.Math.Between(25, 45);
      const startX = p.x;

      // Continuous gentle drift
      this.tweens.add({
        targets: p,
        y: height + 20,
        duration: ((height - p.y) / baseSpeed) * 1000,
        ease: 'Linear',
        onComplete: () => {
          p.y = -20;
          p.x = Phaser.Math.Between(20, width - 20);
          this.tweens.add({
            targets: p,
            y: height + 20,
            duration: (height / baseSpeed) * 1000,
            repeat: -1,
            ease: 'Linear'
          });
        }
      });

      // Gentle horizontal sway
      this.tweens.add({
        targets: p,
        x: startX + Phaser.Math.Between(-25, 25),
        duration: Phaser.Math.Between(1800, 3000),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut'
      });
    }
  }

  private async finishLevel(): Promise<void> {
    const accuracy = this.totalAttempts > 0 ? (this.correctAttempts / this.totalAttempts) * 100 : 0;

    const result = await storageService.saveLevelResult(
      this.topic,
      this.levelNumber,
      accuracy,
      this.score,
      Math.max(1, this.totalAttempts),
      this.grade
    );

    const stars = result.stars;
    const isMastered = isMasteryAchieved(accuracy, this.totalAttempts) || result.unlockedNextLevel;

    // Rebalanced bonus coins gated on actual participation (closes AFK zero-effort coin farming)
    let bonusCoins = 0;
    if (this.correctAttempts > 0) {
      bonusCoins = 25;
      if (isMastered) bonusCoins += 50;
      if (stars === 3) bonusCoins += 25;
      await storageService.addCoins(bonusCoins);
    }

    const totalRoundCoins = this.roundCoinsEarned + bonusCoins;

    audioService.playLevelComplete();

    this.scene.start('RoundSummaryScene', {
      topic: this.topic,
      levelNumber: this.levelNumber,
      score: this.score,
      accuracy: Math.round(accuracy),
      stars,
      isMastered,
      orchardGrew: result.orchardGrew,
      coinsEarned: totalRoundCoins
    });
  }
}
