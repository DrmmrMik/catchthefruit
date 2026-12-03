import Phaser from 'phaser';
import { TopicType } from '../schema/curriculum.schema';
import { curriculumService } from '../services/curriculum.service';
import { audioService } from '../services/audio.service';
import { storageService, isReducedMotionActive } from '../services/storage.service';
import { decorationService } from '../services/decoration.service';
import { applyHiDpiCamera, fitCoverRect, getLogicalViewport, getViewportMetrics } from '../ui/layout';
import { THEME_COLORS, createCrispText, createPillButton, drawStoryCard } from '../ui/theme';

export interface RoundSummaryData {
  topic: TopicType;
  levelNumber: number;
  score: number;
  accuracy: number;
  stars: number;
  isMastered: boolean;
  orchardGrew?: boolean;
  coinsEarned?: number;
}

export class RoundSummaryScene extends Phaser.Scene {
  private summaryData!: RoundSummaryData;
  private rootContainer?: Phaser.GameObjects.Container;
  private affordableItemName?: string;
  private resizeHandler?: () => void;

  constructor() {
    super({ key: 'RoundSummaryScene' });
  }

  init(data: RoundSummaryData): void {
    this.summaryData = data;
    this.affordableItemName = undefined;
  }

  create(): void {
    applyHiDpiCamera(this);
    this.cameras.main.setBackgroundColor('#2c1810');

    this.renderSummary(true);

    // Zeigarnik Marketplace Affordability Bridge
    storageService.getProgress().then((progress) => {
      const affordable = decorationService
        .getCatalog()
        .items.find(
          (item) => !(progress.inventory ?? []).includes(item.id) && (progress.coins ?? 0) >= item.price
        );
      if (affordable && this.scene.isActive('RoundSummaryScene')) {
        this.affordableItemName = affordable.name;
        this.renderSummary(false);
      }
    });

    const nextLevel = curriculumService.getLevel(this.summaryData.topic, this.summaryData.levelNumber + 1);
    const hasNext = Boolean(this.summaryData.isMastered && nextLevel);

    // Keyboard shortcuts: ENTER triggers primary CTA, ESC returns to Main Menu
    if (typeof this.input?.keyboard?.on === 'function') {
      this.input.keyboard.on('keydown-ENTER', () => {
        audioService.playClick();
        if (hasNext) {
          this.scene.start('GameScene', {
            topic: this.summaryData.topic,
            levelNumber: this.summaryData.levelNumber + 1
          });
        } else {
          this.scene.start('GameScene', {
            topic: this.summaryData.topic,
            levelNumber: this.summaryData.levelNumber,
            skipIntro: true
          });
        }
      });
      this.input.keyboard.on('keydown-ESC', () => {
        audioService.playClick();
        this.scene.start('MenuScene', { topic: this.summaryData.topic });
      });
    }

    this.resizeHandler = () => {
      if (this.scene.isActive('RoundSummaryScene')) {
        this.renderSummary(false);
      }
    };
    this.scale?.on?.('resize', this.resizeHandler);
    this.events?.once?.('shutdown', () => {
      if (this.resizeHandler) {
        this.scale?.off?.('resize', this.resizeHandler);
      }
    });
  }

  private renderSummary(animateEntrance: boolean): void {
    if (this.rootContainer) {
      this.rootContainer.destroy();
    }

    applyHiDpiCamera(this);
    const vp = getLogicalViewport(this);
    const metrics = getViewportMetrics(vp.width, vp.height);
    const { width, height, isLandscape, isCompactHeight } = metrics;
    const reducedMotion = isReducedMotionActive(false);

    const root = this.add.container(0, 0);
    this.rootContainer = root;

    // Aspect-cover orchard backdrop with soft celebratory wash
    const bgKey =
      isLandscape && this.textures.exists('background-landscape')
        ? 'background-landscape'
        : this.textures.exists('background')
          ? 'background'
          : '';
    if (bgKey) {
      const bg = this.add.image(width / 2, height / 2, bgKey);
      const tex = this.textures.get(bgKey).getSourceImage();
      const cover = fitCoverRect(tex.width || (isLandscape ? 480 : 240), tex.height || (isLandscape ? 270 : 400), width, height);
      bg.x = cover.x + cover.width / 2;
      bg.y = cover.y + cover.height / 2;
      bg.setDisplaySize(cover.width, cover.height);
      bg.setAlpha(0.4);
      root.add(bg);
    }

    const wash = this.add.rectangle(width / 2, height / 2, width, height, 0xf0fdf4, 0.62);
    root.add(wash);

    const levelConfig = curriculumService.getLevel(this.summaryData.topic, this.summaryData.levelNumber);
    const levelLabel = levelConfig?.name ?? `Level ${this.summaryData.levelNumber}`;
    const titleText = this.summaryData.isMastered ? 'LEVEL MASTERED!' : 'ROUND COMPLETE!';
    const accentColor = this.summaryData.isMastered ? THEME_COLORS.emeraldPrimary : THEME_COLORS.skyPrimary;

    let feedbackMsg = this.summaryData.isMastered
      ? 'Outstanding job! You met the 85% mastery goal!'
      : 'Good practice! Try again to reach >85% mastery and unlock the next level!';
    let feedbackColor = '#5c3a21';

    if (this.affordableItemName) {
      const prefix = this.summaryData.orchardGrew ? '🌳 Orchard Grew! ' : '';
      feedbackMsg = `${prefix}🛍️ You can afford "${this.affordableItemName}" in the Castle Shop!`;
      feedbackColor = '#6d28d9';
    } else if (this.summaryData.orchardGrew) {
      feedbackMsg = '🌳 Your Enchanted Orchard Tree Grew! ' + feedbackMsg;
      feedbackColor = '#047857';
    }

    const nextLevel = curriculumService.getLevel(this.summaryData.topic, this.summaryData.levelNumber + 1);
    const hasNext = Boolean(this.summaryData.isMastered && nextLevel);
    const coinsCount = this.summaryData.coinsEarned ?? 0;

    if (isLandscape) {
      // === 2-COLUMN LANDSCAPE CELEBRATION CARD ===
      const cardW = Math.min(width - 36, 740);
      const cardH = Math.min(height - 28, isCompactHeight ? 350 : 430);
      const cardX = Math.round((width - cardW) / 2);
      const cardY = Math.round((height - cardH) / 2);

      const cardGfx = this.add.graphics();
      drawStoryCard(cardGfx, cardX, cardY, cardW, cardH, {
        radius: 26,
        fillColor: THEME_COLORS.creamCard,
        borderColor: accentColor,
        borderWidth: 3
      });
      root.add(cardGfx);

      const leftW = Math.round(cardW * 0.48);
      const leftCX = cardX + Math.round(leftW / 2) + 8;
      const rightCX = cardX + leftW + Math.round((cardW - leftW) / 2) - 4;

      // Subtle vertical divider
      const div = this.add.graphics();
      div.lineStyle(1.5, 0xe2e8f0, 1);
      div.lineBetween(cardX + leftW, cardY + 28, cardX + leftW, cardY + cardH - 28);
      root.add(div);

      // Left column: Title, Stars, Penelope, Stats
      root.add(
        createCrispText(this, leftCX, cardY + 36, titleText, {
          fontSize: isCompactHeight ? '20px' : '24px',
          color: this.summaryData.isMastered ? '#059669' : '#0369a1',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      root.add(
        createCrispText(this, leftCX, cardY + 64, levelLabel, {
          fontSize: '14px',
          color: '#5c3a21',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      this.renderStarsAndPrincess(root, leftCX, cardY + (isCompactHeight ? 112 : 128), cardY + (isCompactHeight ? 186 : 212), animateEntrance, reducedMotion, isCompactHeight);

      // Stats Strip
      const statW = leftW - 32;
      const statY = cardY + cardH - (isCompactHeight ? 72 : 84);
      this.renderStatsBox(root, leftCX, statY, statW, 64, coinsCount);

      // Right column: Feedback message & Action Buttons
      const msgBoxW = cardW - leftW - 44;
      root.add(
        createCrispText(this, rightCX, cardY + (isCompactHeight ? 68 : 96), feedbackMsg, {
          fontSize: isCompactHeight ? '14px' : '15px',
          color: feedbackColor,
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: msgBoxW }
        }).setOrigin(0.5)
      );

      const primaryW = Math.min(msgBoxW, 286);
      const primaryY = cardY + (isCompactHeight ? 156 : 196);
      root.add(
        createPillButton(this, {
          x: rightCX,
          y: primaryY,
          width: primaryW,
          height: 52,
          label: hasNext ? 'NEXT LEVEL ▶' : 'PLAY AGAIN 🔄',
          fillColor: hasNext ? THEME_COLORS.emeraldPrimary : THEME_COLORS.skyPrimary,
          borderColor: hasNext ? THEME_COLORS.emeraldDark : THEME_COLORS.skyBorder,
          fontSize: '16px',
          reducedMotion,
          onClick: () => {
            if (hasNext) {
              this.scene.start('GameScene', {
                topic: this.summaryData.topic,
                levelNumber: this.summaryData.levelNumber + 1
              });
            } else {
              this.scene.start('GameScene', {
                topic: this.summaryData.topic,
                levelNumber: this.summaryData.levelNumber,
                skipIntro: true
              });
            }
          }
        })
      );

      const halfW = Math.floor((primaryW - 10) / 2);
      const secY = primaryY + 64;
      root.add(
        createPillButton(this, {
          x: rightCX - halfW / 2 - 5,
          y: secY,
          width: halfW,
          height: 48,
          label: '🏰 Castle',
          fillColor: THEME_COLORS.fuchsiaPrimary,
          borderColor: THEME_COLORS.fuchsiaDark,
          fontSize: '14px',
          reducedMotion,
          onClick: () => this.scene.start('CastleScene', { returnTo: 'MenuScene' })
        })
      );
      root.add(
        createPillButton(this, {
          x: rightCX + halfW / 2 + 5,
          y: secY,
          width: halfW,
          height: 48,
          label: '🌳 Orchard',
          fillColor: THEME_COLORS.violetPrimary,
          borderColor: THEME_COLORS.violetDark,
          fontSize: '14px',
          reducedMotion,
          onClick: () => this.scene.start('OrchardScene', { topic: this.summaryData.topic, returnTo: 'MenuScene' })
        })
      );

      const footerY = cardY + cardH - 34;
      const menuLink = createCrispText(this, rightCX, footerY, '◀ Back to Main Menu', {
        fontSize: '14px',
        color: '#1e293b',
        fontStyle: 'bold',
        padding: { top: 10, bottom: 10, left: 20, right: 20 }
      }).setOrigin(0.5);
      menuLink.setInteractive({ useHandCursor: true });
      menuLink.on('pointerdown', () => {
        audioService.playClick();
        this.scene.start('MenuScene', { topic: this.summaryData.topic });
      });
      root.add(menuLink);
    } else {
      // === PORTRAIT CELEBRATION CARD ===
      const cardW = Math.min(width - 32, 410);
      const cardH = Math.min(height - 76, 610);
      const cardX = Math.round((width - cardW) / 2);
      const cardY = Math.round((height - cardH) / 2 - 14);
      const cx = Math.round(width / 2);

      const cardGfx = this.add.graphics();
      drawStoryCard(cardGfx, cardX, cardY, cardW, cardH, {
        radius: 26,
        fillColor: THEME_COLORS.creamCard,
        borderColor: accentColor,
        borderWidth: 3
      });
      root.add(cardGfx);

      root.add(
        createCrispText(this, cx, cardY + 38, titleText, {
          fontSize: '23px',
          color: this.summaryData.isMastered ? '#059669' : '#0369a1',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      root.add(
        createCrispText(this, cx, cardY + 68, levelLabel, {
          fontSize: '14px',
          color: '#5c3a21',
          fontStyle: 'bold'
        }).setOrigin(0.5)
      );

      this.renderStarsAndPrincess(root, cx, cardY + 114, cardY + 178, animateEntrance, reducedMotion, false);
      this.renderStatsBox(root, cx, cardY + 266, cardW - 44, 70, coinsCount);

      root.add(
        createCrispText(this, cx, cardY + 344, feedbackMsg, {
          fontSize: '14px',
          color: feedbackColor,
          fontStyle: 'bold',
          align: 'center',
          wordWrap: { width: cardW - 48 }
        }).setOrigin(0.5)
      );

      const primaryW = Math.min(cardW - 56, 300);
      const primaryY = cardY + cardH - 166;
      root.add(
        createPillButton(this, {
          x: cx,
          y: primaryY,
          width: primaryW,
          height: 54,
          label: hasNext ? 'NEXT LEVEL ▶' : 'PLAY AGAIN 🔄',
          fillColor: hasNext ? THEME_COLORS.emeraldPrimary : THEME_COLORS.skyPrimary,
          borderColor: hasNext ? THEME_COLORS.emeraldDark : THEME_COLORS.skyBorder,
          fontSize: '17px',
          reducedMotion,
          onClick: () => {
            if (hasNext) {
              this.scene.start('GameScene', {
                topic: this.summaryData.topic,
                levelNumber: this.summaryData.levelNumber + 1
              });
            } else {
              this.scene.start('GameScene', {
                topic: this.summaryData.topic,
                levelNumber: this.summaryData.levelNumber,
                skipIntro: true
              });
            }
          }
        })
      );

      const halfW = Math.floor((primaryW - 12) / 2);
      const secY = primaryY + 66;
      root.add(
        createPillButton(this, {
          x: cx - halfW / 2 - 6,
          y: secY,
          width: halfW,
          height: 50,
          label: '🏰 Castle',
          fillColor: THEME_COLORS.fuchsiaPrimary,
          borderColor: THEME_COLORS.fuchsiaDark,
          fontSize: '15px',
          reducedMotion,
          onClick: () => this.scene.start('CastleScene', { returnTo: 'MenuScene' })
        })
      );
      root.add(
        createPillButton(this, {
          x: cx + halfW / 2 + 6,
          y: secY,
          width: halfW,
          height: 50,
          label: '🌳 Orchard',
          fillColor: THEME_COLORS.violetPrimary,
          borderColor: THEME_COLORS.violetDark,
          fontSize: '15px',
          reducedMotion,
          onClick: () => this.scene.start('OrchardScene', { topic: this.summaryData.topic, returnTo: 'MenuScene' })
        })
      );

      if (hasNext) {
        const replayLink = createCrispText(this, cx, cardY + cardH - 34, '🔄 Replay This Level', {
          fontSize: '14px',
          color: '#0369a1',
          fontStyle: 'bold',
          padding: { top: 10, bottom: 10, left: 20, right: 20 }
        }).setOrigin(0.5);
        replayLink.setInteractive({ useHandCursor: true });
        replayLink.on('pointerdown', () => {
          audioService.playClick();
          this.scene.start('GameScene', {
            topic: this.summaryData.topic,
            levelNumber: this.summaryData.levelNumber,
            skipIntro: true
          });
        });
        root.add(replayLink);
      }

      const menuBtn = createCrispText(this, cx, height - 32, '◀ Back to Main Menu', {
        fontSize: '15px',
        color: '#24140c',
        fontStyle: 'bold',
        padding: { top: 12, bottom: 12, left: 24, right: 24 }
      }).setOrigin(0.5);
      menuBtn.setInteractive({ useHandCursor: true });
      menuBtn.on('pointerdown', () => {
        audioService.playClick();
        this.scene.start('MenuScene', { topic: this.summaryData.topic });
      });
      root.add(menuBtn);
    }
  }

  private renderStarsAndPrincess(
    root: Phaser.GameObjects.Container,
    cx: number,
    starY: number,
    princessY: number,
    animate: boolean,
    reducedMotion: boolean,
    compact: boolean
  ): void {
    const starSize = compact ? 38 : 44;
    const starStep = compact ? 52 : 60;
    for (let s = 0; s < 3; s++) {
      const starFrame = s < this.summaryData.stars ? 'crown-star-full' : 'crown-star-empty';
      if (this.textures.exists('atlas')) {
        const star = this.add.image(cx + (s - 1) * starStep, starY, 'atlas', starFrame);
        star.setDisplaySize(starSize, starSize);
        root.add(star);
        if (animate && !reducedMotion) {
          star.setScale(0);
          this.tweens.add({
            targets: star,
            scale: 1,
            delay: 160 + s * 200,
            duration: 360,
            ease: 'Back.easeOut'
          });
        }
      }
    }

    if (this.textures.exists('atlas')) {
      const pose = this.summaryData.isMastered ? 'princess-catch' : 'princess-idle-1';
      const princess = this.add.image(cx, princessY, 'atlas', pose);
      princess.setDisplaySize(compact ? 48 : 58, compact ? 64 : 78);
      root.add(princess);

      if (animate && this.summaryData.isMastered && !reducedMotion) {
        this.tweens.add({
          targets: princess,
          y: princessY - 10,
          duration: 280,
          yoyo: true,
          repeat: 3,
          ease: 'Quad.easeOut'
        });

        for (let i = 0; i < 8; i++) {
          const sp = this.add.image(
            cx + Phaser.Math.Between(-90, 90),
            starY + Phaser.Math.Between(-24, 24),
            'atlas',
            'sparkle'
          ).setDisplaySize(22, 22).setDepth(20);
          this.tweens.add({
            targets: sp,
            y: sp.y - 40,
            alpha: 0,
            scale: 1.35,
            delay: i * 60,
            duration: 650,
            ease: 'Cubic.easeOut',
            onComplete: () => sp.destroy()
          });
        }
      }
    }
  }

  private renderStatsBox(
    root: Phaser.GameObjects.Container,
    cx: number,
    cy: number,
    w: number,
    h: number,
    coinsCount: number
  ): void {
    const statBg = this.add.graphics();
    statBg.fillStyle(0xf8fafc, 1);
    statBg.lineStyle(1.5, 0xe2e8f0, 1);
    statBg.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 14);
    statBg.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 14);
    root.add(statBg);

    const colOffset = Math.round(w * 0.32);

    root.add(
      createCrispText(this, cx - colOffset, cy, `Score\n${this.summaryData.score}`, {
        fontSize: '14px',
        color: '#24140c',
        fontStyle: 'bold',
        align: 'center'
      }).setOrigin(0.5)
    );

    root.add(
      createCrispText(this, cx, cy, `Accuracy\n${this.summaryData.accuracy}%`, {
        fontSize: '14px',
        color: this.summaryData.accuracy >= 85 ? '#059669' : '#b45309',
        fontStyle: 'bold',
        align: 'center'
      }).setOrigin(0.5)
    );

    root.add(
      createCrispText(this, cx + colOffset, cy, `Coins\n+${coinsCount} 🪙`, {
        fontSize: '14px',
        color: '#b45309',
        fontStyle: 'bold',
        align: 'center'
      }).setOrigin(0.5)
    );
  }
}
