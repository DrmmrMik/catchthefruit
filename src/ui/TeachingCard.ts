/**
 * TeachingCard - Responsive, HiDPI 3-Mistake Remediation Modal Dialog
 *
 * Adapts cleanly to portrait phones and compact landscape viewports so
 * phonological / morphological hints are always crisp and never clip.
 */
import Phaser from 'phaser';
import { StorageService, storageService } from '../services/storage.service';
import { IAudioSynthesizer, audioService } from '../services/audio.service';
import { getViewportMetrics } from './layout';
import { THEME_COLORS, createCrispText, createPillButton, drawStoryCard } from './theme';

export interface TeachingCardConfig {
  word: string;
  pattern: string;
  explanation: string;
  ruleTitle?: string;
  segmentation?: string;
  topic?: string;
  onResume?: () => void;
  autoSpeak?: boolean;
  storage?: StorageService;
  audio?: IAudioSynthesizer;
}

export class TeachingCard extends Phaser.GameObjects.Container {
  private config: TeachingCardConfig;
  private storage: StorageService;
  private audio: IAudioSynthesizer;
  private resumeButtonContainer!: Phaser.GameObjects.Container;
  private listenButtonContainer!: Phaser.GameObjects.Container;
  private isDismissed: boolean = false;
  private resizeHandler?: () => void;

  constructor(scene: Phaser.Scene, config: TeachingCardConfig) {
    super(scene, 0, 0);

    this.config = config;
    this.storage = config.storage ?? storageService;
    this.audio = config.audio ?? audioService;

    this.buildUI(scene);

    scene.add.existing(this);
    this.setDepth(1000);

    if (config.autoSpeak === true) {
      this.speakExplanation();
    }

    if (typeof scene.input?.keyboard?.once === 'function') {
      scene.input.keyboard.once('keydown-ENTER', () => this.dismiss());
      scene.input.keyboard.once('keydown-SPACE', () => this.dismiss());
    }

    this.resizeHandler = () => {
      if (!this.isDismissed && this.active && this.scene) {
        this.removeAll(true);
        this.buildUI(this.scene);
      }
    };
    scene.scale?.on?.('resize', this.resizeHandler);
  }

  public static shouldTrigger(consecutiveMistakes: number): boolean {
    return consecutiveMistakes >= 3;
  }

  public static show(scene: Phaser.Scene, config: TeachingCardConfig): TeachingCard {
    return new TeachingCard(scene, config);
  }

  private buildUI(scene: Phaser.Scene): void {
    const viewW = scene.cameras?.main?.width || 480;
    const viewH = scene.cameras?.main?.height || 800;
    const metrics = getViewportMetrics(viewW, viewH);
    const { width, height, isLandscape, isCompactHeight } = metrics;
    const centerX = Math.round(width / 2);
    const centerY = Math.round(height / 2);

    const backdrop = scene.add.rectangle(centerX, centerY, width, height, THEME_COLORS.nightBackdrop, 0.82);
    backdrop.setInteractive();
    this.add(backdrop);

    const titleStr = this.config.ruleTitle || '💡 Rule Hint';
    const useHorizontalSplit = isLandscape && (isCompactHeight || width >= 660);

    if (useHorizontalSplit) {
      const cardW = Math.min(width - 32, 680);
      const cardH = Math.min(height - 28, 336);
      const cardX = Math.round(centerX - cardW / 2);
      const cardY = Math.round(centerY - cardH / 2);
      const headerH = 58;

      const panelGraphics = scene.add.graphics();
      drawStoryCard(panelGraphics, cardX, cardY, cardW, cardH, {
        radius: 24,
        fillColor: THEME_COLORS.creamCard,
        borderColor: THEME_COLORS.skyBorder,
        borderWidth: 3,
        headerColor: THEME_COLORS.skyPrimary,
        headerHeight: headerH
      });
      this.add(panelGraphics);

      this.add(
        createCrispText(scene, centerX, cardY + headerH / 2, titleStr, {
          fontSize: '20px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      // Left column: Target word pill, segmentation, explanation
      const leftW = Math.round(cardW * 0.58);
      const leftX = cardX + Math.round(leftW / 2) + 14;
      let curY = cardY + headerH + 34;

      const badgeW = Math.min(leftW - 36, 260);
      const badgeGfx = scene.add.graphics();
      badgeGfx.fillStyle(THEME_COLORS.skySoft, 1);
      badgeGfx.lineStyle(2, 0x38bdf8, 1);
      badgeGfx.fillRoundedRect(leftX - badgeW / 2, curY - 22, badgeW, 44, 22);
      badgeGfx.strokeRoundedRect(leftX - badgeW / 2, curY - 22, badgeW, 44, 22);
      this.add(badgeGfx);

      this.add(
        createCrispText(scene, leftX, curY, this.config.word.toUpperCase(), {
          fontSize: '24px',
          color: '#0369a1',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      curY += 38;

      if (this.config.segmentation) {
        const segW = Math.min(leftW - 24, 320);
        const segBox = scene.add.graphics();
        segBox.fillStyle(0xfef3c7, 1);
        segBox.lineStyle(2, 0xf59e0b, 1);
        segBox.fillRoundedRect(leftX - segW / 2, curY - 16, segW, 38, 12);
        segBox.strokeRoundedRect(leftX - segW / 2, curY - 16, segW, 38, 12);
        this.add(segBox);

        this.add(
          createCrispText(scene, leftX, curY + 3, this.config.segmentation, {
            fontSize: '18px',
            color: '#92400e',
            fontStyle: 'bold'
          }).setOrigin(0.5)
        );
        curY += 44;
      } else {
        curY += 12;
      }

      this.add(
        createCrispText(scene, leftX, curY + 26, this.config.explanation, {
          fontSize: '16px',
          color: '#0f172a',
          align: 'center',
          wordWrap: { width: leftW - 32, useAdvancedWrap: true }
        }).setOrigin(0.5)
      );

      // Right column: Princess thinking + Audio + Resume CTA
      const rightX = cardX + leftW + Math.round((cardW - leftW) / 2);

      if (scene.textures.exists('atlas')) {
        const princess = scene.add.image(rightX, cardY + headerH + 54, 'atlas', 'princess-think');
        princess.setDisplaySize(54, 72);
        this.add(princess);
      }

      this.listenButtonContainer = createPillButton(scene, {
        x: rightX,
        y: cardY + cardH - 112,
        width: 150,
        height: 48,
        label: '🔊 Hear Rule',
        fillColor: 0xf1f5f9,
        borderColor: 0x94a3b8,
        textColor: '#0f172a',
        fontSize: '15px',
        onClick: () => this.speakExplanation()
      });
      this.add(this.listenButtonContainer);

      this.resumeButtonContainer = createPillButton(scene, {
        x: rightX,
        y: cardY + cardH - 48,
        width: 240,
        height: 54,
        label: "I Got It! Let's Play",
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '17px',
        onClick: () => this.dismiss()
      });
      this.add(this.resumeButtonContainer);
    } else {
      // Portrait Vertical Storybook Card
      const cardW = Math.min(width - 32, 416);
      const cardH = Math.min(height - 40, 490);
      const cardX = Math.round(centerX - cardW / 2);
      const cardY = Math.round(centerY - cardH / 2);
      const headerH = 64;

      const panelGraphics = scene.add.graphics();
      drawStoryCard(panelGraphics, cardX, cardY, cardW, cardH, {
        radius: 24,
        fillColor: THEME_COLORS.creamCard,
        borderColor: THEME_COLORS.skyBorder,
        borderWidth: 3,
        headerColor: THEME_COLORS.skyPrimary,
        headerHeight: headerH
      });
      this.add(panelGraphics);

      this.add(
        createCrispText(scene, centerX, cardY + headerH / 2, titleStr, {
          fontSize: '21px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      let currentY = cardY + headerH + 40;

      const badgeW = Math.min(cardW - 60, 260);
      const badgeH = 46;
      const badgeGraphics = scene.add.graphics();
      badgeGraphics.fillStyle(THEME_COLORS.skySoft, 1);
      badgeGraphics.lineStyle(2, 0x38bdf8, 1);
      badgeGraphics.fillRoundedRect(centerX - badgeW / 2, currentY - badgeH / 2, badgeW, badgeH, 23);
      badgeGraphics.strokeRoundedRect(centerX - badgeW / 2, currentY - badgeH / 2, badgeW, badgeH, 23);
      this.add(badgeGraphics);

      this.add(
        createCrispText(scene, centerX, currentY, this.config.word.toUpperCase(), {
          fontSize: '26px',
          color: '#0369a1',
          fontStyle: 'bold',
          align: 'center'
        }).setOrigin(0.5)
      );

      currentY += 46;

      if (this.config.segmentation) {
        const segW = Math.min(cardW - 44, 340);
        const segBox = scene.add.graphics();
        segBox.fillStyle(0xfef3c7, 1);
        segBox.lineStyle(2, 0xf59e0b, 1);
        segBox.fillRoundedRect(centerX - segW / 2, currentY - 18, segW, 42, 12);
        segBox.strokeRoundedRect(centerX - segW / 2, currentY - 18, segW, 42, 12);
        this.add(segBox);

        this.add(
          createCrispText(scene, centerX, currentY + 3, this.config.segmentation, {
            fontSize: '19px',
            color: '#92400e',
            fontStyle: 'bold',
            align: 'center'
          }).setOrigin(0.5)
        );
        currentY += 50;
      } else {
        currentY += 12;
      }

      this.add(
        createCrispText(scene, centerX, currentY + 42, this.config.explanation, {
          fontSize: '17px',
          color: '#0f172a',
          align: 'center',
          wordWrap: { width: cardW - 52, useAdvancedWrap: true }
        }).setOrigin(0.5)
      );

      this.listenButtonContainer = createPillButton(scene, {
        x: centerX,
        y: cardY + cardH - 110,
        width: 150,
        height: 48,
        label: '🔊 Hear Rule',
        fillColor: 0xf1f5f9,
        borderColor: 0x94a3b8,
        textColor: '#0f172a',
        fontSize: '16px',
        onClick: () => this.speakExplanation()
      });
      this.add(this.listenButtonContainer);

      this.resumeButtonContainer = createPillButton(scene, {
        x: centerX,
        y: cardY + cardH - 46,
        width: 240,
        height: 54,
        label: "I Got It! Let's Play",
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '18px',
        onClick: () => this.dismiss()
      });
      this.add(this.resumeButtonContainer);
    }
  }

  public speakExplanation(): void {
    const title = this.config.ruleTitle || 'Phonics rule hint';
    const speech = `${title}. ${this.config.explanation}. Word is ${this.config.word}.`;
    this.audio.speakPrompt(speech).catch(() => {});
  }

  public async dismiss(): Promise<void> {
    if (this.isDismissed) return;
    this.isDismissed = true;

    if (this.resizeHandler && this.scene?.scale) {
      this.scene.scale.off('resize', this.resizeHandler);
    }

    this.audio.playClick();
    this.audio.stopSpeaking();

    try {
      await this.storage.resetConsecutiveMistakes();
    } catch {
      // Graceful fallback
    }

    if (this.config.onResume) {
      this.config.onResume();
    }
    this.emit('resume');

    this.destroy();
  }

  public getWord(): string {
    return this.config.word;
  }

  public getExplanation(): string {
    return this.config.explanation;
  }

  public getSegmentation(): string | undefined {
    return this.config.segmentation;
  }

  public getResumeButtonSize(): { width: number; height: number } {
    return { width: 240, height: 54 };
  }
}
