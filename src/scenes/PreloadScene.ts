import Phaser from 'phaser';
import { audioService } from '../services/audio.service';
import { isReducedMotionActive } from '../services/storage.service';
import { fitCoverRect, getViewportMetrics } from '../ui/layout';
import {
  THEME_COLORS,
  applyCrispPixelFilter,
  createCrispText,
  createPillButton,
  drawStoryCard
} from '../ui/theme';

const BACKDROP_FRAMES = [
  'background',
  'castle-exterior',
  'castle-interior',
  'background-landscape',
  'castle-exterior-landscape',
  'castle-interior-landscape'
] as const;

export class PreloadScene extends Phaser.Scene {
  private preloadContainer?: Phaser.GameObjects.Container;
  private readyContainer?: Phaser.GameObjects.Container;
  private isReady: boolean = false;
  private hasStarted: boolean = false;

  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload(): void {
    this.isReady = false;
    this.hasStarted = false;
    this.cameras.main.setBackgroundColor('#e0f2fe');

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    this.preloadContainer = this.add.container(0, 0);

    const cardW = Math.min(width - 32, 380);
    const cardH = 210;
    const cardX = Math.round((width - cardW) / 2);
    const cardY = Math.round((height - cardH) / 2);

    const cardBg = this.add.graphics();
    drawStoryCard(cardBg, cardX, cardY, cardW, cardH, {
      radius: 24,
      fillColor: THEME_COLORS.creamCard,
      borderColor: THEME_COLORS.skyPrimary,
      borderWidth: 3
    });

    const title = createCrispText(this, width / 2, cardY + 52, 'Princess Penelope', {
      fontSize: '28px',
      color: '#0c4a6e',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const subtitle = createCrispText(this, width / 2, cardY + 86, 'Catch the Fruit • Royal Orchard', {
      fontSize: '15px',
      color: '#475569'
    }).setOrigin(0.5);

    const barW = Math.min(cardW - 56, 280);
    const barX = Math.round(width / 2 - barW / 2);
    const barY = cardY + 116;

    const progressBg = this.add.graphics();
    progressBg.fillStyle(0xe2e8f0, 1);
    progressBg.fillRoundedRect(barX, barY, barW, 22, 11);

    const progressBar = this.add.graphics();
    this.load.on('progress', (value: number) => {
      progressBar.clear();
      progressBar.fillStyle(THEME_COLORS.emeraldPrimary, 1);
      progressBar.fillRoundedRect(barX + 2, barY + 2, Math.max(12, (barW - 4) * value), 18, 9);
    });

    const loadingText = createCrispText(this, width / 2, barY + 46, 'Loading Royal Orchard...', {
      fontSize: '14px',
      color: '#64748b'
    }).setOrigin(0.5);

    this.preloadContainer.add([cardBg, title, subtitle, progressBg, progressBar, loadingText]);

    this.load.on('complete', () => {
      loadingText.setText('Welcome to the Kingdom!');
    });

    // Load single packed texture atlas (zero unbatched image requests)
    this.load.atlas('atlas', 'assets/atlas.png', 'assets/atlas.json');
  }

  create(): void {
    this.isReady = true;

    // Keep 16-bit pixel art sprites sharp with NEAREST filtering
    applyCrispPixelFilter(this, 'atlas');

    // Instantiate standalone textures for portrait & landscape backdrops from atlas frames (0 HTTP requests)
    if (this.textures.exists('atlas')) {
      const atlas = this.textures.get('atlas');
      BACKDROP_FRAMES.forEach((frameName) => {
        if (atlas.has(frameName) && !this.textures.exists(frameName)) {
          const frame = atlas.get(frameName);
          const canvasTex = this.textures.createCanvas(frameName, frame.width, frame.height);
          if (canvasTex) {
            canvasTex.drawFrame('atlas', frameName, 0, 0);
            canvasTex.refresh();
          }
        }
        if (this.textures.exists(frameName)) {
          applyCrispPixelFilter(this, frameName);
        }
      });
    }

    // Register Princess Penelope idle breathing animation
    if (this.textures.exists('atlas') && !this.anims.exists('princess-idle')) {
      this.anims.create({
        key: 'princess-idle',
        frames: [
          { key: 'atlas', frame: 'princess-idle-1' },
          { key: 'atlas', frame: 'princess-idle-2' }
        ],
        frameRate: 2,
        repeat: -1
      });
    }

    if (this.preloadContainer) {
      this.preloadContainer.destroy();
      this.preloadContainer = undefined;
    }

    this.renderReadyScreen();

    // Responsive resize reflow
    const onResize = () => {
      if (this.isReady && !this.hasStarted && this.scene.isActive('PreloadScene')) {
        this.renderReadyScreen();
      }
    };
    this.scale?.on?.('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale?.off?.('resize', onResize);
    });

    // Scene-level input + keyboard accessibility (Space / Enter)
    this.input.on('pointerdown', () => this.startGame());
    this.input.keyboard?.on('keydown-SPACE', () => this.startGame());
    this.input.keyboard?.on('keydown-ENTER', () => this.startGame());
  }

  private renderReadyScreen(): void {
    if (this.readyContainer) {
      this.readyContainer.destroy();
    }

    const metrics = getViewportMetrics(this.cameras.main.width, this.cameras.main.height);
    const { width, height, isLandscape, isCompactHeight } = metrics;
    const reduced = isReducedMotionActive(false);

    const root = this.add.container(0, 0);
    this.readyContainer = root;

    // Aspect-cover illustrated backdrop (dedicated landscape art when wide, portrait art when tall)
    const bgKey =
      isLandscape && this.textures.exists('background-landscape')
        ? 'background-landscape'
        : this.textures.exists('background')
          ? 'background'
          : '';

    if (bgKey) {
      const bgImg = this.add.image(width / 2, height / 2, bgKey);
      const tex = this.textures.get(bgKey).getSourceImage();
      const cover = fitCoverRect(tex.width || (isLandscape ? 480 : 240), tex.height || (isLandscape ? 270 : 400), width, height);
      bgImg.setPosition(cover.x + cover.width / 2, cover.y + cover.height / 2);
      bgImg.setDisplaySize(cover.width, cover.height);
      root.add(bgImg);

      // Gentle sunlit scrim so the storybook crest pops with WCAG AAA contrast
      const scrim = this.add.rectangle(width / 2, height / 2, width, height, 0x071b2e, 0.28);
      root.add(scrim);
    }

    // Storybook Welcome Crest
    const cardW = isLandscape ? Math.min(width - 48, 560) : Math.min(width - 32, 400);
    const cardH = isCompactHeight ? Math.min(height - 32, 290) : isLandscape ? 310 : 380;
    const cardX = Math.round((width - cardW) / 2);
    const cardY = Math.round((height - cardH) / 2);

    const cardGfx = this.add.graphics();
    drawStoryCard(cardGfx, cardX, cardY, cardW, cardH, {
      radius: 28,
      fillColor: THEME_COLORS.creamCard,
      borderColor: THEME_COLORS.skyPrimary,
      borderWidth: 3
    });
    root.add(cardGfx);

    if (isLandscape) {
      // 2-Column Landscape Title Crest: Penelope on left, Title + CTA on right
      const leftX = cardX + Math.round(cardW * 0.24);
      const rightX = cardX + Math.round(cardW * 0.64);
      const centerY = cardY + Math.round(cardH / 2);

      // Soft meadow medallion behind Penelope
      const halo = this.add.graphics();
      halo.fillStyle(THEME_COLORS.skySoft, 1);
      halo.lineStyle(3, THEME_COLORS.skyPrimary, 0.35);
      halo.fillCircle(leftX, centerY, 72);
      halo.strokeCircle(leftX, centerY, 72);
      root.add(halo);

      if (this.textures.exists('atlas')) {
        const princess = this.add.sprite(leftX, centerY - 2, 'atlas', 'princess-idle-1');
        princess.setDisplaySize(86, 114);
        if (!reduced && this.anims.exists('princess-idle')) {
          princess.play('princess-idle');
        }
        root.add(princess);
      }

      const eyebrow = createCrispText(this, rightX, cardY + 56, 'ROYAL ORCHARD ARCADE', {
        fontSize: '12px',
        color: '#0369a1',
        fontStyle: 'bold',
        letterSpacing: 1
      }).setOrigin(0.5);

      const title = createCrispText(this, rightX, cardY + 96, 'Princess Penelope', {
        fontSize: '30px',
        color: '#0f172a',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const sub = createCrispText(this, rightX, cardY + 132, 'Catch the Fruit • Reading & Math', {
        fontSize: '15px',
        color: '#475569'
      }).setOrigin(0.5);

      const enterBtn = createPillButton(this, {
        x: rightX,
        y: cardY + cardH - 76,
        width: 240,
        height: 54,
        label: 'Enter the Orchard ▶',
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '18px',
        reducedMotion: reduced,
        onClick: () => this.startGame()
      });

      const hint = createCrispText(this, rightX, cardY + cardH - 28, 'Tap anywhere or press Enter', {
        fontSize: '12px',
        color: '#64748b'
      }).setOrigin(0.5);

      root.add([eyebrow, title, sub, enterBtn, hint]);
    } else {
      // Portrait Title Crest
      const centerX = width / 2;

      const halo = this.add.graphics();
      halo.fillStyle(THEME_COLORS.skySoft, 1);
      halo.lineStyle(3, THEME_COLORS.skyPrimary, 0.35);
      halo.fillCircle(centerX, cardY + 86, 60);
      halo.strokeCircle(centerX, cardY + 86, 60);
      root.add(halo);

      if (this.textures.exists('atlas')) {
        const princess = this.add.sprite(centerX, cardY + 84, 'atlas', 'princess-idle-1');
        princess.setDisplaySize(78, 104);
        if (!reduced && this.anims.exists('princess-idle')) {
          princess.play('princess-idle');
        }
        root.add(princess);
      }

      const eyebrow = createCrispText(this, centerX, cardY + 164, 'ROYAL ORCHARD ARCADE', {
        fontSize: '12px',
        color: '#0369a1',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const title = createCrispText(this, centerX, cardY + 198, 'Princess Penelope', {
        fontSize: '28px',
        color: '#0f172a',
        fontStyle: 'bold'
      }).setOrigin(0.5);

      const sub = createCrispText(this, centerX, cardY + 232, 'Catch the Fruit • Reading & Math', {
        fontSize: '15px',
        color: '#475569'
      }).setOrigin(0.5);

      const enterBtn = createPillButton(this, {
        x: centerX,
        y: cardY + cardH - 76,
        width: Math.min(cardW - 48, 260),
        height: 54,
        label: 'Enter the Orchard ▶',
        fillColor: THEME_COLORS.emeraldPrimary,
        borderColor: THEME_COLORS.emeraldDark,
        fontSize: '18px',
        reducedMotion: reduced,
        onClick: () => this.startGame()
      });

      const hint = createCrispText(this, centerX, cardY + cardH - 26, 'Tap anywhere to play with sound', {
        fontSize: '12px',
        color: '#64748b'
      }).setOrigin(0.5);

      root.add([eyebrow, title, sub, enterBtn, hint]);
    }
  }

  private startGame(): void {
    if (this.hasStarted) return;
    this.hasStarted = true;

    audioService.unlock().catch(() => {});
    try {
      audioService.playClick();
    } catch {
      // Ignore audio errors during initial gesture
    }

    this.scene.start('MenuScene');
  }
}
