import Phaser from 'phaser';
import { audioService } from '../services/audio.service';
import { isReducedMotionActive } from '../services/storage.service';
import {
  applyHiDpiCamera,
  fitCoverRect,
  getLogicalViewport,
  getViewportMetrics
} from '../ui/layout';
import {
  THEME_COLORS,
  applyCrispPixelFilter,
  createCrispText,
  createPillButton,
  drawOrchardTag,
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
    applyHiDpiCamera(this);
    this.cameras.main.setBackgroundColor('#2c1810');

    const { width, height } = getLogicalViewport(this);

    this.preloadContainer = this.add.container(0, 0);

    const cardW = Math.min(width - 32, 380);
    const cardH = 196;
    const cardX = Math.round((width - cardW) / 2);
    const cardY = Math.round((height - cardH) / 2);

    const cardBg = this.add.graphics();
    drawStoryCard(cardBg, cardX, cardY, cardW, cardH, {
      radius: 14,
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid
    });

    const title = createCrispText(this, width / 2, cardY + 50, 'Princess Penelope', {
      fontSize: '28px',
      color: '#24140c',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const subtitle = createCrispText(this, width / 2, cardY + 84, 'Catch the Fruit', {
      fontSize: '16px',
      color: '#5c3a21',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const barW = Math.min(cardW - 64, 276);
    const barX = Math.round(width / 2 - barW / 2);
    const barY = cardY + 114;

    const progressBg = this.add.graphics();
    progressBg.fillStyle(THEME_COLORS.walnutInk, 1);
    progressBg.fillRoundedRect(barX - 2, barY - 2, barW + 4, 24, 10);
    progressBg.fillStyle(THEME_COLORS.parchmentDeep, 1);
    progressBg.fillRoundedRect(barX, barY, barW, 20, 8);

    const progressBar = this.add.graphics();
    this.load.on('progress', (value: number) => {
      progressBar.clear();
      progressBar.fillStyle(THEME_COLORS.emeraldPrimary, 1);
      progressBar.fillRoundedRect(barX + 2, barY + 2, Math.max(12, (barW - 4) * value), 16, 6);
    });

    const loadingText = createCrispText(this, width / 2, barY + 42, 'Opening the Royal Orchard…', {
      fontSize: '14px',
      color: '#5c3a21'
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
    applyHiDpiCamera(this);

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
        applyHiDpiCamera(this);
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

    const { width: viewW, height: viewH } = getLogicalViewport(this);
    const metrics = getViewportMetrics(viewW, viewH);
    const { width, height, isLandscape, isCompactHeight } = metrics;
    const reduced = isReducedMotionActive(false);

    const root = this.add.container(0, 0);
    this.readyContainer = root;

    // 1. Full-Bleed Un-Dimmed 16-Bit Orchard & Castle Backdrop (fills 100% of screen)
    const bgKey =
      isLandscape && this.textures.exists('background-landscape')
        ? 'background-landscape'
        : this.textures.exists('background')
          ? 'background'
          : '';

    if (bgKey) {
      const bgImg = this.add.image(width / 2, height / 2, bgKey);
      const tex = this.textures.get(bgKey).getSourceImage();
      const cover = fitCoverRect(
        tex.width || (isLandscape ? 480 : 240),
        tex.height || (isLandscape ? 270 : 400),
        width,
        height
      );
      bgImg.setPosition(cover.x + cover.width / 2, cover.y + cover.height / 2);
      bgImg.setDisplaySize(cover.width, cover.height);
      root.add(bgImg);
    }

    // Subtle warm sunlit bottom ground vignette so the lower CTA pops while the castle & orchard shine
    const bottomGrad = this.add.graphics();
    bottomGrad.fillStyle(THEME_COLORS.walnutInk, 0.22);
    bottomGrad.fillRect(0, Math.round(height * 0.72), width, Math.round(height * 0.28));
    root.add(bottomGrad);

    // Gentle floating blossom petals in the open sky
    if (!reduced && this.textures.exists('atlas') && typeof this.tweens?.add === 'function') {
      const petalCount = isLandscape ? 5 : 3;
      for (let i = 0; i < petalCount; i++) {
        const px = Math.round(width * (0.12 + i * (0.76 / Math.max(1, petalCount - 1))));
        const py = Math.round(height * (0.14 + (i % 2) * 0.14));
        const petal = this.add.image(px, py, 'atlas', 'petal');
        petal.setDisplaySize(18, 18);
        petal.setAlpha(0.85);
        root.add(petal);
        this.tweens.add({
          targets: petal,
          y: py + 18,
          x: px + (i % 2 === 0 ? 14 : -14),
          angle: i % 2 === 0 ? 18 : -18,
          duration: 2400 + i * 350,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        });
      }
    }

    // 2. Carved Oak & Gilded Brass Title Plaque floating cleanly in the upper sky
    const crestW = isLandscape
      ? Math.min(width - 64, 520)
      : Math.min(width - 36, 380);
    const crestH = isCompactHeight ? 94 : isLandscape ? 114 : 118;
    const crestX = Math.round((width - crestW) / 2);
    const crestY = isCompactHeight ? 16 : isLandscape ? Math.round(height * 0.07) : Math.round(height * 0.09);

    const crestGfx = this.add.graphics();
    drawStoryCard(crestGfx, crestX, crestY, crestW, crestH, {
      radius: 14,
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid
    });
    root.add(crestGfx);

    const titleSize = isCompactHeight ? '26px' : isLandscape ? '34px' : '30px';
    const title = createCrispText(this, width / 2, crestY + Math.round(crestH * 0.4), 'Princess Penelope', {
      fontSize: titleSize,
      color: '#24140c',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const sub = createCrispText(
      this,
      width / 2,
      crestY + Math.round(crestH * 0.74),
      'Catch the Fruit • Reading & Math',
      {
        fontSize: isCompactHeight ? '14px' : '16px',
        color: '#5c3a21',
        fontStyle: 'bold'
      }
    ).setOrigin(0.5);

    root.add([title, sub]);

    // 3. Princess Penelope standing directly on the sunlit orchard cobblestone path
    const ctaH = isCompactHeight ? 50 : 58;
    const ctaY = Math.round(height - (isCompactHeight ? 54 : isLandscape ? 72 : 96));
    const princessH = isCompactHeight ? 104 : isLandscape ? Math.min(156, Math.round(height * 0.28)) : 148;
    const princessW = Math.round(princessH * (80 / 108));
    const princessY = Math.round(ctaY - ctaH / 2 - princessH * 0.56 - (isCompactHeight ? 4 : 14));

    // Soft oval ground shadow anchoring Penelope's boots onto the stone path
    const shadowGfx = this.add.graphics();
    shadowGfx.fillStyle(THEME_COLORS.walnutInk, 0.32);
    shadowGfx.fillRoundedRect(
      Math.round(width / 2 - princessW * 0.44),
      Math.round(princessY + princessH * 0.42),
      Math.round(princessW * 0.88),
      14,
      7
    );
    root.add(shadowGfx);

    if (this.textures.exists('atlas')) {
      const princess = this.add.sprite(width / 2, princessY, 'atlas', 'princess-idle-1');
      princess.setDisplaySize(princessW, princessH);
      if (!reduced && this.anims.exists('princess-idle')) {
        princess.play('princess-idle');
      }
      root.add(princess);

      // Flanking 16-bit orchard fruits beside Penelope on the grass
      const fruitSize = isCompactHeight ? 36 : 44;
      const fruitOffset = Math.round(princessW * 0.9 + 24);
      const leftFruit = this.add.image(width / 2 - fruitOffset, princessY + Math.round(princessH * 0.24), 'atlas', 'apple');
      leftFruit.setDisplaySize(fruitSize, fruitSize);
      const rightFruit = this.add.image(width / 2 + fruitOffset, princessY + Math.round(princessH * 0.24), 'atlas', 'peach');
      rightFruit.setDisplaySize(fruitSize, fruitSize);
      root.add([leftFruit, rightFruit]);
    }

    // 4. Tactile 16-Bit Harvest-Emerald Carved Wood CTA Button anchored cleanly in lower foreground
    const btnW = isLandscape ? 280 : Math.min(width - 48, 280);
    const enterBtn = createPillButton(this, {
      x: width / 2,
      y: ctaY,
      width: btnW,
      height: ctaH,
      label: 'Enter the Orchard ▶',
      fillColor: THEME_COLORS.emeraldPrimary,
      borderColor: THEME_COLORS.emeraldDark,
      textColor: '#fff8e6',
      fontSize: isCompactHeight ? '17px' : '19px',
      radius: 12,
      reducedMotion: reduced,
      onClick: () => this.startGame()
    });
    root.add(enterBtn);

    // Compact parchment hint ribbon below the CTA
    const hintStr = isLandscape ? 'Tap anywhere or press Enter' : 'Tap anywhere to play with sound';
    const hintW = isLandscape ? 236 : 254;
    const hintY = Math.round(ctaY + ctaH / 2 + 22);
    if (hintY + 14 < height) {
      const hintBg = this.add.graphics();
      drawOrchardTag(hintBg, Math.round(width / 2 - hintW / 2), hintY - 13, hintW, 26, {
        fillColor: THEME_COLORS.parchment,
        borderColor: THEME_COLORS.oakMid,
        radius: 8
      });
      const hint = createCrispText(this, width / 2, hintY, hintStr, {
        fontSize: '12px',
        color: '#24140c',
        fontStyle: 'bold'
      }).setOrigin(0.5);
      root.add([hintBg, hint]);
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
