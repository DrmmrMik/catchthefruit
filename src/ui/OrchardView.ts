/**
 * OrchardView - Responsive, HiDPI Orchard Tree Visualizer & Level Progression Map
 *
 * Adapts cleanly to both portrait and 2-column landscape layouts with crisp
 * vector Home control and HiDPI Lexend typography.
 */
import Phaser from 'phaser';
import { StorageService, storageService } from '../services/storage.service';
import { IAudioSynthesizer, audioService } from '../services/audio.service';
import { curriculumService } from '../services/curriculum.service';
import { TopicType } from '../schema/curriculum.schema';
import { UserProgress } from '../schema/progress.schema';
import { getViewportMetrics } from './layout';
import { THEME_COLORS, createCrispIconButton, createCrispText, drawStoryCard } from './theme';

export interface OrchardViewConfig {
  topic?: string;
  storage?: StorageService;
  audio?: IAudioSynthesizer;
  atlasKey?: string;
  onSelectLevel?: (topic: string, levelNumber: number) => void;
  onHome?: () => void;
}

export interface LevelMetadata {
  levelNumber: number;
  name: string;
  subtitle: string;
}

function getTopicLevels(topic: string): LevelMetadata[] {
  const validTopics: TopicType[] = ['phonics', 'morphology', 'vocabulary', 'math'];
  if (!validTopics.includes(topic as TopicType)) {
    return [];
  }
  return curriculumService.getLevelsForTopic(topic as TopicType).map((lvl) => ({
    levelNumber: lvl.levelNumber,
    name: `Level ${lvl.levelNumber}: ${lvl.name}`,
    subtitle: lvl.description
  }));
}

export class OrchardView extends Phaser.GameObjects.Container {
  private config: OrchardViewConfig;
  private storage: StorageService;
  private audio: IAudioSynthesizer;
  private atlasKey: string;
  private currentTopic: string;
  private currentStage: number = 1;

  private treeSprite!: Phaser.GameObjects.Image;
  private treeStageLabel!: Phaser.GameObjects.Text;
  private topicTabContainers: Map<string, Phaser.GameObjects.Container> = new Map();
  private levelCardsContainer!: Phaser.GameObjects.Container;
  private progress: UserProgress | null = null;

  constructor(scene: Phaser.Scene, config: OrchardViewConfig = {}) {
    super(scene, 0, 0);

    this.config = config;
    this.storage = config.storage ?? storageService;
    this.audio = config.audio ?? audioService;
    this.atlasKey = config.atlasKey ?? 'atlas';
    this.currentTopic = config.topic ?? 'phonics';

    this.buildView(scene);

    scene.add.existing(this);
    this.setDepth(100);

    this.refreshFromStorage().catch(() => {});
  }

  public static calculateTreeStage(growthStage: number): number {
    if (growthStage <= 0) return 1;
    if (growthStage <= 2) return 2;
    if (growthStage <= 4) return 3;
    if (growthStage <= 6) return 4;
    return 5;
  }

  public static getTreeFrame(stage: number): string {
    const clamped = Math.max(1, Math.min(5, Math.floor(stage)));
    return `tree-stage-${clamped}`;
  }

  public relayout(): void {
    if (!this.scene) return;
    this.removeAll(true);
    this.topicTabContainers.clear();
    this.buildView(this.scene);
  }

  private buildView(scene: Phaser.Scene): void {
    const viewW = scene.cameras?.main?.width || 480;
    const viewH = scene.cameras?.main?.height || 800;
    const metrics = getViewportMetrics(viewW, viewH);
    const { width, height, isLandscape, isCompactHeight, safePadding } = metrics;

    const topY = isCompactHeight ? 30 : 38;

    // 1. Crisp Vector Home Button (>= 48px touch target)
    const homeCtrl = createCrispIconButton(scene, {
      x: safePadding + 26,
      y: topY,
      size: 52,
      icon: 'home',
      fillColor: THEME_COLORS.white,
      borderColor: THEME_COLORS.emeraldPrimary,
      iconColor: THEME_COLORS.emeraldDeep,
      onClick: () => {
        this.audio.playClick();
        if (this.config.onHome) {
          this.config.onHome();
        }
        this.emit('home');
      }
    });
    (homeCtrl.container as unknown as { displayWidth: number; displayHeight: number }).displayWidth = 52;
    (homeCtrl.container as unknown as { displayWidth: number; displayHeight: number }).displayHeight = 52;
    (this as unknown as { homeButton: Phaser.GameObjects.Container }).homeButton = homeCtrl.container;
    this.add(homeCtrl.container);

    // Header Title
    const titleText = createCrispText(scene, width / 2, topY, '🌳 Enchanted Fruit Orchard', {
      fontSize: isCompactHeight ? '20px' : '24px',
      color: '#065f46',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    this.add(titleText);

    const contentTop = isCompactHeight ? 62 : 76;
    const contentW = metrics.contentMaxWidth;
    const contentLeft = Math.round((width - contentW) / 2);

    if (isLandscape) {
      // === 2-COLUMN LANDSCAPE ORCHARD ===
      const gap = 18;
      const leftW = Math.round(Math.min(340, contentW * 0.36));
      const rightW = contentW - leftW - gap;
      const leftX = contentLeft;
      const rightX = leftX + leftW + gap;
      const availH = height - contentTop - safePadding;

      // Left Panel: Enchanted Tree Showcase Card
      const treeCard = scene.add.graphics();
      drawStoryCard(treeCard, leftX, contentTop, leftW, availH, {
        radius: 24,
        fillColor: THEME_COLORS.creamCard,
        borderColor: THEME_COLORS.emeraldPrimary,
        borderWidth: 2.5
      });
      this.add(treeCard);

      const leftCX = leftX + Math.round(leftW / 2);
      const treeSize = isCompactHeight ? 128 : Math.min(180, Math.round(availH * 0.48));
      const treeY = contentTop + Math.round(availH * 0.42);

      const haloR = Math.round(treeSize * 0.56);
      const halo = scene.add.graphics();
      halo.fillStyle(THEME_COLORS.emeraldSoft, 1);
      halo.fillRoundedRect(leftCX - haloR, treeY - haloR, haloR * 2, haloR * 2, haloR);
      this.add(halo);

      this.treeSprite = scene.add.image(leftCX, treeY, this.atlasKey, OrchardView.getTreeFrame(this.currentStage));
      this.treeSprite.setDisplaySize(treeSize, treeSize);
      this.add(this.treeSprite);

      this.treeStageLabel = createCrispText(
        scene,
        leftCX,
        contentTop + availH - (isCompactHeight ? 42 : 58),
        `Stage ${this.currentStage} Tree\n(${this.currentStage} Fruits Grown)`,
        {
          fontSize: isCompactHeight ? '14px' : '16px',
          color: '#065f46',
          fontStyle: 'bold',
          align: 'center'
        }
      ).setOrigin(0.5);
      this.add(this.treeStageLabel);

      // Right Panel: Topic Tabs + Level Cards
      const tabH = 48;
      this.buildTopicTabs(scene, rightX, contentTop + tabH / 2, rightW, tabH);

      const cardsTop = contentTop + tabH + 12;
      this.levelCardsContainer = scene.add.container(0, 0);
      this.add(this.levelCardsContainer);
      this.renderLevelCards(scene, rightX, cardsTop, rightW, height - cardsTop - safePadding);
    } else {
      // === PORTRAIT ORCHARD ===
      const cx = Math.round(width / 2);
      const treeY = contentTop + 72;

      const halo = scene.add.graphics();
      halo.fillStyle(THEME_COLORS.emeraldSoft, 1);
      halo.lineStyle(2, 0x86efac, 0.8);
      halo.fillRoundedRect(cx - 70, treeY - 70, 140, 140, 70);
      halo.strokeRoundedRect(cx - 70, treeY - 70, 140, 140, 70);
      this.add(halo);

      this.treeSprite = scene.add.image(cx, treeY, this.atlasKey, OrchardView.getTreeFrame(this.currentStage));
      this.treeSprite.setDisplaySize(124, 124);
      this.add(this.treeSprite);

      this.treeStageLabel = createCrispText(
        scene,
        cx,
        treeY + 84,
        `Stage ${this.currentStage} Tree (${this.currentStage} Fruits Grown)`,
        {
          fontSize: '15px',
          color: '#065f46',
          fontStyle: 'bold'
        }
      ).setOrigin(0.5);
      this.add(this.treeStageLabel);

      const tabY = treeY + 124;
      this.buildTopicTabs(scene, contentLeft, tabY, contentW, 48);

      const cardsTop = tabY + 34;
      this.levelCardsContainer = scene.add.container(0, 0);
      this.add(this.levelCardsContainer);
      this.renderLevelCards(scene, contentLeft, cardsTop, contentW, height - cardsTop - safePadding);
    }
  }

  private buildTopicTabs(scene: Phaser.Scene, leftX: number, centerY: number, totalW: number, tabH: number): void {
    const isGrade3 = curriculumService.getGrade() === 'grade3';
    const topics = [
      { id: 'phonics', label: 'Phonics' },
      { id: 'morphology', label: isGrade3 ? 'Roots' : 'Prefixes' },
      { id: 'vocabulary', label: 'Vocab' },
      { id: 'math', label: isGrade3 ? 'Math ×÷' : 'Math' }
    ];

    const gap = 8;
    const tabWidth = Math.floor((totalW - gap * 3) / 4);

    topics.forEach((t, index) => {
      const tabX = leftX + index * (tabWidth + gap) + Math.round(tabWidth / 2);
      const tabContainer = scene.add.container(tabX, centerY);

      const bg = scene.add.graphics();
      tabContainer.add(bg);

      const label = createCrispText(scene, 0, 0, t.label, {
        fontSize: '14px',
        color: '#0f172a',
        fontStyle: 'bold',
        align: 'center'
      }).setOrigin(0.5);
      tabContainer.add(label);

      tabContainer.setSize(tabWidth, tabH);
      tabContainer.setInteractive({ useHandCursor: true });
      tabContainer.on('pointerdown', () => {
        this.audio.playClick();
        this.selectTopic(t.id).catch(() => {});
      });

      this.topicTabContainers.set(t.id, tabContainer);
      this.add(tabContainer);
    });

    this.renderTabsVisual(tabWidth, tabH);
  }

  private renderTabsVisual(tabWidth?: number, tabHeight: number = 48): void {
    this.topicTabContainers.forEach((container, topicId) => {
      const bg = container.getAt(0) as Phaser.GameObjects.Graphics;
      const label = container.getAt(1) as Phaser.GameObjects.Text;
      const w = tabWidth ?? container.width ?? 100;
      const h = tabHeight;

      bg.clear();
      const isActive = topicId === this.currentTopic;

      if (isActive) {
        bg.fillStyle(0x075985, 1.0);
        bg.lineStyle(2, 0x0369a1, 1.0);
        label.setColor('#ffffff');
      } else {
        bg.fillStyle(0xffffff, 0.95);
        bg.lineStyle(1.5, 0x94a3b8, 1.0);
        label.setColor('#1e293b');
      }

      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
    });
  }

  public async refreshFromStorage(): Promise<void> {
    try {
      this.progress = await this.storage.getProgress();
      const stage = OrchardView.calculateTreeStage(this.progress.orchardGrowthStage);
      this.setTreeStage(stage);
      this.relayout();
    } catch {
      // Fallback
    }
  }

  public setTreeStage(stage: number): void {
    this.currentStage = Math.max(1, Math.min(5, stage));
    const frame = OrchardView.getTreeFrame(this.currentStage);
    if (this.treeSprite && this.treeSprite.active) {
      this.treeSprite.setFrame(frame);
    }
    if (this.treeStageLabel && this.treeStageLabel.active) {
      this.treeStageLabel.setText(`Stage ${this.currentStage} Tree (${this.currentStage} Fruits Grown)`);
    }
  }

  public getTreeStage(): number {
    return this.currentStage;
  }

  public async selectTopic(topic: string): Promise<void> {
    if (this.currentTopic === topic) return;
    this.currentTopic = topic;
    this.relayout();
    this.emit('topic-changed', topic);
  }

  public getCurrentTopic(): string {
    return this.currentTopic;
  }

  private renderLevelCards(
    scene: Phaser.Scene,
    leftX: number = 24,
    topY: number = 290,
    totalW: number = 432,
    availH: number = 440
  ): void {
    this.levelCardsContainer.removeAll(true);

    const levels = getTopicLevels(this.currentTopic);
    const unlockedMap = this.progress?.unlockedLevels ?? {
      phonics_1: true,
      morphology_1: true,
      vocabulary_1: true,
      math_1: true
    };
    const starsMap = this.progress?.stars ?? {};

    const count = Math.max(1, levels.length);
    const gap = 8;
    const cardHeight = Math.max(54, Math.min(82, Math.floor((availH - gap * (count - 1)) / count)));
    const compact = cardHeight < 66;

    levels.forEach((level, index) => {
      const levelKey = StorageService.getLevelKey(this.currentTopic, level.levelNumber);
      const isUnlocked = Boolean(unlockedMap[levelKey]) || level.levelNumber === 1;
      const earnedStars = starsMap[levelKey] ?? 0;

      const cardY = topY + index * (cardHeight + gap) + Math.round(cardHeight / 2);
      const cardContainer = scene.add.container(leftX + Math.round(totalW / 2), cardY);

      const bg = scene.add.graphics();
      if (isUnlocked) {
        bg.fillStyle(0x0f172a, 0.1);
        bg.fillRoundedRect(-totalW / 2 + 2, -cardHeight / 2 + 3, totalW, cardHeight, 14);
        bg.fillStyle(0xffffff, 1.0);
        bg.lineStyle(2, THEME_COLORS.skyPrimary, 1.0);
      } else {
        bg.fillStyle(0xf1f5f9, 0.9);
        bg.lineStyle(1.5, THEME_COLORS.slateBorder, 1.0);
      }
      bg.fillRoundedRect(-totalW / 2, -cardHeight / 2, totalW, cardHeight, 14);
      bg.strokeRoundedRect(-totalW / 2, -cardHeight / 2, totalW, cardHeight, 14);
      cardContainer.add(bg);

      const leftTextX = -totalW / 2 + 16;
      const titleColor = isUnlocked ? '#0f172a' : '#475569';
      const titleText = createCrispText(scene, leftTextX, compact ? 0 : -12, level.name, {
        fontSize: compact ? '13px' : '15px',
        color: titleColor,
        fontStyle: 'bold',
        wordWrap: { width: totalW - 140 }
      }).setOrigin(0, 0.5);
      cardContainer.add(titleText);

      if (!compact) {
        const subText = createCrispText(scene, leftTextX, 13, level.subtitle, {
          fontSize: '12px',
          color: '#475569',
          wordWrap: { width: totalW - 140 }
        }).setOrigin(0, 0.5);
        cardContainer.add(subText);
      }

      if (isUnlocked) {
        const starBaseX = totalW / 2 - 78;
        for (let s = 0; s < 3; s++) {
          const frame = s < earnedStars ? 'star-full' : 'star-empty';
          const star = scene.add.image(starBaseX + s * 24, 0, this.atlasKey, frame);
          star.setDisplaySize(22, 22);
          cardContainer.add(star);
        }

        cardContainer.setSize(totalW, Math.max(48, cardHeight));
        cardContainer.setInteractive({ useHandCursor: true });
        cardContainer.on('pointerdown', () => {
          this.audio.playClick();
          if (this.config.onSelectLevel) {
            this.config.onSelectLevel(this.currentTopic, level.levelNumber);
          }
          this.emit('select-level', this.currentTopic, level.levelNumber);
        });
      } else {
        const lockLabel = createCrispText(scene, totalW / 2 - 48, 0, '🔒 Locked', {
          fontSize: '12px',
          color: '#475569',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        cardContainer.add(lockLabel);
      }

      this.levelCardsContainer.add(cardContainer);
    });
  }

  public getLevelCardsCount(): number {
    return this.levelCardsContainer ? this.levelCardsContainer.list.length : 0;
  }

  public getHomeButtonSize(): { width: number; height: number } {
    return { width: 52, height: 52 };
  }
}
