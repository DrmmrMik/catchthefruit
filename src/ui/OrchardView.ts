/**
 * OrchardView - Orchard Tree Visualizer & Level Progression Map
 * 
 * Satisfies:
 * - Orchard tree visualizer displaying 5 growth stages (1-5 fruit on tree from 'tree-stage-1' to 'tree-stage-5' in atlas).
 * - Level unlock cards with 1 to 3 star ratings retrieved from persistent StorageService.
 * - Single-thumb portrait mobile layout with touch targets >= 48px.
 * - Topic tabs for Phonics, Morphology, Vocabulary, and Math.
 * - Conforming to WCAG AAA color contrast standards.
 */
import Phaser from 'phaser';
import { StorageService, storageService } from '../services/storage.service';
import { IAudioSynthesizer, audioService } from '../services/audio.service';
import { curriculumService } from '../services/curriculum.service';
import { TopicType } from '../schema/curriculum.schema';
import { UserProgress } from '../schema/progress.schema';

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

  private homeButton!: Phaser.GameObjects.Image;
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

    // Initial data load
    this.refreshFromStorage().catch(() => {});
  }

  /**
   * Calculates tree stage (1 to 5) from UserProgress orchardGrowthStage
   */
  public static calculateTreeStage(growthStage: number): number {
    if (growthStage <= 0) return 1;
    if (growthStage <= 2) return 2;
    if (growthStage <= 4) return 3;
    if (growthStage <= 6) return 4;
    return 5;
  }

  /**
   * Resolves the texture atlas frame key for a tree stage
   */
  public static getTreeFrame(stage: number): string {
    const clamped = Math.max(1, Math.min(5, Math.floor(stage)));
    return `tree-stage-${clamped}`;
  }

  private buildView(scene: Phaser.Scene): void {
    const screenWidth = 480;
    const centerX = screenWidth / 2;

    // 1. Header Bar: Home button (64x64px, x=42, y=40, >= 48px touch target)
    this.homeButton = scene.add.image(42, 40, this.atlasKey, 'btn-home');
    this.homeButton.setDisplaySize(64, 64);
    this.homeButton.setInteractive({ useHandCursor: true });
    this.homeButton.on('pointerdown', () => {
      this.audio.playClick();
      if (this.config.onHome) {
        this.config.onHome();
      }
      this.emit('home');
    });
    this.add(this.homeButton);

    // Title Header in Lexend font
    const titleText = scene.add.text(centerX + 20, 40, '🌳 Fruit Orchard', {
      fontFamily: 'Lexend, system-ui, sans-serif',
      fontSize: '24px',
      color: '#065f46', // Emerald 800 (WCAG AAA contrast)
      stroke: '#ffffff',
      strokeThickness: 2
    });
    titleText.setOrigin(0.5, 0.5);
    this.add(titleText);

    // 2. Tree Visualizer Area (Centered at x=240, y=145)
    this.treeSprite = scene.add.image(centerX, 135, this.atlasKey, OrchardView.getTreeFrame(this.currentStage));
    this.treeSprite.setDisplaySize(130, 130);
    this.add(this.treeSprite);

    this.treeStageLabel = scene.add.text(centerX, 210, `Stage ${this.currentStage} Tree (${this.currentStage} Fruits Grown)`, {
      fontFamily: 'Lexend, system-ui, sans-serif',
      fontSize: '15px',
      color: '#166534', // Emerald 700
      stroke: '#ffffff',
      strokeThickness: 2
    });
    this.treeStageLabel.setOrigin(0.5, 0.5);
    this.add(this.treeStageLabel);

    // 3. Topic Selector Tabs (y=245)
    this.buildTopicTabs(scene);

    // 4. Level Cards Container (y=290 to y=750)
    this.levelCardsContainer = scene.add.container(0, 280);
    this.add(this.levelCardsContainer);
    this.renderLevelCards(scene);
  }

  private buildTopicTabs(scene: Phaser.Scene): void {
    const isGrade3 = curriculumService.getGrade() === 'grade3';
    const topics = [
      { id: 'phonics', label: 'Phonics' },
      { id: 'morphology', label: isGrade3 ? 'Roots' : 'Prefixes' },
      { id: 'vocabulary', label: 'Vocab' },
      { id: 'math', label: isGrade3 ? 'Math ×÷' : 'Math' }
    ];

    const tabWidth = 105;
    const tabHeight = 48;
    const startX = 60;
    const tabY = 245;

    topics.forEach((t, index) => {
      const tabX = startX + index * tabWidth;
      const tabContainer = scene.add.container(tabX, tabY);

      const bg = scene.add.graphics();
      tabContainer.add(bg);

      const label = scene.add.text(0, 0, t.label, {
        fontFamily: 'Lexend, system-ui, sans-serif',
        fontSize: '14px',
        color: '#0f172a',
        align: 'center'
      });
      label.setOrigin(0.5, 0.5);
      tabContainer.add(label);

      tabContainer.setSize(tabWidth - 6, tabHeight);
      tabContainer.setInteractive({ useHandCursor: true });
      tabContainer.on('pointerdown', () => {
        this.audio.playClick();
        this.selectTopic(t.id).catch(() => {});
      });

      this.topicTabContainers.set(t.id, tabContainer);
      this.add(tabContainer);
    });

    this.renderTabsVisual();
  }

  private renderTabsVisual(): void {
    const tabWidth = 105;
    const tabHeight = 48; // Hitbox >= 48px

    this.topicTabContainers.forEach((container, topicId) => {
      const bg = container.getAt(0) as Phaser.GameObjects.Graphics;
      const label = container.getAt(1) as Phaser.GameObjects.Text;

      bg.clear();
      const isActive = topicId === this.currentTopic;
      const w = tabWidth - 6;
      const h = tabHeight;

      if (isActive) {
        bg.fillStyle(0x075985, 1.0); // Active Sky 800 (WCAG AAA >= 7:1)
        bg.lineStyle(2, 0x0369a1, 1.0);
        label.setColor('#ffffff');
      } else {
        bg.fillStyle(0xffffff, 0.9); // Inactive white
        bg.lineStyle(1.5, 0x94a3b8, 1.0);
        label.setColor('#1e293b'); // Inactive Slate 800 (WCAG AAA >= 7:1)
      }

      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
    });
  }

  /**
   * Refreshes user progress, tree stage, and level cards from StorageService
   */
  public async refreshFromStorage(): Promise<void> {
    try {
      this.progress = await this.storage.getProgress();
      const stage = OrchardView.calculateTreeStage(this.progress.orchardGrowthStage);
      this.setTreeStage(stage);
      this.renderLevelCards(this.scene);
    } catch {
      // Fallback
    }
  }

  /**
   * Updates tree visualizer stage (1-5)
   */
  public setTreeStage(stage: number): void {
    this.currentStage = Math.max(1, Math.min(5, stage));
    const frame = OrchardView.getTreeFrame(this.currentStage);
    this.treeSprite.setFrame(frame);
    this.treeStageLabel.setText(`Stage ${this.currentStage} Tree (${this.currentStage} Fruits Grown)`);
  }

  public getTreeStage(): number {
    return this.currentStage;
  }

  /**
   * Switches the active curriculum topic and updates cards
   */
  public async selectTopic(topic: string): Promise<void> {
    this.currentTopic = topic;
    this.renderTabsVisual();
    this.renderLevelCards(this.scene);
  }

  public getCurrentTopic(): string {
    return this.currentTopic;
  }

  /**
   * Renders the 5 level cards for current topic with star ratings and lock states
   */
  private renderLevelCards(scene: Phaser.Scene): void {
    this.levelCardsContainer.removeAll(true);

    const levels = getTopicLevels(this.currentTopic);
    const cardWidth = 430;
    const cardHeight = 72; // Generous touch target >= 48px
    const cardSpacing = 80;
    const centerX = 240;

    levels.forEach((lvl, index) => {
      const cardY = index * cardSpacing + 36;
      const levelKey = StorageService.getLevelKey(
        this.currentTopic,
        lvl.levelNumber,
        curriculumService.getGrade()
      );

      const isUnlocked = this.progress
        ? Boolean(this.progress.unlockedLevels[levelKey])
        : lvl.levelNumber === 1;

      const stars = this.progress ? (this.progress.stars[levelKey] ?? 0) : 0;

      const card = scene.add.container(centerX, cardY);

      // Card Background
      const bg = scene.add.graphics();
      if (isUnlocked) {
        // Drop shadow
        bg.fillStyle(0x000000, 0.12);
        bg.fillRoundedRect(-cardWidth / 2 + 2, -cardHeight / 2 + 3, cardWidth, cardHeight, 16);

        // Card Fill & Border
        bg.fillStyle(0xffffff, 1.0);
        bg.lineStyle(2, 0x0284c7, 1.0); // Sky 600
        bg.fillRoundedRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 16);
        bg.strokeRoundedRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 16);
      } else {
        // Locked style: Muted gray background
        bg.fillStyle(0xf1f5f9, 0.9);
        bg.lineStyle(1.5, 0xcbcfd6, 1.0);
        bg.fillRoundedRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 16);
        bg.strokeRoundedRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 16);
      }
      card.add(bg);

      // Level Title Text in Lexend font
      const titleColor = isUnlocked ? '#0369a1' : '#334155'; // Slate 700 for locked (WCAG AAA >= 7:1)
      const title = scene.add.text(-cardWidth / 2 + 20, -18, lvl.name, {
        fontFamily: 'Lexend, system-ui, sans-serif',
        fontSize: '18px',
        color: titleColor
      });
      card.add(title);

      // Subtitle / rule description
      const subColor = isUnlocked ? '#475569' : '#334155'; // Slate 700 for locked (WCAG AAA >= 7:1)
      const subtitle = scene.add.text(-cardWidth / 2 + 20, 8, lvl.subtitle, {
        fontFamily: 'Lexend, system-ui, sans-serif',
        fontSize: '13px',
        color: subColor
      });
      card.add(subtitle);

      // Right Side: Stars or Lock Badge
      if (isUnlocked) {
        const starXOffsets = [cardWidth / 2 - 95, cardWidth / 2 - 60, cardWidth / 2 - 25];
        starXOffsets.forEach((sx, sIdx) => {
          const frame = sIdx < stars ? 'crown-star-full' : 'crown-star-empty';
          const starImg = scene.add.image(sx, 0, this.atlasKey, frame);
          starImg.setDisplaySize(30, 30);
          card.add(starImg);
        });

        // Touch Interaction (Touch target is full card 430 x 72 px, well >= 48px)
        card.setSize(cardWidth, cardHeight);
        card.setInteractive({ useHandCursor: true });
        card.on('pointerover', () => { card.setScale(1.02); });
        card.on('pointerout', () => { card.setScale(1.0); });
        card.on('pointerdown', () => {
          this.audio.playClick();
          if (this.config.onSelectLevel) {
            this.config.onSelectLevel(this.currentTopic, lvl.levelNumber);
          }
          this.emit('select-level', this.currentTopic, lvl.levelNumber);
        });
      } else {
        const lockText = scene.add.text(cardWidth / 2 - 50, 0, '🔒 Locked', {
          fontFamily: 'Lexend, system-ui, sans-serif',
          fontSize: '14px',
          color: '#334155' // Slate 700 (WCAG AAA >= 7:1)
        });
        lockText.setOrigin(0.5, 0.5);
        card.add(lockText);
      }

      this.levelCardsContainer.add(card);
    });
  }

  public getLevelCardsCount(): number {
    return this.levelCardsContainer.length;
  }
}
