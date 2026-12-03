/**
 * HUD - Crisp HiDPI, Dual-Orientation Heads-Up Display for Catch the Fruit
 *
 * Satisfies:
 * - Responsive portrait & landscape layout (`layout(width, height)`).
 * - Crisp HiDPI vector-drawn Pause & Sound toggle buttons (touch target >= 48px).
 * - Top prompt banner displaying current target with speaker cue to re-hear TTS.
 * - Score counter, combo streak pill, and 3 star badges from the packed atlas.
 * - WCAG AAA color contrast standards (contrast ratio >= 7:1).
 */
import Phaser from 'phaser';
import { IAudioSynthesizer, audioService } from '../services/audio.service';
import { getLogicalViewport, getViewportMetrics } from './layout';
import {
  THEME_COLORS,
  createCrispIconButton,
  createCrispText,
  drawOrchardTag,
  drawStoryCard
} from './theme';

export interface HUDConfig {
  score?: number;
  combo?: number;
  stars?: number;
  prompt?: string;
  subtext?: string;
  isMuted?: boolean;
  onPause?: () => void;
  onToggleSound?: (muted: boolean) => void;
  audio?: IAudioSynthesizer;
  atlasKey?: string;
}

export class HUD extends Phaser.GameObjects.Container {
  private config: HUDConfig;
  private audio: IAudioSynthesizer;
  private atlasKey: string;

  private score: number = 0;
  private combo: number = 0;
  private stars: number = 0;
  private currentPrompt: string = '';
  private currentSubtext: string = '';
  private muted: boolean = false;

  private topBarScrim!: Phaser.GameObjects.Graphics;
  private pauseButtonContainer!: Phaser.GameObjects.Container;
  private soundButtonContainer!: Phaser.GameObjects.Container;
  private setSoundIconFn!: (kind: 'sound-on' | 'sound-off') => void;
  private starSprites: Phaser.GameObjects.Image[] = [];
  private scorePillContainer!: Phaser.GameObjects.Container;
  private scorePillBg!: Phaser.GameObjects.Graphics;
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private bannerContainer!: Phaser.GameObjects.Container;
  private bannerGraphics!: Phaser.GameObjects.Graphics;
  private promptText!: Phaser.GameObjects.Text;
  private subtextText!: Phaser.GameObjects.Text;
  private speakerChip!: Phaser.GameObjects.Container;

  constructor(scene: Phaser.Scene, config: HUDConfig = {}) {
    super(scene, 0, 0);

    this.config = config;
    this.audio = config.audio ?? audioService;
    this.atlasKey = config.atlasKey ?? 'atlas';
    this.score = config.score ?? 0;
    this.combo = config.combo ?? 0;
    this.stars = config.stars ?? 0;
    this.currentPrompt = config.prompt ?? 'Catch the Fruit!';
    this.currentSubtext = config.subtext ?? '';
    this.muted = config.isMuted ?? this.audio.isMuted();

    this.buildHUD(scene);

    scene.add.existing(this);
    this.setDepth(500);
  }

  private buildHUD(scene: Phaser.Scene): void {
    const { width: viewW, height: viewH } = getLogicalViewport(scene);

    // Subtle carved-timber shadow along top edge so controls pop cleanly over bright pixel sky
    this.topBarScrim = scene.add.graphics();
    this.add(this.topBarScrim);

    // 1. 16-Bit Brass-Rimmed Pause Medallion (52x52px >= 48px touch target)
    const pauseCtrl = createCrispIconButton(scene, {
      x: 38,
      y: 36,
      size: 52,
      icon: 'pause',
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid,
      iconColor: THEME_COLORS.inkDark,
      onClick: () => {
        this.audio.playClick();
        if (this.config.onPause) {
          this.config.onPause();
        }
        this.emit('pause');
      }
    });
    this.pauseButtonContainer = pauseCtrl.container;
    this.add(this.pauseButtonContainer);

    // 2. 16-Bit Brass-Rimmed Sound Toggle Medallion (52x52px >= 48px touch target)
    const soundCtrl = createCrispIconButton(scene, {
      x: 100,
      y: 36,
      size: 52,
      icon: this.muted ? 'sound-off' : 'sound-on',
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid,
      iconColor: THEME_COLORS.inkDark,
      onClick: () => {
        this.toggleSound();
      }
    });
    this.soundButtonContainer = soundCtrl.container;
    this.setSoundIconFn = (kind) => soundCtrl.setIcon(kind);
    this.add(this.soundButtonContainer);

    // 3. 3 Star Badges from packed atlas
    this.starSprites = [0, 1, 2].map((index) => {
      const frame = index < this.stars ? 'star-full' : 'star-empty';
      const star = scene.add.image(0, 36, this.atlasKey, frame);
      star.setDisplaySize(32, 32);
      this.add(star);
      return star;
    });

    // 4. Carved Oak & Parchment Score Plaque (Right-aligned)
    this.scorePillContainer = scene.add.container(0, 36);
    this.scorePillBg = scene.add.graphics();
    drawOrchardTag(this.scorePillBg, -116, -22, 116, 44, {
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid,
      radius: 10
    });
    this.scorePillContainer.add(this.scorePillBg);

    if (scene.textures && scene.textures.exists(this.atlasKey)) {
      const coinIcon = scene.add.image(-96, 0, this.atlasKey, 'coin-gold');
      coinIcon.setDisplaySize(22, 22);
      this.scorePillContainer.add(coinIcon);
    }

    this.scoreText = createCrispText(scene, -14, -3, `${this.score}`, {
      fontSize: '20px',
      color: '#24140c',
      fontStyle: 'bold',
      align: 'right'
    }).setOrigin(1, 0.5);

    this.comboText = createCrispText(scene, -14, 14, this.getComboString(), {
      fontSize: '11px',
      color: '#7c3f06',
      fontStyle: 'bold',
      align: 'right'
    }).setOrigin(1, 0.5);
    this.comboText.setVisible(this.combo >= 2);

    this.scorePillContainer.add([this.scoreText, this.comboText]);
    this.add(this.scorePillContainer);

    // 5. Interactive Carved-Oak Prompt Scroll
    this.buildPromptBanner(scene);

    // Apply responsive coordinates for current viewport
    this.layout(viewW, viewH);
  }

  private buildPromptBanner(scene: Phaser.Scene): void {
    this.bannerContainer = scene.add.container(240, 108);

    this.bannerGraphics = scene.add.graphics();
    this.bannerContainer.add(this.bannerGraphics);

    const promptY = this.currentSubtext ? -9 : 0;
    this.promptText = createCrispText(scene, -14, promptY, this.currentPrompt, {
      fontSize: '19px',
      color: '#24140c',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: 380, useAdvancedWrap: true }
    }).setOrigin(0.5, 0.5);
    this.bannerContainer.add(this.promptText);

    this.subtextText = createCrispText(scene, -14, 16, this.currentSubtext, {
      fontSize: '13px',
      color: '#5c3a21',
      fontStyle: 'bold',
      align: 'center'
    }).setOrigin(0.5, 0.5);
    this.subtextText.setVisible(Boolean(this.currentSubtext));
    this.bannerContainer.add(this.subtextText);

    // Brass-rimmed vector speaker medallion on right edge of prompt scroll
    this.speakerChip = scene.add.container(190, 0);
    const chipBg = scene.add.graphics();
    chipBg.fillStyle(THEME_COLORS.walnutInk, 1);
    chipBg.fillRoundedRect(-19, -19, 38, 38, 19);
    chipBg.fillStyle(THEME_COLORS.brassGold, 0.9);
    chipBg.fillRoundedRect(-17, -17, 34, 34, 17);
    chipBg.fillStyle(THEME_COLORS.parchmentDeep, 1);
    chipBg.fillRoundedRect(-15, -15, 30, 30, 15);
    // Crisp vector speaker glyph
    chipBg.fillStyle(THEME_COLORS.inkDark, 1);
    if (typeof chipBg.fillRect === 'function') {
      chipBg.fillRect(-8, -3, 4, 6);
    }
    if (typeof chipBg.fillTriangle === 'function') {
      chipBg.fillTriangle(-5, -3, 1, -8, 1, 8);
      chipBg.fillTriangle(-5, 3, 1, 8, -5, -3);
    }
    if (typeof chipBg.beginPath === 'function' && typeof chipBg.arc === 'function') {
      chipBg.lineStyle(2, THEME_COLORS.inkDark, 1);
      chipBg.beginPath();
      chipBg.arc(2, 0, 5, -0.7, 0.7);
      chipBg.strokePath();
      chipBg.beginPath();
      chipBg.arc(2, 0, 8, -0.7, 0.7);
      chipBg.strokePath();
    }
    this.speakerChip.add(chipBg);
    this.bannerContainer.add(this.speakerChip);

    this.bannerContainer.setSize(440, 62);
    this.bannerContainer.setInteractive({ useHandCursor: true });
    this.bannerContainer.on('pointerdown', () => {
      this.audio.playClick();
      this.speakPrompt();
      scene.tweens.add({
        targets: this.bannerContainer,
        scaleX: 1.02,
        scaleY: 1.02,
        duration: 80,
        yoyo: true,
        ease: 'Quad.easeInOut'
      });
    });

    this.add(this.bannerContainer);
  }

  /**
   * Reflows HUD controls and prompt banner cleanly for any portrait or landscape viewport.
   */
  public layout(viewWidth: number, viewHeight: number): void {
    const metrics = getViewportMetrics(viewWidth, viewHeight);
    const { width, isCompactHeight, safePadding } = metrics;
    const topY = isCompactHeight ? 30 : 36;

    // Warm dark-oak header tint along top edge so controls pop over bright pixel sky
    this.topBarScrim.clear();
    this.topBarScrim.fillStyle(THEME_COLORS.walnutInk, 0.34);
    this.topBarScrim.fillRoundedRect(0, 0, width, isCompactHeight ? 58 : 68, 0);
    this.topBarScrim.fillStyle(THEME_COLORS.brassGold, 0.45);
    this.topBarScrim.fillRoundedRect(0, isCompactHeight ? 57 : 67, width, 2, 0);

    this.pauseButtonContainer.x = safePadding + 26;
    this.pauseButtonContainer.y = topY;
    this.soundButtonContainer.x = safePadding + 86;
    this.soundButtonContainer.y = topY;
    this.scorePillContainer.x = width - safePadding;
    this.scorePillContainer.y = topY;

    // Center 3 stars between left buttons and right score pill
    const leftEdge = safePadding + 124;
    const rightEdge = width - safePadding - 126;
    const starCenterX = Math.round((leftEdge + rightEdge) / 2);
    const starSpacing = rightEdge - leftEdge > 150 ? 36 : 30;
    this.starSprites.forEach((star, i) => {
      star.x = starCenterX + (i - 1) * starSpacing;
      star.y = topY;
      star.setDisplaySize(isCompactHeight ? 28 : 32, isCompactHeight ? 28 : 32);
    });

    // Prompt banner centered below top bar — dynamically tall enough for 2-line prompts + subtext
    const bannerW = Math.min(width - safePadding * 2, metrics.isLandscape ? 640 : 456);
    const promptFont = isCompactHeight ? '16px' : width < 430 ? '16px' : '18px';
    if (typeof this.promptText.setWordWrapWidth === 'function') {
      this.promptText.setWordWrapWidth(bannerW - 92, true);
    }
    if (typeof this.promptText.setFontSize === 'function') {
      this.promptText.setFontSize(promptFont);
    }

    const measuredPromptH = Math.ceil(this.promptText.height || 24);
    const bannerH = Math.max(isCompactHeight ? 62 : 74, measuredPromptH + (this.currentSubtext ? 38 : 26));
    const bannerY = (isCompactHeight ? 62 : 74) + Math.round(bannerH / 2);

    this.bannerContainer.x = Math.round(width / 2);
    this.bannerContainer.y = bannerY;
    this.renderBannerGraphics(bannerW, bannerH);
    this.bannerContainer.setSize(bannerW, bannerH);
    if (this.bannerContainer.input && this.bannerContainer.input.hitArea instanceof Phaser.Geom.Rectangle) {
      this.bannerContainer.input.hitArea.setTo(-bannerW / 2, -bannerH / 2, bannerW, bannerH);
    }

    this.promptText.x = -18;
    this.promptText.y = this.currentSubtext ? -10 : 0;

    this.subtextText.x = -18;
    this.subtextText.y = Math.round(bannerH / 2 - 16);
    this.speakerChip.x = Math.round(bannerW / 2 - 30);
    this.speakerChip.y = 0;
  }

  private renderBannerGraphics(w: number, h: number): void {
    drawStoryCard(this.bannerGraphics, -w / 2, -h / 2, w, h, {
      radius: 12,
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid
    });
  }

  private getComboString(): string {
    return this.combo >= 2 ? `${this.combo}x COMBO!` : '';
  }

  public speakPrompt(): void {
    this.audio.playClick();
    const fullText = this.currentSubtext ? `${this.currentPrompt}. ${this.currentSubtext}` : this.currentPrompt;
    this.audio.speakPrompt(fullText).catch(() => {});
  }

  public toggleSound(): void {
    const newMuted = this.audio.toggleMute();
    this.setMuted(newMuted);

    if (this.config.onToggleSound) {
      this.config.onToggleSound(newMuted);
    }
    this.emit('toggle-sound', newMuted);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.setSoundIconFn(this.muted ? 'sound-off' : 'sound-on');
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updatePrompt(prompt: string, subtext: string = ''): void {
    this.currentPrompt = prompt;
    this.currentSubtext = subtext;

    this.promptText.setText(prompt);
    this.subtextText.setText(subtext);
    this.subtextText.setVisible(Boolean(subtext));

    if (this.scene?.cameras?.main) {
      const { width, height } = getLogicalViewport(this.scene);
      this.layout(width, height);
    } else {
      const promptY = subtext ? -10 : 0;
      this.promptText.setY(promptY);
    }
  }

  public updateScore(score: number): void {
    this.score = score;
    this.scoreText.setText(`${this.score}`);
  }

  public updateCombo(combo: number): void {
    this.combo = combo;
    this.comboText.setText(this.getComboString());
    this.comboText.setVisible(this.combo >= 2);
  }

  public updateStars(starsCount: number): void {
    this.stars = Math.max(0, Math.min(3, starsCount));
    this.starSprites.forEach((sprite, index) => {
      const frame = index < this.stars ? 'star-full' : 'star-empty';
      sprite.setFrame(frame);
    });
  }

  public getScore(): number {
    return this.score;
  }

  public getCombo(): number {
    return this.combo;
  }

  public getStars(): number {
    return this.stars;
  }

  public getPrompt(): string {
    return this.currentPrompt;
  }

  public getSubtext(): string {
    return this.currentSubtext;
  }

  public getPauseButtonSize(): { width: number; height: number } {
    return { width: 52, height: 52 };
  }

  public getSoundButtonSize(): { width: number; height: number } {
    return { width: 52, height: 52 };
  }
}
