/**
 * LevelIntroModal - Responsive, HiDPI Pre-Level Instructions Modal Dialog
 *
 * Adapts cleanly to both portrait phones and short landscape screens (2-column
 * horizontal split when height < 520) so zero content ever clips.
 */
import Phaser from 'phaser';
import { IAudioSynthesizer, audioService } from '../services/audio.service';
import { getViewportMetrics } from './layout';
import {
  THEME_COLORS,
  TOPIC_THEMES,
  createCrispText,
  createPillButton,
  drawStoryCard
} from './theme';

export interface LevelIntroModalConfig {
  topic: string;
  levelNumber: number;
  title: string;
  prompt: string;
  description?: string;
  targetPatterns?: string[];
  sampleWords?: string[];
  onStart: () => void;
  audio?: IAudioSynthesizer;
}

export class LevelIntroModal extends Phaser.GameObjects.Container {
  private config: LevelIntroModalConfig;
  private audio: IAudioSynthesizer;
  private startButtonContainer!: Phaser.GameObjects.Container;
  private isDismissed: boolean = false;
  private resizeHandler?: () => void;

  constructor(scene: Phaser.Scene, config: LevelIntroModalConfig) {
    super(scene, 0, 0);

    this.config = config;
    this.audio = config.audio ?? audioService;

    this.buildUI(scene);

    scene.add.existing(this);
    this.setDepth(900);

    // Auto-speak mission prompt if TTS is enabled and audio is not muted
    if (this.audio.isTtsEnabled() && !this.audio.isMuted()) {
      this.speakMission();
    }

    // Keyboard accessibility: ENTER or SPACE starts the level
    if (typeof scene.input?.keyboard?.once === 'function') {
      scene.input.keyboard.once('keydown-ENTER', () => this.dismiss());
      scene.input.keyboard.once('keydown-SPACE', () => this.dismiss());
    }

    // Live resize reflow
    this.resizeHandler = () => {
      if (!this.isDismissed && this.active && this.scene) {
        this.removeAll(true);
        this.buildUI(this.scene);
      }
    };
    scene.scale?.on?.('resize', this.resizeHandler);
  }

  private buildUI(scene: Phaser.Scene): void {
    const viewW = scene.cameras?.main?.width || 480;
    const viewH = scene.cameras?.main?.height || 800;
    const metrics = getViewportMetrics(viewW, viewH);
    const { width, height, isLandscape, isCompactHeight } = metrics;
    const centerX = Math.round(width / 2);
    const centerY = Math.round(height / 2);

    const topicTheme = TOPIC_THEMES[this.config.topic.toLowerCase()] ?? TOPIC_THEMES.phonics!;

    // 1. Backdrop overlay
    const backdrop = scene.add.rectangle(centerX, centerY, width, height, THEME_COLORS.nightBackdrop, 0.8);
    backdrop.setInteractive();
    this.add(backdrop);

    const useHorizontalSplit = isLandscape && (isCompactHeight || width >= 660);

    if (useHorizontalSplit) {
      // 2-Column Landscape Storybook Card (fits comfortably even on 844x390 landscape phones!)
      const cardW = Math.min(width - 32, 680);
      const cardH = Math.min(height - 28, 340);
      const cardX = Math.round(centerX - cardW / 2);
      const cardY = Math.round(centerY - cardH / 2);
      const headerH = 62;

      const panelGraphics = scene.add.graphics();
      drawStoryCard(panelGraphics, cardX, cardY, cardW, cardH, {
        radius: 24,
        fillColor: THEME_COLORS.creamCard,
        borderColor: topicTheme.border,
        borderWidth: 3,
        headerColor: topicTheme.primary,
        headerHeight: headerH
      });
      this.add(panelGraphics);

      const badgeStr = `LEVEL ${this.config.levelNumber} • ${this.config.topic.toUpperCase()}`;
      this.add(
        createCrispText(scene, centerX, cardY + 20, badgeStr, {
          fontSize: '12px',
          color: '#e0f2fe',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      this.add(
        createCrispText(scene, centerX, cardY + 44, this.config.title, {
          fontSize: '19px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      // Left Column: Mission Prompt & Examples
      const leftW = Math.round(cardW * 0.56);
      const leftCenterX = cardX + Math.round(leftW / 2) + 16;
      const bodyTop = cardY + headerH + 16;

      this.add(
        createCrispText(scene, leftCenterX, bodyTop + 6, 'YOUR MISSION', {
          fontSize: '12px',
          color: topicTheme.textHex,
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      const boxW = leftW - 20;
      const boxH = 96;
      const promptBox = scene.add.graphics();
      promptBox.fillStyle(0xffffff, 1);
      promptBox.lineStyle(2, THEME_COLORS.slateBorder, 1);
      promptBox.fillRoundedRect(leftCenterX - boxW / 2, bodyTop + 20, boxW, boxH, 14);
      promptBox.strokeRoundedRect(leftCenterX - boxW / 2, bodyTop + 20, boxW, boxH, 14);
      this.add(promptBox);

      this.add(
        createCrispText(scene, leftCenterX, bodyTop + 20 + boxH / 2, this.config.prompt, {
          fontSize: '17px',
          color: '#0f172a',
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: boxW - 24, useAdvancedWrap: true }
        }).setOrigin(0.5)
      );

      if (this.config.sampleWords && this.config.sampleWords.length > 0) {
        const wordsStr = this.config.sampleWords.map((w) => `"${w}"`).join('  •  ');
        const exY = bodyTop + boxH + 34;
        const exBg = scene.add.graphics();
        exBg.fillStyle(THEME_COLORS.emeraldSoft, 1);
        exBg.lineStyle(2, 0x86efac, 1);
        exBg.fillRoundedRect(leftCenterX - boxW / 2, exY, boxW, 42, 12);
        exBg.strokeRoundedRect(leftCenterX - boxW / 2, exY, boxW, 42, 12);
        this.add(exBg);

        this.add(
          createCrispText(scene, leftCenterX, exY + 21, wordsStr, {
            fontSize: '15px',
            color: '#15803d',
            fontStyle: 'bold',
            align: 'center'
          }).setOrigin(0.5)
        );
      }

      // Right Column: Princess Penelope + Audio + Play CTA
      const rightCenterX = cardX + leftW + Math.round((cardW - leftW) / 2);

      if (scene.textures.exists('atlas')) {
        const princess = scene.add.image(rightCenterX, bodyTop + 44, 'atlas', 'princess-idle-1');
        princess.setDisplaySize(54, 72);
        this.add(princess);
      }

      const listenBtn = createPillButton(scene, {
        x: rightCenterX,
        y: cardY + cardH - 114,
        width: 210,
        height: 48,
        label: '🔊 Hear Mission',
        fillColor: 0xf1f5f9,
        borderColor: 0x94a3b8,
        textColor: '#0f172a',
        fontSize: '15px',
        onClick: () => this.speakMission()
      });
      this.add(listenBtn);

      this.startButtonContainer = createPillButton(scene, {
        x: rightCenterX,
        y: cardY + cardH - 50,
        width: 240,
        height: 56,
        label: "Let's Play! ▶",
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '19px',
        onClick: () => this.dismiss()
      });
      this.add(this.startButtonContainer);
    } else {
      // Portrait Vertical Storybook Card
      const cardW = Math.min(width - 32, 420);
      const cardH = Math.min(height - 40, 500);
      const cardX = Math.round(centerX - cardW / 2);
      const cardY = Math.round(centerY - cardH / 2);
      const headerH = 72;

      const panelGraphics = scene.add.graphics();
      drawStoryCard(panelGraphics, cardX, cardY, cardW, cardH, {
        radius: 24,
        fillColor: THEME_COLORS.creamCard,
        borderColor: topicTheme.border,
        borderWidth: 3,
        headerColor: topicTheme.primary,
        headerHeight: headerH
      });
      this.add(panelGraphics);

      const badgeStr = `LEVEL ${this.config.levelNumber} • ${this.config.topic.toUpperCase()}`;
      this.add(
        createCrispText(scene, centerX, cardY + 22, badgeStr, {
          fontSize: '13px',
          color: '#e0f2fe',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      this.add(
        createCrispText(scene, centerX, cardY + 48, this.config.title, {
          fontSize: '20px',
          color: '#ffffff',
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: cardW - 32, useAdvancedWrap: true }
        }).setOrigin(0.5)
      );

      let currentY = cardY + headerH + 24;

      this.add(
        createCrispText(scene, centerX, currentY, 'YOUR MISSION', {
          fontSize: '14px',
          color: topicTheme.textHex,
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      currentY += 22;

      const promptBoxW = cardW - 40;
      const promptBoxH = 104;
      const promptBox = scene.add.graphics();
      promptBox.fillStyle(0xffffff, 1);
      promptBox.lineStyle(2, THEME_COLORS.slateBorder, 1);
      promptBox.fillRoundedRect(centerX - promptBoxW / 2, currentY, promptBoxW, promptBoxH, 16);
      promptBox.strokeRoundedRect(centerX - promptBoxW / 2, currentY, promptBoxW, promptBoxH, 16);
      this.add(promptBox);

      this.add(
        createCrispText(scene, centerX, currentY + promptBoxH / 2, this.config.prompt, {
          fontSize: '18px',
          color: '#0f172a',
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: promptBoxW - 28, useAdvancedWrap: true }
        }).setOrigin(0.5)
      );

      currentY += promptBoxH + 18;

      if (this.config.sampleWords && this.config.sampleWords.length > 0) {
        this.add(
          createCrispText(scene, centerX, currentY, 'LOOK FOR EXAMPLES LIKE:', {
            fontSize: '12px',
            color: '#475569',
            fontStyle: 'bold'
          }).setOrigin(0.5)
        );
        currentY += 18;

        const wordsStr = this.config.sampleWords.map((w) => `"${w}"`).join('  •  ');
        const exW = cardW - 48;
        const exH = 44;
        const examplesBg = scene.add.graphics();
        examplesBg.fillStyle(THEME_COLORS.emeraldSoft, 1);
        examplesBg.lineStyle(2, 0x86efac, 1);
        examplesBg.fillRoundedRect(centerX - exW / 2, currentY, exW, exH, 12);
        examplesBg.strokeRoundedRect(centerX - exW / 2, currentY, exW, exH, 12);
        this.add(examplesBg);

        this.add(
          createCrispText(scene, centerX, currentY + exH / 2, wordsStr, {
            fontSize: '16px',
            color: '#15803d',
            fontStyle: 'bold',
            align: 'center'
          }).setOrigin(0.5)
        );
      } else if (this.config.description) {
        this.add(
          createCrispText(scene, centerX, currentY + 22, this.config.description, {
            fontSize: '15px',
            color: '#334155',
            align: 'center',
            wordWrap: { width: cardW - 48, useAdvancedWrap: true }
          }).setOrigin(0.5)
        );
      }

      const listenBtn = createPillButton(scene, {
        x: centerX,
        y: cardY + cardH - 110,
        width: 190,
        height: 48,
        label: '🔊 Hear Mission',
        fillColor: 0xf1f5f9,
        borderColor: 0x94a3b8,
        textColor: '#0f172a',
        fontSize: '15px',
        onClick: () => this.speakMission()
      });
      this.add(listenBtn);

      this.startButtonContainer = createPillButton(scene, {
        x: centerX,
        y: cardY + cardH - 46,
        width: 240,
        height: 56,
        label: "Let's Play! ▶",
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '20px',
        onClick: () => this.dismiss()
      });
      this.add(this.startButtonContainer);
    }
  }

  public speakMission(): void {
    this.audio.speakPrompt(`${this.config.title}. ${this.config.prompt}`).catch(() => {});
  }

  public dismiss(): void {
    if (this.isDismissed) return;
    this.isDismissed = true;

    if (this.resizeHandler && this.scene?.scale) {
      this.scene.scale.off('resize', this.resizeHandler);
    }

    this.audio.playClick();
    this.audio.stopSpeaking();

    if (this.config.onStart) {
      this.config.onStart();
    }
    this.emit('start');

    this.destroy();
  }

  public getStartButtonSize(): { width: number; height: number } {
    return { width: 240, height: 56 };
  }

  public getPrompt(): string {
    return this.config.prompt;
  }

  public getTitle(): string {
    return this.config.title;
  }
}
