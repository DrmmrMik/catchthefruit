import Phaser from 'phaser';
import { GradeLevel, TopicType } from '../schema/curriculum.schema';
import { storageService, StorageService } from '../services/storage.service';
import { audioService } from '../services/audio.service';
import { curriculumService } from '../services/curriculum.service';
import { decorationService } from '../services/decoration.service';

interface TopicOption {
  key: TopicType;
  title: string;
  icon: string;
  accentColor: number;
}

function getTopicsForGrade(grade: GradeLevel): TopicOption[] {
  return [
    { key: 'phonics', title: 'Phonics', icon: 'apple', accentColor: 0x0369a1 },
    { key: 'morphology', title: grade === 'grade3' ? 'Roots & Affix' : 'Prefix & Suffix', icon: 'orange', accentColor: 0xb45309 },
    { key: 'vocabulary', title: 'Vocabulary', icon: 'grape', accentColor: 0x6d28d9 },
    { key: 'math', title: grade === 'grade3' ? 'Math × ÷' : 'Math 1-20', icon: 'strawberry', accentColor: 0x047857 }
  ];
}

export class MenuScene extends Phaser.Scene {
  private selectedTopic: TopicType = 'phonics';
  private selectedGrade: GradeLevel = curriculumService.getGrade();
  private levelButtonsContainer!: Phaser.GameObjects.Container;
  private soundButton!: Phaser.GameObjects.Image;
  private settingsModal?: Phaser.GameObjects.Container;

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
    this.cameras.main.setBackgroundColor('#f0f9ff');
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    // Sync persisted grade preference if not overridden
    const savedProgress = await storageService.getProgress();
    if (savedProgress.settings?.gradeLevel && savedProgress.settings.gradeLevel !== this.selectedGrade) {
      this.selectedGrade = savedProgress.settings.gradeLevel;
      curriculumService.setGrade(this.selectedGrade);
    }

    // Background Image with gentle wash
    if (this.textures.exists('background')) {
      const bg = this.add.image(width / 2, height / 2, 'background');
      bg.setDisplaySize(width, height);
      bg.setAlpha(0.28);
    }

    // Header Background (2-tier layout with high-contrast backdrop)
    const headerBg = this.add.graphics();
    headerBg.fillStyle(0x0c4a6e, 0.95); // Sky 900 for WCAG AAA contrast
    headerBg.fillRect(0, 0, width, 118);

    // Tier 1: Utility Controls (y=26)
    // Comfort & Accessibility Settings button (top left, x=36, y=26, hitbox >= 48px)
    const settingsBtn = this.add.container(36, 26);
    const settingsBg = this.add.graphics();
    settingsBg.fillStyle(0x075985, 1);
    settingsBg.lineStyle(1.5, 0x38bdf8, 0.9);
    settingsBg.fillCircle(0, 0, 20);
    settingsBg.strokeCircle(0, 0, 20);
    const settingsIcon = this.add.text(0, 0, '⚙️', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '18px',
      color: '#ffffff'
    }).setOrigin(0.5);
    settingsBtn.add([settingsBg, settingsIcon]);
    settingsBtn.setSize(48, 48);
    settingsBtn.setInteractive({ useHandCursor: true });
    settingsBtn.on('pointerdown', () => {
      audioService.playClick();
      this.openComfortSettingsModal();
    });

    // Castle & Marketplace button (top left, x=112, y=26, hitbox >= 48px)
    const castleBtn = this.add.container(112, 26);
    const castleBg = this.add.graphics();
    castleBg.fillStyle(0xa21caf, 1); // Fuchsia 700 for WCAG AAA contrast
    castleBg.fillRoundedRect(-40, -18, 80, 36, 16);
    const castleLabel = this.add.text(0, 0, '🏰 Shop', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '13px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    castleBtn.add([castleBg, castleLabel]);
    castleBtn.setSize(80, 48);
    castleBtn.setInteractive({ useHandCursor: true });
    castleBtn.on('pointerdown', () => {
      audioService.playClick();
      this.scene.start('CastleScene', { returnTo: 'MenuScene' });
    });

    // Coin Counter Badge (top right, x=356, y=26)
    const coinBadge = this.add.container(356, 26);
    const cbg = this.add.graphics();
    cbg.fillStyle(0x0f172a, 0.55);
    cbg.fillRoundedRect(-38, -16, 76, 32, 16);
    const cIcon = this.add.image(-18, 0, 'atlas', 'coin-gold').setDisplaySize(20, 20);
    const cTxt = this.add.text(-4, 0, `${savedProgress.coins ?? 0}`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#facc15',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5);
    coinBadge.add([cbg, cIcon, cTxt]);

    // Zeigarnik affordability cue on Shop button if player can buy a new item
    const coins = savedProgress.coins ?? 0;
    const canAffordNew = decorationService
      .getCatalog()
      .items.some((item) => !(savedProgress.inventory ?? []).includes(item.id) && coins >= item.price);
    if (canAffordNew && castleBtn && castleBtn.active) {
      const badge = this.add.text(36, -14, '✨', { fontSize: '14px' }).setOrigin(0.5);
      castleBtn.add(badge);
    }

    // Sound toggle button (top right, x=436, y=26, hitbox >= 48px)
    const isMuted = audioService.isMuted();
    this.soundButton = this.add.image(436, 26, 'atlas', isMuted ? 'btn-sound-off' : 'btn-sound');
    this.soundButton.setDisplaySize(48, 48);
    this.soundButton.setInteractive({ useHandCursor: true });
    this.soundButton.on('pointerdown', () => {
      const nowMuted = !audioService.isMuted();
      audioService.setMuted(nowMuted);
      this.soundButton.setFrame(nowMuted ? 'btn-sound-off' : 'btn-sound');
    });

    // Tier 2: Branding (y=72-100)
    // Centered Title text "👑 Princess Penelope 🍎" at x=240, y=74
    this.add.text(width / 2, 74, '👑 Princess Penelope 🍎', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '24px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // Centered Subtitle text covering active grade Reading and Math
    const gradeNum = this.selectedGrade === 'grade3' ? '3' : '2';
    this.add.text(width / 2, 100, `Catch the Fruit — Grade ${gradeNum} Reading & Math`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#e0f2fe'
    }).setOrigin(0.5);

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

    // Topic Selection Tabs (Horizontal row of 4 pills)
    this.createTopicTabs();

    // Level list container
    this.levelButtonsContainer = this.add.container(0, 185);
    await this.renderLevelButtons();
  }

  private async openComfortSettingsModal(): Promise<void> {
    if (this.settingsModal) {
      this.settingsModal.destroy();
      this.settingsModal = undefined;
    }

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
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

    const backdrop = this.add.rectangle(width / 2, height / 2, width, height, 0x071b2e, 0.8);
    backdrop.setInteractive();
    backdrop.on('pointerdown', closeSettings);
    modal.add(backdrop);

    const cardW = 360;
    const cardH = 368;
    const cardX = (width - cardW) / 2;
    const cardY = (height - cardH) / 2;

    const cardBg = this.add.graphics();
    cardBg.fillStyle(0xffffff, 1);
    cardBg.lineStyle(3, 0x0284c7, 1);
    cardBg.fillRoundedRect(cardX, cardY, cardW, cardH, 20);
    cardBg.strokeRoundedRect(cardX, cardY, cardW, cardH, 20);
    modal.add(cardBg);

    const title = this.add.text(width / 2, cardY + 34, '⚙️ Comfort & Grade Settings', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '18px',
      color: '#0f172a',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    modal.add(title);

    // Toggle 1: Grade Level (Grade 2 / Grade 3) — safely tucked in Settings so kids don't flip accidentally
    const gradeBtn = this.add.container(width / 2, cardY + 102);
    const gradeBg = this.add.graphics();
    const gradeLabel = this.add.text(0, 0, '', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawGrade = () => {
      gradeBg.clear();
      gradeBg.fillStyle(activeGrade === 'grade3' ? 0x047857 : 0x0369a1, 1);
      gradeBg.fillRoundedRect(-145, -24, 290, 48, 14);
      gradeLabel.setText(activeGrade === 'grade3' ? '🎓 Curriculum: Grade 3' : '🎓 Curriculum: Grade 2');
    };
    redrawGrade();
    gradeBtn.add([gradeBg, gradeLabel]);
    gradeBtn.setSize(290, 48);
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
    const ttsBtn = this.add.container(width / 2, cardY + 168);
    const ttsBg = this.add.graphics();
    const ttsLabel = this.add.text(0, 0, '', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawTts = () => {
      ttsBg.clear();
      ttsBg.fillStyle(ttsOn ? 0x047857 : 0x475569, 1);
      ttsBg.fillRoundedRect(-145, -24, 290, 48, 14);
      ttsLabel.setText(`🔊 Voice Prompts: ${ttsOn ? 'ON' : 'OFF'}`);
    };
    redrawTts();
    ttsBtn.add([ttsBg, ttsLabel]);
    ttsBtn.setSize(290, 48);
    ttsBtn.setInteractive({ useHandCursor: true });
    ttsBtn.on('pointerdown', () => {
      audioService.playClick();
      ttsOn = !ttsOn;
      audioService.setTtsEnabled(ttsOn);
      redrawTts();
    });
    modal.add(ttsBtn);

    // Toggle 3: Calm Motion (Reduced Motion)
    const motionBtn = this.add.container(width / 2, cardY + 234);
    const motionBg = this.add.graphics();
    const motionLabel = this.add.text(0, 0, '', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    const redrawMotion = () => {
      motionBg.clear();
      motionBg.fillStyle(reducedMotionOn ? 0x0369a1 : 0x475569, 1);
      motionBg.fillRoundedRect(-145, -24, 290, 48, 14);
      motionLabel.setText(`🌿 Calm Motion: ${reducedMotionOn ? 'ON' : 'OFF'}`);
    };
    redrawMotion();
    motionBtn.add([motionBg, motionLabel]);
    motionBtn.setSize(290, 48);
    motionBtn.setInteractive({ useHandCursor: true });
    motionBtn.on('pointerdown', async () => {
      audioService.playClick();
      reducedMotionOn = !reducedMotionOn;
      await storageService.updateSettings({ reducedMotion: reducedMotionOn });
      redrawMotion();
    });
    modal.add(motionBtn);

    // Done button
    const doneBtn = this.add.container(width / 2, cardY + 312);
    const doneBg = this.add.graphics();
    doneBg.fillStyle(0x0c4a6e, 1);
    doneBg.fillRoundedRect(-90, -24, 180, 48, 14);
    const doneTxt = this.add.text(0, 0, 'Done ✓', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '16px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    doneBtn.add([doneBg, doneTxt]);
    doneBtn.setSize(180, 48);
    doneBtn.setInteractive({ useHandCursor: true });
    doneBtn.on('pointerdown', closeSettings);
    modal.add(doneBtn);
  }

  private createTopicTabs(): void {
    const width = this.cameras.main.width;
    const topics = getTopicsForGrade(this.selectedGrade);
    const tabWidth = (width - 40) / 4;
    const startX = 20 + tabWidth / 2;
    const tabY = 145;

    topics.forEach((topic, idx) => {
      const tabX = startX + idx * tabWidth;
      const isSelected = this.selectedTopic === topic.key;

      const tabContainer = this.add.container(tabX, tabY);
      const bg = this.add.graphics();
      bg.fillStyle(isSelected ? topic.accentColor : 0xffffff, 1);
      bg.lineStyle(2, topic.accentColor, 1);
      bg.fillRoundedRect(-tabWidth / 2 + 4, -24, tabWidth - 8, 48, 12);
      bg.strokeRoundedRect(-tabWidth / 2 + 4, -24, tabWidth - 8, 48, 12);

      const label = this.add.text(0, 0, topic.title, {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '13px',
        color: isSelected ? '#ffffff' : '#1e293b',
        fontStyle: isSelected ? 'bold' : 'normal',
        align: 'center'
      }).setOrigin(0.5);

      tabContainer.add([bg, label]);
      tabContainer.setSize(tabWidth - 8, 48);
      tabContainer.setInteractive({ useHandCursor: true });

      tabContainer.on('pointerdown', async () => {
        if (this.selectedTopic !== topic.key) {
          audioService.playClick();
          this.selectedTopic = topic.key;
          this.scene.restart({ topic: this.selectedTopic, grade: this.selectedGrade });
        }
      });
    });
  }

  private async renderLevelButtons(): Promise<void> {
    this.levelButtonsContainer.removeAll(true);
    const width = this.cameras.main.width;
    const levels = curriculumService.getLevelsForTopic(this.selectedTopic, this.selectedGrade);

    const progress = await storageService.getProgress();

    // Determine recommended next level for <2s goal immediacy
    let recommendedLevelNumber = 1;
    for (const lvl of levels) {
      const key = StorageService.getLevelKey(this.selectedTopic, lvl.levelNumber, this.selectedGrade);
      if (progress.unlockedLevels[key]) {
        recommendedLevelNumber = lvl.levelNumber;
      }
    }

    for (let i = 0; i < levels.length; i++) {
      const level = levels[i]!;
      const y = i * 110 + 20;
      const isUnlocked = await storageService.isLevelUnlocked(this.selectedTopic, level.levelNumber, this.selectedGrade);
      const levelKey = StorageService.getLevelKey(this.selectedTopic, level.levelNumber, this.selectedGrade);
      const stars = progress.stars[levelKey] ?? 0;
      const isRecommended = isUnlocked && level.levelNumber === recommendedLevelNumber;

      const levelCard = this.add.container(width / 2, y);

      // Card Background (400x90px, touch area >= 48px)
      const bg = this.add.graphics();
      if (isUnlocked) {
        bg.fillStyle(isRecommended ? 0xf0fdf4 : 0xffffff, 1);
        bg.lineStyle(isRecommended ? 3 : 2, isRecommended ? 0x059669 : 0x0284c7, 1);
        bg.fillRoundedRect(-200, -45, 400, 90, 16);
        bg.strokeRoundedRect(-200, -45, 400, 90, 16);
      } else {
        bg.fillStyle(0xf1f5f9, 1);
        bg.lineStyle(1, 0xcbd5e1, 1);
        bg.fillRoundedRect(-200, -45, 400, 90, 16);
        bg.strokeRoundedRect(-200, -45, 400, 90, 16);
      }
      levelCard.add(bg);

      // Left Fruit / Lock Icon (48x48 lock frame from atlas for locked cards)
      const iconFrame = isUnlocked ? (level.levelNumber === 5 ? 'watermelon' : 'apple') : 'lock';
      const icon = this.add.image(-155, 0, 'atlas', iconFrame);
      icon.setDisplaySize(isUnlocked ? 52 : 48, isUnlocked ? 52 : 48);
      levelCard.add(icon);

      // Level Title & Description (WCAG AAA contrast >= 7:1, dyslexia-friendly scale)
      const titleColor = isUnlocked ? '#0f172a' : '#334155';
      const titleText = this.add.text(-110, -28, level.name, {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '15px',
        color: titleColor,
        fontStyle: 'bold'
      });

      const descText = this.add.text(-110, -4, level.description, {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '13px',
        color: '#334155',
        wordWrap: { width: 225 }
      });
      levelCard.add([titleText, descText]);

      // Star Badges or Locked Label
      if (isUnlocked) {
        for (let s = 0; s < 3; s++) {
          const starFrame = s < stars ? 'crown-star-full' : 'crown-star-empty';
          const star = this.add.image(130 + s * 22, -20, 'atlas', starFrame);
          star.setDisplaySize(22, 22);
          levelCard.add(star);
        }

        const playBtn = this.add.text(150, 18, isRecommended ? 'NEXT ▶' : 'PLAY ▶', {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '14px',
          color: isRecommended ? '#047857' : '#0369a1',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        levelCard.add(playBtn);
      } else {
        const lockText = this.add.text(145, 0, '🔒 Locked', {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '13px',
          color: '#334155'
        }).setOrigin(0.5);
        levelCard.add(lockText);
      }

      levelCard.setSize(400, 90);

      if (isUnlocked) {
        levelCard.setInteractive({ useHandCursor: true });
        levelCard.on('pointerdown', () => {
          audioService.playClick();
          this.scene.start('GameScene', {
            topic: this.selectedTopic,
            levelNumber: level.levelNumber,
            grade: this.selectedGrade
          });
        });
      }

      this.levelButtonsContainer.add(levelCard);
    }

    // Bottom "Visit My Tree Orchard" button (hitbox >= 48px, WCAG AAA contrast >= 7:1)
    const orchardBottomBtn = this.add.container(width / 2, 750);
    const bottomBg = this.add.graphics();
    bottomBg.fillStyle(0x065f46, 1); // Emerald 800 for WCAG AAA contrast (>= 7:1)
    bottomBg.lineStyle(2, 0x047857, 1);
    bottomBg.fillRoundedRect(-165, -24, 330, 48, 24);
    bottomBg.strokeRoundedRect(-165, -24, 330, 48, 24);
    const bottomText = this.add.text(0, 0, '👑 Penelope\'s Enchanted Orchard 🌳', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    orchardBottomBtn.add([bottomBg, bottomText]);
    orchardBottomBtn.setSize(330, 48);
    orchardBottomBtn.setInteractive({ useHandCursor: true });
    orchardBottomBtn.on('pointerdown', () => {
      audioService.playClick();
      this.scene.start('OrchardScene', { returnTo: 'MenuScene' });
    });
  }
}
