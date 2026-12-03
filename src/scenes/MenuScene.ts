import Phaser from 'phaser';
import { GradeLevel, TopicType } from '../schema/curriculum.schema';
import { storageService, StorageService, isReducedMotionActive } from '../services/storage.service';
import { audioService } from '../services/audio.service';
import { curriculumService } from '../services/curriculum.service';
import { decorationService } from '../services/decoration.service';
import { UserProgress } from '../schema/progress.schema';
import { applyHiDpiCamera, fitCoverRect, getLogicalViewport, getViewportMetrics } from '../ui/layout';
import {
  THEME_COLORS,
  TOPIC_THEMES,
  createCrispIconButton,
  createCrispText,
  createPillButton,
  drawOrchardTag,
  drawStoryCard
} from '../ui/theme';

interface TopicOption {
  key: TopicType;
  title: string;
  shortTitle: string;
  icon: string;
  accentColor: number;
  borderColor: number;
}

function getTopicsForGrade(grade: GradeLevel): TopicOption[] {
  return [
    { key: 'phonics', title: 'Phonics', shortTitle: 'Phonics', icon: 'apple', accentColor: 0x1d6fa5, borderColor: 0x12486b },
    {
      key: 'morphology',
      title: grade === 'grade3' ? 'Roots & Affix' : 'Prefix & Suffix',
      shortTitle: grade === 'grade3' ? 'Roots' : 'Prefixes',
      icon: 'orange',
      accentColor: 0xc26a12,
      borderColor: 0x7c3f06
    },
    { key: 'vocabulary', title: 'Vocabulary', shortTitle: 'Vocab', icon: 'grape', accentColor: 0x6d3bb5, borderColor: 0x45217a },
    {
      key: 'math',
      title: grade === 'grade3' ? 'Math × ÷' : 'Math 1-20',
      shortTitle: grade === 'grade3' ? 'Math ×÷' : 'Math',
      icon: 'strawberry',
      accentColor: 0x1e7f4e,
      borderColor: 0x104f2f
    }
  ];
}

export class MenuScene extends Phaser.Scene {
  private selectedTopic: TopicType = 'phonics';
  private selectedGrade: GradeLevel = curriculumService.getGrade();
  private cachedProgress?: UserProgress;
  private rootContainer?: Phaser.GameObjects.Container;
  private settingsModal?: Phaser.GameObjects.Container;
  private resizeHandler?: () => void;

  constructor() {
    super({ key: 'MenuScene' });
  }

  init(data?: { topic?: TopicType; grade?: GradeLevel }): void {
    if (data?.topic) {
      this.selectedTopic = data.topic;
    }
    if (data?.grade) {
      this.selectedGrade = data.grade;
      curriculumService.setGrade(data.grade);
    } else {
      this.selectedGrade = curriculumService.getGrade();
    }
    if (this.settingsModal) {
      this.settingsModal.destroy();
      this.settingsModal = undefined;
    }
  }

  async create(): Promise<void> {
    applyHiDpiCamera(this);
    this.cameras.main.setBackgroundColor('#2c1810');

    // Sync persisted progress & grade preference
    const savedProgress = await storageService.getProgress();
    this.cachedProgress = savedProgress;
    if (savedProgress.settings?.gradeLevel && savedProgress.settings.gradeLevel !== this.selectedGrade) {
      this.selectedGrade = savedProgress.settings.gradeLevel;
      curriculumService.setGrade(this.selectedGrade);
    }

    this.renderMenu(savedProgress);

    // Keyboard ESC closes Comfort Settings modal if open
    if (typeof this.input?.keyboard?.on === 'function') {
      this.input.keyboard.on('keydown-ESC', () => {
        if (this.settingsModal) {
          audioService.playClick();
          this.settingsModal.destroy();
          this.settingsModal = undefined;
        }
      });
    }

    // Live resize reflow for seamless portrait <-> landscape transitions
    this.resizeHandler = () => {
      if (this.scene.isActive('MenuScene') && this.cachedProgress) {
        applyHiDpiCamera(this);
        this.renderMenu(this.cachedProgress);
        if (this.settingsModal) {
          this.openComfortSettingsModal();
        }
      }
    };
    this.scale?.on?.('resize', this.resizeHandler);
    this.events?.once?.('shutdown', () => {
      if (this.resizeHandler) {
        this.scale?.off?.('resize', this.resizeHandler);
      }
    });
  }

  private renderMenu(progress: UserProgress): void {
    if (this.rootContainer) {
      this.rootContainer.destroy();
    }

    const vp = getLogicalViewport(this);
    const metrics = getViewportMetrics(vp.width, vp.height);
    const { width, height, isLandscape, isCompactHeight, safePadding } = metrics;
    const reduced = isReducedMotionActive(progress.settings?.reducedMotion);

    const root = this.add.container(0, 0);
    this.rootContainer = root;

    // 1. Aspect-Cover Royal Orchard Backdrop with soft daylight wash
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
      bg.setPosition(cover.x + cover.width / 2, cover.y + cover.height / 2);
      bg.setDisplaySize(cover.width, cover.height);
      bg.setAlpha(0.95);
      root.add(bg);
    }

    const wash = this.add.rectangle(width / 2, height / 2, width, height, THEME_COLORS.walnutInk, 0.22);
    root.add(wash);

    // Compute progress & recommended next level
    const levels = curriculumService.getLevelsForTopic(this.selectedTopic, this.selectedGrade);
    let recommendedLevel = levels[0]!;
    for (const lvl of levels) {
      const key = StorageService.getLevelKey(this.selectedTopic, lvl.levelNumber, this.selectedGrade);
      if (progress.unlockedLevels[key] || lvl.levelNumber === 1) {
        recommendedLevel = lvl;
      }
    }

    const coins = progress.coins ?? 0;
    const canAffordNew = decorationService
      .getCatalog()
      .items.some((item) => !(progress.inventory ?? []).includes(item.id) && coins >= item.price);

    // 2. Floating Top Utility Bar
    const topBarY = isCompactHeight ? 30 : 36;
    this.buildTopBar(root, width, topBarY, safePadding, coins, reduced);

    const contentTop = isCompactHeight ? 62 : 76;
    const contentW = metrics.contentMaxWidth;
    const contentLeft = Math.round((width - contentW) / 2);

    if (isLandscape) {
      // === LANDSCAPE 2-COLUMN STORYBOOK HUB ===
      const colGap = 18;
      const leftW = Math.round(Math.min(340, contentW * 0.36));
      const rightW = contentW - leftW - colGap;
      const leftX = contentLeft;
      const rightX = leftX + leftW + colGap;
      const availH = height - contentTop - safePadding;

      // Left Column: Princess Penelope Hero Card + Destination Cards
      const destRowH = isCompactHeight ? 54 : 62;
      const heroH = Math.max(180, availH - destRowH - 12);

      this.buildLandscapeHeroCard(root, leftX, contentTop, leftW, heroH, recommendedLevel, isCompactHeight, reduced);

      // Destination Dock (Castle Shop + Enchanted Orchard side-by-side)
      const destY = contentTop + heroH + 12 + Math.round(destRowH / 2);
      const halfBtnW = Math.floor((leftW - 10) / 2);

      const shopBtn = createPillButton(this, {
        x: leftX + halfBtnW / 2,
        y: destY,
        width: halfBtnW,
        height: destRowH,
        label: canAffordNew ? 'Castle Shop *' : 'Royal Castle',
        fillColor: THEME_COLORS.fuchsiaPrimary,
        borderColor: THEME_COLORS.fuchsiaDark,
        fontSize: isCompactHeight ? '13px' : '15px',
        reducedMotion: reduced,
        onClick: () => this.scene.start('CastleScene', { returnTo: 'MenuScene' })
      });

      const orchardBtn = createPillButton(this, {
        x: leftX + leftW - halfBtnW / 2,
        y: destY,
        width: halfBtnW,
        height: destRowH,
        label: 'My Orchard',
        fillColor: THEME_COLORS.emeraldDeep,
        borderColor: 0x064e3b,
        fontSize: isCompactHeight ? '13px' : '15px',
        reducedMotion: reduced,
        onClick: () => this.scene.start('OrchardScene', { topic: this.selectedTopic, returnTo: 'MenuScene' })
      });
      root.add([shopBtn, orchardBtn]);

      // Right Column: Icon-backed Topic Tabs + 2-Column Level Grid
      const tabH = isCompactHeight ? 48 : 54;
      this.buildTopicTabs(root, rightX, contentTop + tabH / 2, rightW, tabH, isCompactHeight);

      const gridTop = contentTop + tabH + 12;
      const gridAvailH = height - gridTop - safePadding;
      this.buildLandscapeLevelGrid(root, rightX, gridTop, rightW, gridAvailH, levels, progress, recommendedLevel.levelNumber, isCompactHeight);
    } else {
      // === PORTRAIT STORYBOOK HUB ===
      const heroH = height < 700 ? 96 : 114;
      this.buildPortraitHeroCard(root, contentLeft, contentTop, contentW, heroH, recommendedLevel, reduced);

      const tabY = contentTop + heroH + 36;
      const tabH = 52;
      this.buildTopicTabs(root, contentLeft, tabY, contentW, tabH, false);

      const dockH = 56;
      const dockY = height - safePadding - dockH / 2;
      const listTop = tabY + tabH / 2 + 12;
      const listBottom = dockY - dockH / 2 - 12;
      this.buildPortraitLevelList(root, contentLeft, listTop, contentW, listBottom - listTop, levels, progress, recommendedLevel.levelNumber);

      // Unified Bottom Destination Dock
      const dockGap = 12;
      const dockBtnW = Math.floor((contentW - dockGap) / 2);

      const shopBtn = createPillButton(this, {
        x: contentLeft + dockBtnW / 2,
        y: dockY,
        width: dockBtnW,
        height: dockH,
        label: canAffordNew ? 'Castle Shop *' : 'Castle Shop',
        fillColor: THEME_COLORS.fuchsiaPrimary,
        borderColor: THEME_COLORS.fuchsiaDark,
        fontSize: '14px',
        reducedMotion: reduced,
        onClick: () => this.scene.start('CastleScene', { returnTo: 'MenuScene' })
      });

      const orchardBtn = createPillButton(this, {
        x: contentLeft + contentW - dockBtnW / 2,
        y: dockY,
        width: dockBtnW,
        height: dockH,
        label: 'My Orchard',
        fillColor: THEME_COLORS.emeraldDeep,
        borderColor: 0x064e3b,
        fontSize: '14px',
        reducedMotion: reduced,
        onClick: () => this.scene.start('OrchardScene', { topic: this.selectedTopic, returnTo: 'MenuScene' })
      });

      root.add([shopBtn, orchardBtn]);
    }
  }

  private buildTopBar(
    root: Phaser.GameObjects.Container,
    width: number,
    y: number,
    pad: number,
    coins: number,
    reduced: boolean
  ): void {
    // Carved dark-oak top ribbon bar with gilded brass trim
    const barH = y * 2 - 4;
    const barBg = this.add.graphics();
    barBg.fillStyle(THEME_COLORS.walnutInk, 0.88);
    barBg.fillRect(0, 0, width, barH);
    barBg.fillStyle(THEME_COLORS.oakMid, 0.95);
    barBg.fillRect(0, 0, width, barH - 4);
    barBg.fillStyle(THEME_COLORS.brassGold, 0.85);
    barBg.fillRect(0, barH - 4, width, 2);
    barBg.fillStyle(THEME_COLORS.walnutInk, 1);
    barBg.fillRect(0, barH - 2, width, 2);
    root.add(barBg);

    // Brass-Rimmed Settings Medallion (top-left)
    const settingsCtrl = createCrispIconButton(this, {
      x: pad + 26,
      y,
      size: 48,
      icon: 'settings',
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid,
      iconColor: THEME_COLORS.inkDark,
      reducedMotion: reduced,
      onClick: () => {
        audioService.playClick();
        this.openComfortSettingsModal();
      }
    });
    root.add(settingsCtrl.container);

    // Parchment Grade Indicator Plaque (clickable to open Settings)
    const gradeNum = this.selectedGrade === 'grade3' ? '3' : '2';
    const gradePill = this.add.container(pad + 108, y);
    const gpBg = this.add.graphics();
    drawOrchardTag(gpBg, -48, -18, 96, 36, {
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakWarm,
      radius: 9
    });
    const gpTxt = createCrispText(this, 0, 0, `Grade ${gradeNum}`, {
      fontSize: '13px',
      color: '#24140c',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    gradePill.add([gpBg, gpTxt]);
    gradePill.setSize(96, 48);
    gradePill.setInteractive({ useHandCursor: true });
    gradePill.on('pointerdown', () => {
      audioService.playClick();
      this.openComfortSettingsModal();
    });
    root.add(gradePill);

    // Centered Brand Wordmark in warm sunlit parchment ink
    if (width >= 600) {
      const brand = createCrispText(this, width / 2, y, 'Princess Penelope • Catch the Fruit', {
        fontSize: '19px',
        color: '#fbf1d6',
        fontStyle: 'bold'
      }).setOrigin(0.5);
      root.add(brand);
    }

    // Brass-Rimmed Sound Toggle (top-right)
    const soundCtrl = createCrispIconButton(this, {
      x: width - pad - 26,
      y,
      size: 48,
      icon: audioService.isMuted() ? 'sound-off' : 'sound-on',
      fillColor: THEME_COLORS.parchment,
      borderColor: THEME_COLORS.oakMid,
      iconColor: THEME_COLORS.inkDark,
      reducedMotion: reduced,
      onClick: () => {
        const nowMuted = !audioService.isMuted();
        audioService.setMuted(nowMuted);
        soundCtrl.setIcon(nowMuted ? 'sound-off' : 'sound-on');
      }
    });
    root.add(soundCtrl.container);

    // Gilded Coin Purse Plaque (left of sound toggle)
    const coinPill = this.add.container(width - pad - 108, y);
    const cbg = this.add.graphics();
    drawOrchardTag(cbg, -50, -18, 100, 36, {
      fillColor: THEME_COLORS.oakDark,
      borderColor: THEME_COLORS.brassGold,
      radius: 9
    });
    const cIcon = this.add.image(-28, 0, 'atlas', 'coin-gold').setDisplaySize(22, 22);
    const cTxt = createCrispText(this, -10, 0, `${coins}`, {
      fontSize: '15px',
      color: '#f4c430',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5);
    coinPill.add([cbg, cIcon, cTxt]);
    root.add(coinPill);
  }

  private buildPortraitHeroCard(
    root: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    recommendedLevel: { levelNumber: number; name: string },
    reduced: boolean
  ): void {
    const card = this.add.graphics();
    drawStoryCard(card, x, y, w, h, {
      radius: 22,
      fillColor: THEME_COLORS.creamCard,
      borderColor: THEME_COLORS.emeraldPrimary,
      borderWidth: 2.5
    });
    root.add(card);

    if (this.textures.exists('atlas')) {
      const princess = this.add.sprite(x + 48, y + h / 2, 'atlas', 'princess-idle-1');
      princess.setDisplaySize(60, 80);
      if (!reduced && this.anims.exists('princess-idle')) {
        princess.play('princess-idle');
      }
      root.add(princess);
    }

    const textX = x + 90;
    const title = createCrispText(this, textX, y + h / 2 - 12, recommendedLevel.name, {
      fontSize: '16px',
      color: '#24140c',
      fontStyle: 'bold',
      wordWrap: { width: w - 216 }
    }).setOrigin(0, 0.5);

    const sub = createCrispText(this, textX, y + h - 24, `Level ${recommendedLevel.levelNumber} • ${this.selectedTopic.toUpperCase()}`, {
      fontSize: '12px',
      color: '#5c3a21',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5);

    const playBtn = createPillButton(this, {
      x: x + w - 66,
      y: y + h / 2,
      width: 108,
      height: 50,
      label: 'PLAY ▶',
      fillColor: THEME_COLORS.emeraldPrimary,
      borderColor: THEME_COLORS.emeraldDark,
      fontSize: '15px',
      reducedMotion: reduced,
      onClick: () => this.launchLevel(recommendedLevel.levelNumber)
    });

    root.add([title, sub, playBtn]);
  }

  private buildLandscapeHeroCard(
    root: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    h: number,
    recommendedLevel: { levelNumber: number; name: string; description?: string },
    isCompactHeight: boolean,
    reduced: boolean
  ): void {
    const card = this.add.graphics();
    drawStoryCard(card, x, y, w, h, {
      radius: 24,
      fillColor: THEME_COLORS.creamCard,
      borderColor: THEME_COLORS.skyPrimary,
      borderWidth: 3
    });
    root.add(card);

    const cx = x + Math.round(w / 2);

    // Vertically balanced hero layout
    const spriteSizeH = isCompactHeight ? 74 : Math.min(126, Math.round(h * 0.28));
    const spriteSizeW = Math.round(spriteSizeH * 0.75);
    const spriteY = y + Math.round(h * (isCompactHeight ? 0.25 : 0.28));

    const haloR = Math.round(spriteSizeH * 0.54);
    const halo = this.add.graphics();
    halo.fillStyle(THEME_COLORS.parchmentDeep, 1);
    halo.lineStyle(2, THEME_COLORS.parchmentEdge, 1);
    halo.fillRoundedRect(cx - haloR, spriteY - haloR, haloR * 2, haloR * 2, 16);
    halo.strokeRoundedRect(cx - haloR, spriteY - haloR, haloR * 2, haloR * 2, 16);
    root.add(halo);

    if (this.textures.exists('atlas')) {
      const princess = this.add.sprite(cx, spriteY, 'atlas', 'princess-idle-1');
      princess.setDisplaySize(spriteSizeW, spriteSizeH);
      if (!reduced && this.anims.exists('princess-idle')) {
        princess.play('princess-idle');
      }
      root.add(princess);
    }

    const textBaseY = spriteY + haloR + (isCompactHeight ? 14 : 22);
    const lvlTitle = createCrispText(this, cx, textBaseY, recommendedLevel.name, {
      fontSize: isCompactHeight ? '16px' : '19px',
      color: '#24140c',
      fontStyle: 'bold',
      align: 'center',
      wordWrap: { width: w - 36 }
    }).setOrigin(0.5, 0);

    root.add(lvlTitle);

    if (!isCompactHeight && recommendedLevel.description && h >= 340) {
      const descY = lvlTitle.y + (lvlTitle.height || 26) + 10;
      const lvlDesc = createCrispText(this, cx, descY, recommendedLevel.description, {
        fontSize: '13px',
        color: '#5c3a21',
        align: 'center',
        wordWrap: { width: w - 42 }
      }).setOrigin(0.5, 0);
      root.add(lvlDesc);
    }

    const playBtn = createPillButton(this, {
      x: cx,
      y: y + h - (isCompactHeight ? 34 : 46),
      width: Math.min(w - 32, 240),
      height: isCompactHeight ? 48 : 54,
      label: `PLAY LEVEL ${recommendedLevel.levelNumber} ▶`,
      fillColor: THEME_COLORS.emeraldPrimary,
      borderColor: THEME_COLORS.emeraldDark,
      fontSize: isCompactHeight ? '14px' : '16px',
      reducedMotion: reduced,
      onClick: () => this.launchLevel(recommendedLevel.levelNumber)
    });

    root.add(playBtn);
  }

  private buildTopicTabs(
    root: Phaser.GameObjects.Container,
    leftX: number,
    centerY: number,
    totalW: number,
    tabH: number,
    compact: boolean
  ): void {
    const topics = getTopicsForGrade(this.selectedGrade);
    const gap = 8;
    const tabW = Math.floor((totalW - gap * 3) / 4);

    topics.forEach((topic, idx) => {
      const tx = leftX + idx * (tabW + gap) + Math.round(tabW / 2);
      const isSelected = this.selectedTopic === topic.key;

      const tab = this.add.container(tx, centerY);
      const bg = this.add.graphics();
      drawOrchardTag(bg, -tabW / 2, -tabH / 2, tabW, tabH, {
        fillColor: isSelected ? topic.accentColor : THEME_COLORS.parchment,
        borderColor: isSelected ? THEME_COLORS.brassGold : topic.borderColor,
        radius: 10
      });
      tab.add(bg);

      const showInlineIcon = tabW >= 112 && this.textures.exists('atlas');
      if (showInlineIcon) {
        const icon = this.add.image(-tabW / 2 + 22, 0, 'atlas', topic.icon).setDisplaySize(26, 26);
        const label = createCrispText(this, 10, 0, compact ? topic.shortTitle : topic.title, {
          fontSize: tabW >= 135 ? '13px' : '12px',
          color: isSelected ? '#fff8e6' : '#24140c',
          fontStyle: 'bold',
          align: 'center'
        }).setOrigin(0.5);
        tab.add([icon, label]);
      } else {
        const label = createCrispText(this, 0, 0, topic.shortTitle, {
          fontSize: '13px',
          color: isSelected ? '#fff8e6' : '#24140c',
          fontStyle: 'bold',
          align: 'center'
        }).setOrigin(0.5);
        tab.add(label);
      }

      tab.setSize(tabW, Math.max(48, tabH));
      tab.setInteractive({ useHandCursor: true });
      tab.on('pointerdown', () => {
        if (this.selectedTopic !== topic.key) {
          audioService.playClick();
          this.selectedTopic = topic.key;
          if (this.cachedProgress) {
            this.renderMenu(this.cachedProgress);
          }
        }
      });

      root.add(tab);
    });
  }

  private buildPortraitLevelList(
    root: Phaser.GameObjects.Container,
    leftX: number,
    topY: number,
    totalW: number,
    availH: number,
    levels: ReturnType<typeof curriculumService.getLevelsForTopic>,
    progress: UserProgress,
    recommendedLevelNumber: number
  ): void {
    const count = levels.length;
    const gap = 8;
    const cardH = Math.max(66, Math.min(88, Math.floor((availH - gap * (count - 1)) / count)));

    levels.forEach((level, i) => {
      const cy = topY + i * (cardH + gap) + Math.round(cardH / 2);
      const card = this.createLevelCard(
        leftX + Math.round(totalW / 2),
        cy,
        totalW,
        cardH,
        level,
        progress,
        recommendedLevelNumber,
        cardH < 74
      );
      root.add(card);
    });
  }

  private buildLandscapeLevelGrid(
    root: Phaser.GameObjects.Container,
    leftX: number,
    topY: number,
    totalW: number,
    availH: number,
    levels: ReturnType<typeof curriculumService.getLevelsForTopic>,
    progress: UserProgress,
    recommendedLevelNumber: number,
    compact: boolean
  ): void {
    // 3 rows: Row 0 (Lvl 1, 2), Row 1 (Lvl 3, 4), Row 2 (Boss Level 5 full width)
    const rowGap = compact ? 8 : 12;
    const colGap = 12;
    const rows = 3;
    const cardH = Math.max(68, Math.min(118, Math.floor((availH - rowGap * (rows - 1)) / rows)));
    const halfW = Math.floor((totalW - colGap) / 2);

    levels.forEach((level, idx) => {
      const isBoss = idx === 4;
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const w = isBoss ? totalW : halfW;
      const cx = isBoss ? leftX + Math.round(totalW / 2) : leftX + col * (halfW + colGap) + Math.round(halfW / 2);
      const cy = topY + row * (cardH + rowGap) + Math.round(cardH / 2);

      const card = this.createLevelCard(
        cx,
        cy,
        w,
        cardH,
        level,
        progress,
        recommendedLevelNumber,
        compact || cardH < 82
      );
      root.add(card);
    });
  }

  private createLevelCard(
    cx: number,
    cy: number,
    w: number,
    h: number,
    level: { levelNumber: number; name: string; description: string },
    progress: UserProgress,
    recommendedLevelNumber: number,
    compact: boolean
  ): Phaser.GameObjects.Container {
    const levelKey = StorageService.getLevelKey(this.selectedTopic, level.levelNumber, this.selectedGrade);
    const isUnlocked = level.levelNumber === 1 || Boolean(progress.unlockedLevels[levelKey]);
    const stars = progress.stars[levelKey] ?? 0;
    const isRecommended = isUnlocked && level.levelNumber === recommendedLevelNumber;
    const topicTheme = TOPIC_THEMES[this.selectedTopic] ?? TOPIC_THEMES.phonics!;

    const card = this.add.container(cx, cy);
    const bg = this.add.graphics();

    if (isUnlocked) {
      drawStoryCard(bg, -w / 2, -h / 2, w, h, {
        radius: 12,
        fillColor: isRecommended ? THEME_COLORS.emeraldSoft : THEME_COLORS.parchment,
        borderColor: isRecommended ? THEME_COLORS.emeraldPrimary : topicTheme.border,
        frameStyle: 'parchment'
      });
    } else {
      drawStoryCard(bg, -w / 2, -h / 2, w, h, {
        radius: 12,
        fillColor: THEME_COLORS.parchmentDeep,
        borderColor: THEME_COLORS.oakMid,
        frameStyle: 'parchment'
      });
    }
    card.add(bg);

    const iconSize = compact ? 38 : 44;
    const iconFrame = isUnlocked ? (level.levelNumber === 5 ? 'watermelon' : 'apple') : 'lock';
    if (this.textures.exists('atlas')) {
      const icon = this.add.image(-w / 2 + 30, 0, 'atlas', iconFrame).setDisplaySize(iconSize, iconSize);
      card.add(icon);
    }

    const textLeft = -w / 2 + 58;
    const rightMetaW = 86;
    const wrapW = Math.max(96, w - 66 - rightMetaW);

    // Top-aligned title + dynamic description Y so wrapped titles NEVER overlap descriptions
    const titleFont = compact || w < 320 ? '13px' : '14px';
    const titleText = createCrispText(this, textLeft, -h / 2 + 12, level.name, {
      fontSize: titleFont,
      color: isUnlocked ? '#24140c' : '#5c3a21',
      fontStyle: 'bold',
      wordWrap: { width: wrapW }
    }).setOrigin(0, 0);
    card.add(titleText);

    const titleH = titleText.height || 18;
    const descY = titleText.y + titleH + 4;
    const remainingH = h / 2 - 10 - descY;

    if (remainingH >= 16) {
      // Trim description smoothly if tight vertical space
      const maxChars = remainingH < 30 ? 44 : 78;
      const trimmedDesc =
        level.description.length > maxChars
          ? level.description.slice(0, maxChars - 1).trimEnd() + '…'
          : level.description;

      const descText = createCrispText(this, textLeft, descY, trimmedDesc, {
        fontSize: '11px',
        color: '#5c3a21',
        wordWrap: { width: wrapW }
      }).setOrigin(0, 0);
      card.add(descText);
    } else {
      // Vertically center title if no description fits
      titleText.setOrigin(0, 0.5);
      titleText.y = 0;
    }

    const rightX = w / 2 - 44;
    if (isUnlocked) {
      for (let s = 0; s < 3; s++) {
        const starFrame = s < stars ? 'crown-star-full' : 'crown-star-empty';
        if (this.textures.exists('atlas')) {
          const star = this.add.image(rightX - 20 + s * 20, -14, 'atlas', starFrame).setDisplaySize(19, 19);
          card.add(star);
        }
      }

      const cta = createCrispText(this, rightX, 14, isRecommended ? 'NEXT ▶' : 'PLAY ▶', {
        fontSize: '13px',
        color: isRecommended ? '#104f2f' : '#12486b',
        fontStyle: 'bold'
      }).setOrigin(0.5);
      card.add(cta);
    } else {
      const lockTxt = createCrispText(this, rightX, 0, 'Locked', {
        fontSize: '12px',
        color: '#5c3a21',
        fontStyle: 'bold'
      }).setOrigin(0.5);
      card.add(lockTxt);
    }

    card.setSize(w, Math.max(48, h));
    if (isUnlocked) {
      card.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      if (card.input) card.input.cursor = 'pointer';
      card.on('pointerdown', () => {
        audioService.playClick();
        this.launchLevel(level.levelNumber);
      });
    }

    return card;
  }

  private launchLevel(levelNumber: number): void {
    this.scene.start('GameScene', {
      topic: this.selectedTopic,
      levelNumber,
      grade: this.selectedGrade
    });
  }

  private async openComfortSettingsModal(): Promise<void> {
    if (this.settingsModal) {
      this.settingsModal.destroy();
      this.settingsModal = undefined;
    }

    const { width, height } = getLogicalViewport(this);
    const isCompact = height < 440;
    const progress = await storageService.getProgress();
    let ttsOn = progress.settings?.ttsEnabled ?? audioService.isTtsEnabled();
    let reducedMotionOn = progress.settings?.reducedMotion ?? false;
    let activeGrade: GradeLevel = this.selectedGrade;
    let gradeChanged = false;

    const modal = this.add.container(0, 0).setDepth(900);
    this.settingsModal = modal;

    const closeSettings = () => {
      audioService.playClick();
      modal.destroy();
      this.settingsModal = undefined;
      if (gradeChanged) {
        this.scene.restart({ topic: this.selectedTopic, grade: activeGrade });
      }
    };

    const backdrop = this.add.rectangle(width / 2, height / 2, width, height, THEME_COLORS.nightBackdrop, 0.8);
    backdrop.setInteractive();
    backdrop.on('pointerdown', closeSettings);
    modal.add(backdrop);

    const cardW = Math.min(width - 32, 380);
    const cardH = isCompact ? Math.min(height - 24, 336) : 368;
    const cardX = Math.round((width - cardW) / 2);
    const cardY = Math.round((height - cardH) / 2);

    const cardBg = this.add.graphics();
    drawStoryCard(cardBg, cardX, cardY, cardW, cardH, {
      radius: 22,
      fillColor: THEME_COLORS.creamCard,
      borderColor: THEME_COLORS.skyPrimary,
      borderWidth: 3
    });
    modal.add(cardBg);

    const title = createCrispText(this, width / 2, cardY + 32, 'Comfort & Grade Settings', {
      fontSize: '19px',
      color: '#0f172a',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    modal.add(title);

    const btnW = Math.min(cardW - 44, 300);
    const stepY = isCompact ? 56 : 64;
    const startY = cardY + (isCompact ? 86 : 98);

    // Toggle 1: Grade Level
    const gradeBtn = this.add.container(width / 2, startY);
    const gradeBg = this.add.graphics();
    const gradeLabel = createCrispText(this, 0, 0, '', {
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawGrade = () => {
      gradeBg.clear();
      gradeBg.fillStyle(activeGrade === 'grade3' ? THEME_COLORS.emeraldDark : THEME_COLORS.skyBorder, 1);
      gradeBg.fillRoundedRect(-btnW / 2, -24, btnW, 48, 14);
      gradeLabel.setText(activeGrade === 'grade3' ? '🎓 Curriculum: Grade 3' : '🎓 Curriculum: Grade 2');
    };
    redrawGrade();
    gradeBtn.add([gradeBg, gradeLabel]);
    gradeBtn.setSize(btnW, 48);
    gradeBtn.setInteractive({ useHandCursor: true });
    gradeBtn.on('pointerdown', async () => {
      audioService.playClick();
      activeGrade = activeGrade === 'grade2' ? 'grade3' : 'grade2';
      this.selectedGrade = activeGrade;
      gradeChanged = true;
      curriculumService.setGrade(activeGrade);
      await storageService.updateSettings({ gradeLevel: activeGrade });
      redrawGrade();
    });
    modal.add(gradeBtn);

    // Toggle 2: Spoken Prompts (TTS)
    const ttsBtn = this.add.container(width / 2, startY + stepY);
    const ttsBg = this.add.graphics();
    const ttsLabel = createCrispText(this, 0, 0, '', {
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawTts = () => {
      ttsBg.clear();
      ttsBg.fillStyle(ttsOn ? THEME_COLORS.emeraldDark : 0x475569, 1);
      ttsBg.fillRoundedRect(-btnW / 2, -24, btnW, 48, 14);
      ttsLabel.setText(`🔊 Voice Prompts: ${ttsOn ? 'ON' : 'OFF'}`);
    };
    redrawTts();
    ttsBtn.add([ttsBg, ttsLabel]);
    ttsBtn.setSize(btnW, 48);
    ttsBtn.setInteractive({ useHandCursor: true });
    ttsBtn.on('pointerdown', () => {
      audioService.playClick();
      ttsOn = !ttsOn;
      audioService.setTtsEnabled(ttsOn);
      redrawTts();
    });
    modal.add(ttsBtn);

    // Toggle 3: Calm Motion (Reduced Motion)
    const motionBtn = this.add.container(width / 2, startY + stepY * 2);
    const motionBg = this.add.graphics();
    const motionLabel = createCrispText(this, 0, 0, '', {
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawMotion = () => {
      motionBg.clear();
      motionBg.fillStyle(reducedMotionOn ? THEME_COLORS.skyBorder : 0x475569, 1);
      motionBg.fillRoundedRect(-btnW / 2, -24, btnW, 48, 14);
      motionLabel.setText(`🌿 Calm Motion: ${reducedMotionOn ? 'ON' : 'OFF'}`);
    };
    redrawMotion();
    motionBtn.add([motionBg, motionLabel]);
    motionBtn.setSize(btnW, 48);
    motionBtn.setInteractive({ useHandCursor: true });
    motionBtn.on('pointerdown', async () => {
      audioService.playClick();
      reducedMotionOn = !reducedMotionOn;
      await storageService.updateSettings({ reducedMotion: reducedMotionOn });
      redrawMotion();
    });
    modal.add(motionBtn);

    // Done button
    const doneBtn = createPillButton(this, {
      x: width / 2,
      y: cardY + cardH - 42,
      width: 190,
      height: 48,
      label: 'Done ✓',
      fillColor: THEME_COLORS.skyDeep,
      borderColor: 0x082f49,
      fontSize: '16px',
      onClick: closeSettings
    });
    modal.add(doneBtn);
  }
}
