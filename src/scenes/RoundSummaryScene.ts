import Phaser from 'phaser';
import { TopicType } from '../schema/curriculum.schema';
import { curriculumService } from '../services/curriculum.service';
import { audioService } from '../services/audio.service';
import { storageService, isReducedMotionActive } from '../services/storage.service';
import { decorationService } from '../services/decoration.service';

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

  constructor() {
    super({ key: 'RoundSummaryScene' });
  }

  init(data: RoundSummaryData): void {
    this.summaryData = data;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#f0fdf4');
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    const reducedMotion = isReducedMotionActive(false);

    // Celebration Card Panel (380x610px)
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0xffffff, 1);
    cardBg.lineStyle(3, this.summaryData.isMastered ? 0x10b981 : 0x0284c7, 1);
    cardBg.fillRoundedRect(width / 2 - 190, 50, 380, 620, 24);
    cardBg.strokeRoundedRect(width / 2 - 190, 50, 380, 620, 24);

    // Title
    const titleText = this.summaryData.isMastered ? '🎉 LEVEL MASTERED! 🎉' : '🍎 ROUND COMPLETE! 🍎';
    this.add.text(width / 2, 90, titleText, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '22px',
      color: this.summaryData.isMastered ? '#059669' : '#0369a1',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // Level description
    const levelConfig = curriculumService.getLevel(this.summaryData.topic, this.summaryData.levelNumber);
    this.add.text(width / 2, 122, levelConfig?.name ?? `Level ${this.summaryData.levelNumber}`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#334155',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // 3 Crown Badges display with staggered zoom animation (instant if reducedMotion)
    for (let s = 0; s < 3; s++) {
      const starFrame = s < this.summaryData.stars ? 'crown-star-full' : 'crown-star-empty';
      const star = this.add.image(width / 2 - 60 + s * 60, 166, 'atlas', starFrame);
      star.setDisplaySize(44, 44);
      if (!reducedMotion) {
        star.setScale(0);
        this.tweens.add({
          targets: star,
          scale: 1,
          delay: 180 + s * 220,
          duration: 380,
          ease: 'Back.easeOut'
        });
      }
    }

    // Princess Penelope sprite celebrating on the card
    const princessPose = this.summaryData.isMastered ? 'princess-catch' : 'princess-idle-1';
    const princess = this.add.image(width / 2, 226, 'atlas', princessPose);
    princess.setDisplaySize(56, 76);
    if (this.summaryData.isMastered && !reducedMotion) {
      this.tweens.add({
        targets: princess,
        y: 216,
        duration: 300,
        yoyo: true,
        repeat: 3,
        ease: 'Quad.easeOut'
      });

      // Peak-End Sparkle Burst celebrating level mastery
      for (let i = 0; i < 10; i++) {
        const sp = this.add.image(
          width / 2 + Phaser.Math.Between(-120, 120),
          140 + Phaser.Math.Between(-40, 40),
          'atlas',
          'sparkle'
        ).setDisplaySize(22, 22).setDepth(20);
        this.tweens.add({
          targets: sp,
          y: sp.y - 45,
          alpha: 0,
          scale: 1.4,
          delay: i * 60,
          duration: 700,
          ease: 'Cubic.easeOut',
          onComplete: () => sp.destroy()
        });
      }
    }

    // Score, Accuracy & Coins Box (3-column layout)
    const statBg = this.add.graphics();
    statBg.fillStyle(0xf8fafc, 1);
    statBg.lineStyle(1, 0xe2e8f0, 1);
    statBg.fillRoundedRect(width / 2 - 165, 275, 330, 74, 14);
    statBg.strokeRoundedRect(width / 2 - 165, 275, 330, 74, 14);

    this.add.text(width / 2 - 110, 312, `Score\n${this.summaryData.score}`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#0f172a',
      fontStyle: 'bold',
      align: 'center'
    }).setOrigin(0.5);

    this.add.text(width / 2, 312, `Accuracy\n${this.summaryData.accuracy}%`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: this.summaryData.accuracy >= 85 ? '#059669' : '#b45309',
      fontStyle: 'bold',
      align: 'center'
    }).setOrigin(0.5);

    const coinsCount = this.summaryData.coinsEarned ?? 0;
    this.add.text(width / 2 + 105, 312, `Coins\n+${coinsCount} 🪙`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#b45309',
      fontStyle: 'bold',
      align: 'center'
    }).setOrigin(0.5);

    // Pedagogical + Orchard Growth Peak-End Message
    let feedbackMsg = this.summaryData.isMastered
      ? 'Outstanding job! You met the 85% mastery goal!'
      : 'Good practice! Try again to reach >85% mastery and unlock the next level!';

    if (this.summaryData.orchardGrew) {
      feedbackMsg = '🌳 Your Enchanted Orchard Tree Grew! ' + feedbackMsg;
    }

    const msgText = this.add.text(width / 2, 392, feedbackMsg, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#334155',
      align: 'center',
      wordWrap: { width: 330 }
    }).setOrigin(0.5);

    // Zeigarnik Marketplace Affordability Bridge
    storageService.getProgress().then((progress) => {
      const affordable = decorationService
        .getCatalog()
        .items.find(
          (item) => !(progress.inventory ?? []).includes(item.id) && (progress.coins ?? 0) >= item.price
        );
      if (affordable && msgText && msgText.active) {
        const prefix = this.summaryData.orchardGrew ? '🌳 Orchard Grew! ' : '';
        msgText.setText(`${prefix}🛍️ You can afford "${affordable.name}" in the Castle Shop!`);
        msgText.setColor('#6d28d9');
      }
    });

    // Distilled Action Hierarchy (1 Primary CTA + 2-column Secondary Row + Footer — <=4 decision groups)
    const nextLevel = curriculumService.getLevel(this.summaryData.topic, this.summaryData.levelNumber + 1);
    const hasNext = Boolean(this.summaryData.isMastered && nextLevel);

    // 1. Single Unmistakable Primary CTA (y=470)
    if (hasNext) {
      this.createButton(width / 2, 470, 'NEXT LEVEL ▶', 0x059669, 300, () => {
        this.scene.start('GameScene', {
          topic: this.summaryData.topic,
          levelNumber: this.summaryData.levelNumber + 1
        });
      });
    } else {
      this.createButton(width / 2, 470, 'PLAY AGAIN 🔄', 0x0369a1, 300, () => {
        this.scene.start('GameScene', {
          topic: this.summaryData.topic,
          levelNumber: this.summaryData.levelNumber,
          skipIntro: true
        });
      });
    }

    // 2. Side-by-side Secondary Destinations Row (y=544, each 144x52 >= 48px)
    this.createButton(width / 2 - 78, 544, '🏰 Castle', 0xa21caf, 144, () => {
      this.scene.start('CastleScene', { returnTo: 'MenuScene' });
    });

    this.createButton(width / 2 + 78, 544, '🌳 Orchard', 0x6d28d9, 144, () => {
      this.scene.start('OrchardScene', { returnTo: 'MenuScene' });
    });

    // 3. Optional Replay link when Next Level is primary (y=612)
    if (hasNext) {
      const replayLink = this.add.text(width / 2, 616, '🔄 Replay This Level', {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '14px',
        color: '#0369a1',
        fontStyle: 'bold',
        padding: { top: 14, bottom: 14, left: 20, right: 20 }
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
    }

    // 4. Main Menu Footer Button (bottom thumb zone)
    const menuBtn = this.add.text(width / 2, height - 42, '◀ Back to Main Menu', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#1e293b',
      fontStyle: 'bold',
      padding: { top: 15, bottom: 15, left: 24, right: 24 }
    }).setOrigin(0.5);
    menuBtn.setInteractive({ useHandCursor: true });
    menuBtn.on('pointerdown', () => {
      audioService.playClick();
      this.scene.start('MenuScene', { topic: this.summaryData.topic });
    });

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
  }

  private createButton(x: number, y: number, label: string, color: number, btnWidth: number, onClick: () => void): void {
    const btn = this.add.container(x, y);

    const bg = this.add.graphics();
    bg.fillStyle(color, 1);
    bg.fillRoundedRect(-btnWidth / 2, -26, btnWidth, 52, 14);

    const text = this.add.text(0, 0, label, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    btn.add([bg, text]);
    btn.setSize(btnWidth, 52);
    btn.setInteractive(
      new Phaser.Geom.Rectangle(-btnWidth / 2, -26, btnWidth, 52),
      Phaser.Geom.Rectangle.Contains
    );
    btn.on('pointerdown', () => {
      audioService.playClick();
      onClick();
    });
  }
}
