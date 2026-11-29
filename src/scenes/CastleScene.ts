import Phaser from 'phaser';
import { storageService, isReducedMotionActive } from '../services/storage.service';
import { audioService } from '../services/audio.service';
import { decorationService } from '../services/decoration.service';
import { DecorationCategory, DecorationItem, DecorationSlotType } from '../schema/decorations.schema';
import { fitCoverRect, getViewportMetrics, projectNormalizedSlot } from '../ui/layout';
import { THEME_COLORS, createCrispIconButton, createCrispText, createPillButton, drawStoryCard } from '../ui/theme';

export interface SlotDefinition {
  id: string;
  name: string;
  category: DecorationCategory;
  slotType: DecorationSlotType;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

// Calibrated for both 480x800 portrait (x, y) and responsive portrait/landscape via normalized (nx, ny)
export const CASTLE_OUTSIDE_SLOTS: SlotDefinition[] = [
  { id: 'banners', name: 'Tower Banners', category: 'outside', slotType: 'banners', x: 240, y: 175, nx: 0.5, ny: 0.12 },
  { id: 'gate', name: 'Path Lamppost', category: 'outside', slotType: 'gate', x: 390, y: 450, nx: 0.82, ny: 0.58 },
  { id: 'centerpiece', name: 'Courtyard Patio', category: 'outside', slotType: 'centerpiece', x: 240, y: 515, nx: 0.5, ny: 0.72 },
  { id: 'garden_left', name: 'Rose Garden Left', category: 'outside', slotType: 'garden', x: 90, y: 575, nx: 0.16, ny: 0.84 },
  { id: 'garden_right', name: 'Rose Garden Right', category: 'outside', slotType: 'garden', x: 390, y: 575, nx: 0.84, ny: 0.84 }
];

export const CASTLE_INSIDE_SLOTS: SlotDefinition[] = [
  { id: 'chandelier', name: 'Crystal Chandelier', category: 'inside', slotType: 'wall', x: 240, y: 145, nx: 0.5, ny: 0.08 },
  { id: 'wall', name: 'Gallery Mirror', category: 'inside', slotType: 'wall', x: 90, y: 310, nx: 0.16, ny: 0.4 },
  { id: 'throne', name: 'Royal Throne', category: 'inside', slotType: 'throne', x: 240, y: 495, nx: 0.5, ny: 0.68 },
  { id: 'table', name: 'Tea & Books Table', category: 'inside', slotType: 'table', x: 90, y: 575, nx: 0.18, ny: 0.82 },
  { id: 'seating', name: 'Cozy Parlor Seating', category: 'inside', slotType: 'seating', x: 390, y: 575, nx: 0.82, ny: 0.82 }
];

export function getSlotScreenPosition(slot: SlotDefinition, viewW: number, viewH: number): { x: number; y: number } {
  const isCompact = viewH < 520;
  const topBound = isCompact ? 104 : 132;
  const bottomBound = Math.max(topBound + 110, viewH - (isCompact ? 116 : 168));
  return projectNormalizedSlot(slot.nx, slot.ny, viewW, viewH, {
    marginX: viewW > viewH ? 96 : 64,
    topBound,
    bottomBound
  });
}

export class CastleScene extends Phaser.Scene {
  private currentView: DecorationCategory = 'outside';
  private background?: Phaser.GameObjects.Image;
  private coinText!: Phaser.GameObjects.Text;
  private coins: number = 0;
  private inventory: string[] = [];
  private placedDecorations: { outside: Record<string, string>; inside: Record<string, string> } = {
    outside: {},
    inside: {}
  };
  private slotContainers: Phaser.GameObjects.Container[] = [];
  private chromeContainer?: Phaser.GameObjects.Container;
  private viewToggleContainer?: Phaser.GameObjects.Container;
  private princess?: Phaser.GameObjects.Sprite;
  private princessShadow?: Phaser.GameObjects.Ellipse;
  private returnTo: string = 'MenuScene';
  private modalContainer?: Phaser.GameObjects.Container;
  private isActionInProgress: boolean = false;
  private reducedMotion: boolean = false;
  private resizeHandler?: () => void;

  private outsideSlots: SlotDefinition[] = CASTLE_OUTSIDE_SLOTS;
  private insideSlots: SlotDefinition[] = CASTLE_INSIDE_SLOTS;

  constructor() {
    super({ key: 'CastleScene' });
  }

  init(data?: { returnTo?: string; initialView?: DecorationCategory }): void {
    if (data?.returnTo) this.returnTo = data.returnTo;
    if (data?.initialView) this.currentView = data.initialView;
    this.reducedMotion = isReducedMotionActive(false);
    this.background = undefined;
    this.chromeContainer = undefined;
    if (this.viewToggleContainer) {
      this.viewToggleContainer.destroy();
      this.viewToggleContainer = undefined;
    }
  }

  private getBackdropKey(width: number, height: number): string {
    const isLandscape = width > height;
    if (this.currentView === 'outside') {
      return isLandscape && this.textures.exists('castle-exterior-landscape')
        ? 'castle-exterior-landscape'
        : 'castle-exterior';
    }
    return isLandscape && this.textures.exists('castle-interior-landscape')
      ? 'castle-interior-landscape'
      : 'castle-interior';
  }

  private updateCastleBackdrop(width: number, height: number): void {
    const key = this.getBackdropKey(width, height);
    if (!this.background) {
      this.background = this.add.image(width / 2, height / 2, key).setDepth(0);
    } else if (this.background.texture.key !== key) {
      this.background.setTexture(key);
    }
    const isLandscape = width > height;
    const tex = this.textures.exists(key) ? this.textures.get(key).getSourceImage() : null;
    const cover = fitCoverRect(
      tex?.width || (isLandscape ? 480 : 240),
      tex?.height || (isLandscape ? 270 : 400),
      width,
      height
    );
    this.background.x = cover.x + cover.width / 2;
    this.background.y = cover.y + cover.height / 2;
    this.background.setDisplaySize(cover.width, cover.height);
  }

  async create(): Promise<void> {
    await this.refreshStorageData();
    this.renderCastleChromeAndWorld();

    // Keyboard accessibility: ESC closes open modal or returns to previous scene
    if (typeof this.input?.keyboard?.on === 'function') {
      this.input.keyboard.on('keydown-ESC', () => {
        audioService.playClick();
        if (this.modalContainer) {
          this.closeModal();
        } else {
          this.scene.start(this.returnTo);
        }
      });
    }

    this.resizeHandler = () => {
      if (this.scene.isActive('CastleScene')) {
        this.closeModal();
        this.renderCastleChromeAndWorld();
      }
    };
    this.scale?.on?.('resize', this.resizeHandler);
    this.events?.once?.('shutdown', () => {
      if (this.resizeHandler) {
        this.scale?.off?.('resize', this.resizeHandler);
      }
    });
  }

  private renderCastleChromeAndWorld(): void {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    if (this.chromeContainer) {
      this.chromeContainer.destroy();
    }
    if (this.princess) {
      this.princess.destroy();
      this.princess = undefined;
    }
    if (this.princessShadow) {
      this.princessShadow.destroy();
      this.princessShadow = undefined;
    }

    this.chromeContainer = this.add.container(0, 0).setDepth(10);

    // 1. Aspect-Cover Castle Backdrop (landscape or portrait)
    this.updateCastleBackdrop(width, height);

    // 2. Top Navigation Bar & Grounds/Parlor Toggle
    this.createHeader(width, height);

    // 3. Placement Slots projected cleanly into viewport
    this.renderSlots();

    // 4. Princess Penelope in Scene
    this.createPrincess(width, height);

    // 5. Bottom Action Bar: "Open Marketplace" Button
    this.createBottomBar(width, height);
  }

  private async refreshStorageData(): Promise<void> {
    const progress = await storageService.getProgress();
    this.coins = progress.coins ?? 0;
    this.inventory = progress.inventory ?? [];
    this.placedDecorations = progress.placedDecorations ?? { outside: {}, inside: {} };
    this.reducedMotion = isReducedMotionActive(progress.settings?.reducedMotion);
  }

  private createHeader(width: number, height: number): void {
    const metrics = getViewportMetrics(width, height);
    const { isCompactHeight, safePadding } = metrics;
    const topY = isCompactHeight ? 28 : 34;

    const headerBg = this.add.graphics();
    headerBg.fillStyle(THEME_COLORS.slateDark, 0.42);
    headerBg.fillRect(0, 0, width, isCompactHeight ? 54 : 62);
    this.chromeContainer?.add(headerBg);

    // Crisp Vector Back Button (>= 48px)
    const backCtrl = createCrispIconButton(this, {
      x: safePadding + 26,
      y: topY,
      size: 48,
      icon: 'back',
      fillColor: THEME_COLORS.white,
      borderColor: THEME_COLORS.skyPrimary,
      iconColor: THEME_COLORS.skyDeep,
      onClick: () => {
        audioService.playClick();
        this.scene.start(this.returnTo);
      }
    });
    this.chromeContainer?.add(backCtrl.container);

    // Coin Display Pill (Top Right)
    const coinPill = this.add.container(width - safePadding - 58, topY);
    const pillBg = this.add.graphics();
    pillBg.fillStyle(THEME_COLORS.skyDeep, 0.9);
    pillBg.lineStyle(2, THEME_COLORS.gold, 1);
    pillBg.fillRoundedRect(-58, -18, 116, 36, 18);
    pillBg.strokeRoundedRect(-58, -18, 116, 36, 18);

    const coinIcon = this.add.image(-36, 0, 'atlas', 'coin-gold').setDisplaySize(22, 22);
    this.coinText = createCrispText(this, -16, 0, `${this.coins}`, {
      fontSize: '15px',
      color: '#facc15',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5);

    coinPill.add([pillBg, coinIcon, this.coinText]);
    this.chromeContainer?.add(coinPill);

    // View Toggle Tabs (centered inside header in landscape, or just below in portrait)
    this.createViewToggle(width, height);
  }

  private createViewToggle(width: number, height: number = 800): void {
    if (this.viewToggleContainer) {
      this.viewToggleContainer.destroy();
      this.viewToggleContainer = undefined;
    }

    const isLandscape = width > height;
    const toggleY = isLandscape ? (height < 520 ? 28 : 34) : 88;
    const tabW = isLandscape ? 148 : 184;
    const tabH = isLandscape ? 42 : 48;

    const toggleContainer = this.add.container(width / 2, toggleY).setDepth(12);
    this.viewToggleContainer = toggleContainer;

    const outsideBtn = this.createTabButton(-tabW / 2 - 6, 0, '🏰 Grounds', this.currentView === 'outside', () => {
      this.switchView('outside');
    }, tabW, tabH);

    const insideBtn = this.createTabButton(tabW / 2 + 6, 0, '👑 Parlor', this.currentView === 'inside', () => {
      this.switchView('inside');
    }, tabW, tabH);

    toggleContainer.add([outsideBtn, insideBtn]);
  }

  private createTabButton(
    x: number,
    y: number,
    text: string,
    isActive: boolean,
    onClick: () => void,
    btnW: number = 184,
    btnH: number = 48
  ): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);

    const bg = this.add.rectangle(0, 0, btnW, btnH, isActive ? 0x075985 : 0x0f172a, isActive ? 0.96 : 0.72)
      .setStrokeStyle(isActive ? 2.5 : 1.5, isActive ? 0x38bdf8 : 0x94a3b8)
      .setInteractive({ useHandCursor: true });

    const label = createCrispText(this, 0, 0, text, {
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    bg.on('pointerdown', () => {
      audioService.playClick();
      onClick();
    });

    container.add([bg, label]);
    container.setSize(btnW, Math.max(48, btnH));
    return container;
  }

  private switchView(view: DecorationCategory): void {
    if (this.currentView === view) return;
    this.currentView = view;

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    this.updateCastleBackdrop(width, height);
    this.renderSlots();
    this.createViewToggle(width, height);
  }

  private renderSlots(): void {
    // Clear previous slot containers
    for (const container of this.slotContainers) {
      container.destroy();
    }
    this.slotContainers = [];

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    const isCompact = height < 520;
    const slots = this.currentView === 'outside' ? this.outsideSlots : this.insideSlots;
    const placed = this.placedDecorations[this.currentView] || {};

    for (const slot of slots) {
      const pos = getSlotScreenPosition(slot, width, height);
      const container = this.add.container(pos.x, pos.y).setDepth(5);
      const placedItemId = placed[slot.id];
      const placedItem = placedItemId ? decorationService.getItemById(placedItemId) : undefined;

      if (placedItem) {
        const targetSize = isCompact
          ? (slot.slotType === 'centerpiece' || slot.slotType === 'throne' ? 82 : 70)
          : (slot.slotType === 'centerpiece' || slot.slotType === 'throne' ? 104 : 88);

        // Grounding drop shadow for 2D floor/patio items
        if (slot.slotType !== 'banners' && slot.slotType !== 'wall') {
          const shadow = this.add.ellipse(0, targetSize / 2 - 4, Math.round(targetSize * 0.76), 14, 0x000000, 0.26);
          container.add(shadow);
        }

        // Render placed decoration sprite
        const sprite = this.add.image(0, 0, 'atlas', placedItem.icon);
        sprite.setDisplaySize(targetSize, targetSize);

        // Gentle floating hover tween (gated on reducedMotion)
        if (!this.reducedMotion) {
          this.tweens.add({
            targets: sprite,
            y: -4,
            duration: 1800,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
        }

        // Small crisp badge label showing item name
        const nameBadge = createCrispText(this, 0, Math.round(targetSize / 2 + 8), placedItem.name, {
          fontSize: '11px',
          color: '#ffffff',
          fontStyle: 'bold',
          backgroundColor: '#0f172acc',
          padding: { left: 6, right: 6, top: 2, bottom: 2 }
        }).setOrigin(0.5);

        container.add([sprite, nameBadge]);

        // Clicking occupied slot gives option to swap or remove (hitbox >= 48px)
        container.setSize(targetSize, targetSize + 24);
        container.setInteractive(
          new Phaser.Geom.Rectangle(-targetSize / 2, -targetSize / 2, targetSize, targetSize + 24),
          Phaser.Geom.Rectangle.Contains
        );
        container.input!.cursor = 'pointer';
        container.on('pointerdown', () => {
          audioService.playClick();
          this.openSlotActions(slot, placedItem);
        });
      } else {
        // Render 2D flat placement mat / bracket
        const isWallSlot = slot.slotType === 'banners' || slot.slotType === 'wall';
        const bg = this.add.graphics();
        bg.fillStyle(0xffffff, 0.65);
        bg.lineStyle(2, 0x38bdf8, 0.95);

        if (isWallSlot) {
          bg.fillRoundedRect(-38, -22, 76, 44, 12);
          bg.strokeRoundedRect(-38, -22, 76, 44, 12);
        } else {
          bg.fillEllipse(0, 4, 84, 42);
          bg.strokeEllipse(0, 4, 84, 42);
        }

        const plusText = createCrispText(this, 0, -5, '+', {
          fontSize: '20px',
          color: '#075985',
          fontStyle: 'bold'
        }).setOrigin(0.5);

        const slotLabel = createCrispText(this, 0, 14, 'Place', {
          fontSize: '11px',
          color: '#0c4a6e',
          fontStyle: 'bold'
        }).setOrigin(0.5);

        container.add([bg, plusText, slotLabel]);

        // Pulsing glow tween on empty slot (gated on reducedMotion)
        if (!this.reducedMotion) {
          this.tweens.add({
            targets: container,
            scale: 1.06,
            duration: 1000,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
          });
        }

        // Hitbox >= 48px
        container.setSize(90, 50);
        container.setInteractive(
          new Phaser.Geom.Rectangle(-45, -25, 90, 50),
          Phaser.Geom.Rectangle.Contains
        );
        container.input!.cursor = 'pointer';
        container.on('pointerdown', () => {
          audioService.playClick();
          this.openInventoryPicker(slot);
        });
      }

      this.slotContainers.push(container);
    }
  }

  private createPrincess(width: number, height: number): void {
    const isCompact = height < 520;
    const x = width / 2;
    const y = height - (isCompact ? 86 : 108);
    const pH = isCompact ? 76 : 96;
    const pW = Math.round(pH * 0.75);

    // Grounding shadow under Penelope's sneakers
    this.princessShadow = this.add.ellipse(x, y + Math.round(pH * 0.44), 52, 14, 0x000000, 0.25).setDepth(5);

    this.princess = this.add.sprite(x, y, 'atlas', 'princess-idle-1')
      .setDepth(6)
      .setDisplaySize(pW, pH);

    if (!this.reducedMotion && this.anims.exists('princess-idle')) {
      this.princess.play('princess-idle');
    }

    this.princess.setInteractive({ useHandCursor: true });
    this.princess.on('pointerdown', () => {
      this.celebratePrincess();
    });
  }

  private celebratePrincess(): void {
    if (!this.princess) return;

    audioService.playCatch(true);
    this.princess.stop();
    this.princess.setFrame('princess-catch');

    const isCompact = this.cameras.main.height < 520;
    const startY = this.cameras.main.height - (isCompact ? 86 : 108);
    this.tweens.add({
      targets: this.princess,
      y: startY - 20,
      duration: 200,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (this.princess && this.anims.exists('princess-idle')) {
          this.princess.play('princess-idle');
        }
      }
    });

    // Sparkle burst
    for (let i = 0; i < 6; i++) {
      const sp = this.add.image(
        this.princess.x + Phaser.Math.Between(-35, 35),
        this.princess.y - 40 + Phaser.Math.Between(-20, 20),
        'atlas',
        'sparkle'
      ).setDepth(20).setScale(0.8);

      this.tweens.add({
        targets: sp,
        y: sp.y - 30,
        alpha: 0,
        duration: 500 + i * 80,
        onComplete: () => sp.destroy()
      });
    }

    const remarks = [
      "Welcome to my castle!",
      "Our castle is looking so cozy!",
      "Princesses get things done!"
    ];
    const speech = remarks[Math.floor(Math.random() * remarks.length)]!;
    audioService.playClick();
    this.showSpeechBubble(this.princess.x, this.princess.y - 64, speech);
  }

  private showSpeechBubble(x: number, y: number, text: string): void {
    const bubble = this.add.container(x, y).setDepth(30);
    const bubbleBg = this.add.graphics();
    bubbleBg.fillStyle(0xffffff, 0.96);
    bubbleBg.lineStyle(2, 0xd946ef, 1.0);
    bubbleBg.fillRoundedRect(-124, -22, 248, 44, 16);
    bubbleBg.strokeRoundedRect(-124, -22, 248, 44, 16);
    bubble.add(bubbleBg);

    const bubbleText = createCrispText(this, 0, 0, text, {
      fontSize: '13px',
      color: '#4a044e',
      fontStyle: 'bold',
      align: 'center'
    }).setOrigin(0.5);
    bubble.add(bubbleText);

    this.tweens.add({
      targets: bubble,
      y: y - 20,
      alpha: { from: 1, to: 0 },
      delay: 2000,
      duration: 500,
      onComplete: () => bubble.destroy()
    });
  }

  private createBottomBar(width: number, height: number): void {
    const marketBtn = createPillButton(this, {
      x: width / 2,
      y: height - 34,
      width: 280,
      height: 48,
      label: '🛍️ ROYAL MARKETPLACE',
      fillColor: THEME_COLORS.violetDark,
      borderColor: 0x4c1d95,
      fontSize: '15px',
      radius: 24,
      reducedMotion: this.reducedMotion,
      onClick: () => this.openMarketplaceModal()
    });
    this.chromeContainer?.add(marketBtn);
  }

  // ==========================================================================
  // MODALS: INVENTORY PICKER & MARKETPLACE
  // ==========================================================================

  private createModalBackdrop(width: number, height: number): Phaser.GameObjects.Rectangle {
    const backdrop = this.add.rectangle(width / 2, height / 2, width, height, 0x071b2e, 0.85);
    backdrop.setInteractive();
    backdrop.on('pointerdown', () => {
      audioService.playClick();
      this.closeModal();
    });
    return backdrop;
  }

  private createCloseButton(x: number, y: number): Phaser.GameObjects.Container {
    const btn = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(0xf1f5f9, 1);
    bg.lineStyle(1.5, 0x94a3b8, 1);
    bg.fillCircle(0, 0, 24); // 48px diameter
    bg.strokeCircle(0, 0, 24);

    const icon = this.add.text(0, 0, '✕', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '18px',
      color: '#1e293b', // Slate 800 (WCAG AAA contrast >= 7:1)
      fontStyle: 'bold'
    }).setOrigin(0.5);

    btn.add([bg, icon]);
    btn.setSize(48, 48);
    btn.setInteractive({ useHandCursor: true });
    btn.on('pointerover', () => btn.setScale(1.08));
    btn.on('pointerout', () => btn.setScale(1.0));
    btn.on('pointerdown', () => {
      audioService.playClick();
      this.closeModal();
    });
    return btn;
  }

  private openInventoryPicker(slot: SlotDefinition): void {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    // Filter owned items that match this slot's category
    const availableItems = decorationService.getItemsByCategory(slot.category)
      .filter(item => this.inventory.includes(item.id));

    this.closeModal();

    this.modalContainer = this.add.container(0, 0).setDepth(500);

    // Dim backdrop (tapping outside closes modal)
    const backdrop = this.createModalBackdrop(width, height);
    this.modalContainer.add(backdrop);

    // Card Window
    const modalW = 440;
    const modalH = 470;
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0xffffff, 1);
    cardBg.lineStyle(3, 0x0284c7, 1);
    cardBg.fillRoundedRect((width - modalW) / 2, (height - modalH) / 2, modalW, modalH, 20);
    cardBg.strokeRoundedRect((width - modalW) / 2, (height - modalH) / 2, modalW, modalH, 20);
    this.modalContainer.add(cardBg);

    // Title
    const title = this.add.text(width / 2, (height - modalH) / 2 + 35, `Place on ${slot.name}`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '18px',
      color: '#0f172a',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    this.modalContainer.add(title);

    // Close button (X)
    const closeBtn = this.createCloseButton((width + modalW) / 2 - 28, (height - modalH) / 2 + 32);
    this.modalContainer.add(closeBtn);

    if (availableItems.length === 0) {
      const emptyText = this.add.text(width / 2, height / 2 - 20, "You haven't bought any decorations\nfor this area yet!", {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '15px',
        color: '#334155', // Slate 700 (WCAG AAA >= 7:1)
        align: 'center',
        lineSpacing: 8
      }).setOrigin(0.5);

      const shopBtn = this.add.container(width / 2, height / 2 + 50);
      const sbg = this.add.graphics();
      sbg.fillStyle(0x5b21b6, 1); // Violet 800 (WCAG AAA >= 7:1)
      sbg.fillRoundedRect(-110, -24, 220, 48, 16);
      const slbl = this.add.text(0, 0, '🛍️ Visit Marketplace', {
        fontFamily: 'Lexend, sans-serif',
        fontSize: '14px',
        color: '#ffffff',
        fontStyle: 'bold'
      }).setOrigin(0.5);
      shopBtn.add([sbg, slbl]);
      shopBtn.setSize(220, 48);
      shopBtn.setInteractive({ useHandCursor: true });
      shopBtn.on('pointerover', () => shopBtn.setScale(1.03));
      shopBtn.on('pointerout', () => shopBtn.setScale(1.0));
      shopBtn.on('pointerdown', () => {
        audioService.playClick();
        this.closeModal();
        this.openMarketplaceModal();
      });

      this.modalContainer.add([emptyText, shopBtn]);
    } else {
      // List owned items
      let itemY = (height - modalH) / 2 + 85;
      for (const item of availableItems) {
        const itemRow = this.add.container(width / 2, itemY);

        const rbg = this.add.graphics();
        rbg.fillStyle(0xf1f5f9, 1);
        rbg.lineStyle(1, 0xcbd5e1, 1);
        rbg.fillRoundedRect(-195, -28, 390, 56, 12);
        rbg.strokeRoundedRect(-195, -28, 390, 56, 12);

        const icon = this.add.image(-160, 0, 'atlas', item.icon).setDisplaySize(44, 44);
        const name = this.add.text(-125, 0, item.name, {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '14px',
          color: '#0f172a',
          fontStyle: 'bold'
        }).setOrigin(0, 0.5);

        const placeBtn = this.add.container(135, 0);
        const pbg = this.add.graphics();
        pbg.fillStyle(0x065f46, 1); // Emerald 800 (WCAG AAA >= 7:1)
        pbg.fillRoundedRect(-48, -24, 96, 48, 14);
        const plbl = this.add.text(0, 0, 'Place', {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '13px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        placeBtn.add([pbg, plbl]);
        placeBtn.setSize(96, 48);
        placeBtn.setInteractive({ useHandCursor: true });
        placeBtn.on('pointerover', () => placeBtn.setScale(1.04));
        placeBtn.on('pointerout', () => placeBtn.setScale(1.0));
        placeBtn.on('pointerdown', async () => {
          if (this.isActionInProgress) return;
          this.isActionInProgress = true;
          try {
            audioService.playCatch(true);
            await storageService.placeDecoration(slot.category, slot.id, item.id);
            await this.refreshStorageData();
            this.closeModal();
            this.renderSlots();
            this.celebratePrincess();
          } catch (err) {
            console.error('Failed to place decoration:', err);
          } finally {
            this.isActionInProgress = false;
          }
        });

        itemRow.add([rbg, icon, name, placeBtn]);
        this.modalContainer.add(itemRow);
        itemY += 66;
      }
    }
  }

  private openSlotActions(slot: SlotDefinition, placedItem: DecorationItem): void {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    this.closeModal();
    this.modalContainer = this.add.container(0, 0).setDepth(500);

    const backdrop = this.createModalBackdrop(width, height);
    this.modalContainer.add(backdrop);

    const modalW = 400;
    const modalH = 340;
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0xffffff, 1);
    cardBg.lineStyle(3, 0x0284c7, 1);
    cardBg.fillRoundedRect((width - modalW) / 2, (height - modalH) / 2, modalW, modalH, 20);
    cardBg.strokeRoundedRect((width - modalW) / 2, (height - modalH) / 2, modalW, modalH, 20);
    this.modalContainer.add(cardBg);

    const icon = this.add.image(width / 2, (height - modalH) / 2 + 70, 'atlas', placedItem.icon).setDisplaySize(72, 72);
    const title = this.add.text(width / 2, (height - modalH) / 2 + 125, placedItem.name, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '17px',
      color: '#0f172a',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // Swap Button (hitbox >= 48px, WCAG AAA >= 7:1)
    const swapBtn = this.add.container(width / 2, (height - modalH) / 2 + 185);
    const sbg = this.add.graphics();
    sbg.fillStyle(0x075985, 1); // Sky 800 (WCAG AAA >= 7:1)
    sbg.fillRoundedRect(-115, -24, 230, 48, 16);
    const slbl = this.add.text(0, 0, '🔄 Swap Item', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    swapBtn.add([sbg, slbl]);
    swapBtn.setSize(230, 48);
    swapBtn.setInteractive({ useHandCursor: true });
    swapBtn.on('pointerover', () => swapBtn.setScale(1.03));
    swapBtn.on('pointerout', () => swapBtn.setScale(1.0));
    swapBtn.on('pointerdown', () => {
      audioService.playClick();
      this.openInventoryPicker(slot);
    });

    // Remove Button (hitbox >= 48px, WCAG AAA >= 7:1)
    const removeBtn = this.add.container(width / 2, (height - modalH) / 2 + 245);
    const rbg = this.add.graphics();
    rbg.fillStyle(0x991b1b, 1); // Red 800 (WCAG AAA >= 7:1)
    rbg.fillRoundedRect(-115, -24, 230, 48, 16);
    const rlbl = this.add.text(0, 0, '🗑️ Put in Storage', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    removeBtn.add([rbg, rlbl]);
    removeBtn.setSize(230, 48);
    removeBtn.setInteractive({ useHandCursor: true });
    removeBtn.on('pointerover', () => removeBtn.setScale(1.03));
    removeBtn.on('pointerout', () => removeBtn.setScale(1.0));
    removeBtn.on('pointerdown', async () => {
      if (this.isActionInProgress) return;
      this.isActionInProgress = true;
      try {
        audioService.playClick();
        await storageService.removeDecoration(slot.category, slot.id);
        await this.refreshStorageData();
        this.closeModal();
        this.renderSlots();
      } catch (err) {
        console.error('Failed to remove decoration:', err);
      } finally {
        this.isActionInProgress = false;
      }
    });

    // Close button (X)
    const closeBtn = this.createCloseButton((width + modalW) / 2 - 28, (height - modalH) / 2 + 30);

    this.modalContainer.add([icon, title, swapBtn, removeBtn, closeBtn]);
  }

  private openMarketplaceModal(): void {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;
    const isLandscape = width > height;
    const isCompact = height < 520;

    this.closeModal();
    this.modalContainer = this.add.container(0, 0).setDepth(500);

    // Dim backdrop (tapping outside closes modal)
    const backdrop = this.createModalBackdrop(width, height);
    this.modalContainer.add(backdrop);

    const modalW = isLandscape ? Math.min(width - 28, 760) : Math.min(width - 24, 460);
    const modalH = Math.min(height - 20, isLandscape ? (isCompact ? 370 : 540) : 700);
    const modalX = Math.round((width - modalW) / 2);
    const modalY = Math.round((height - modalH) / 2);

    const cardBg = this.add.graphics();
    drawStoryCard(cardBg, modalX, modalY, modalW, modalH, {
      radius: 22,
      fillColor: THEME_COLORS.creamCard,
      borderColor: 0xd946ef,
      borderWidth: 3
    });
    this.modalContainer.add(cardBg);

    // Header
    const title = createCrispText(this, width / 2, modalY + (isCompact ? 24 : 32), '🛍️ ROYAL MARKETPLACE', {
      fontSize: isCompact ? '17px' : '20px',
      color: '#a21caf',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const subtitle = createCrispText(this, width / 2, modalY + (isCompact ? 46 : 58), `Balance: ${this.coins} Princess Coins 🪙`, {
      fontSize: '13px',
      color: '#b45309',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // Top Right Close button (✕)
    const closeBtn = this.createCloseButton(modalX + modalW - 28, modalY + 28);
    this.modalContainer.add([title, subtitle, closeBtn]);

    // Bottom Return Button
    const returnBtn = createPillButton(this, {
      x: width / 2,
      y: modalY + modalH - (isCompact ? 28 : 34),
      width: 220,
      height: 48,
      label: '← Back to Castle',
      fillColor: 0x075985,
      borderColor: 0x0369a1,
      fontSize: '15px',
      reducedMotion: this.reducedMotion,
      onClick: () => this.closeModal()
    });
    this.modalContainer.add(returnBtn);

    let activeMarketCategory: DecorationCategory = this.currentView;
    let currentPage = 0;
    const PAGE_SIZE = 4;

    const renderCatalog = (cat: DecorationCategory, page: number = 0) => {
      activeMarketCategory = cat;
      const items = decorationService.getItemsByCategory(cat);
      const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      currentPage = Math.max(0, Math.min(page, totalPages - 1));
      const pageItems = items.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

      if ((this.modalContainer as any).__itemsGroup) {
        (this.modalContainer as any).__itemsGroup.destroy();
      }

      const itemsGroup = this.add.container(0, 0);
      (this.modalContainer as any).__itemsGroup = itemsGroup;

      const useTwoCols = isLandscape && modalW >= 620;
      const listTop = modalY + (isCompact ? 114 : 138);
      const footerReserve = totalPages > 1 ? (isCompact ? 96 : 114) : (isCompact ? 62 : 74);
      const availH = Math.max(140, modalY + modalH - footerReserve - listTop);

      if (useTwoCols) {
        const colGap = 12;
        const rowGap = 10;
        const cardW = Math.floor((modalW - 36 - colGap) / 2);
        const cardH = Math.max(76, Math.min(118, Math.floor((availH - rowGap) / 2)));

        pageItems.forEach((item, idx) => {
          const col = idx % 2;
          const rowIdx = Math.floor(idx / 2);
          const cx = modalX + 18 + col * (cardW + colGap) + Math.round(cardW / 2);
          const cy = listTop + rowIdx * (cardH + rowGap) + Math.round(cardH / 2);
          itemsGroup.add(this.buildMarketItemCard(item, cx, cy, cardW, cardH, subtitle, () => renderCatalog(activeMarketCategory, currentPage)));
        });
      } else {
        const rowGap = 8;
        const cardW = modalW - 30;
        const cardH = Math.max(76, Math.min(96, Math.floor((availH - rowGap * 3) / 4)));

        pageItems.forEach((item, idx) => {
          const cy = listTop + idx * (cardH + rowGap) + Math.round(cardH / 2);
          itemsGroup.add(this.buildMarketItemCard(item, width / 2, cy, cardW, cardH, subtitle, () => renderCatalog(activeMarketCategory, currentPage)));
        });
      }

      // Pagination bar when > 1 page
      if (totalPages > 1) {
        const pagerY = modalY + modalH - (isCompact ? 74 : 88);
        const pageLabel = createCrispText(this, width / 2, pagerY, `Page ${currentPage + 1} of ${totalPages}`, {
          fontSize: '13px',
          color: '#1e293b',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        itemsGroup.add(pageLabel);

        if (currentPage > 0) {
          const prevBtn = createPillButton(this, {
            x: width / 2 - 122,
            y: pagerY,
            width: 104,
            height: 48,
            label: '◀ Prev',
            fillColor: 0xe2e8f0,
            borderColor: 0x94a3b8,
            textColor: '#0f172a',
            fontSize: '13px',
            reducedMotion: this.reducedMotion,
            onClick: () => renderCatalog(activeMarketCategory, currentPage - 1)
          });
          itemsGroup.add(prevBtn);
        }

        if (currentPage < totalPages - 1) {
          const nextBtn = createPillButton(this, {
            x: width / 2 + 122,
            y: pagerY,
            width: 104,
            height: 48,
            label: 'Next ▶',
            fillColor: 0xe2e8f0,
            borderColor: 0x94a3b8,
            textColor: '#0f172a',
            fontSize: '13px',
            reducedMotion: this.reducedMotion,
            onClick: () => renderCatalog(activeMarketCategory, currentPage + 1)
          });
          itemsGroup.add(nextBtn);
        }
      }

      this.modalContainer?.add(itemsGroup);
    };

    let tabsGroup: Phaser.GameObjects.Container | undefined;
    const tabY = modalY + (isCompact ? 84 : 98);
    const tabW = Math.min(188, Math.floor((modalW - 44) / 2));
    const renderMarketTabs = (cat: DecorationCategory) => {
      if (tabsGroup) {
        tabsGroup.destroy();
      }
      tabsGroup = this.add.container(0, 0);
      const tabOutside = this.createTabButton(width / 2 - tabW / 2 - 6, tabY, '🌸 Outside Decor', cat === 'outside', () => {
        renderMarketTabs('outside');
        renderCatalog('outside', 0);
      }, tabW, 44);
      const tabInside = this.createTabButton(width / 2 + tabW / 2 + 6, tabY, '🛋️ Inside Furniture', cat === 'inside', () => {
        renderMarketTabs('inside');
        renderCatalog('inside', 0);
      }, tabW, 44);
      tabsGroup.add([tabOutside, tabInside]);
      this.modalContainer?.add(tabsGroup);
    };

    renderMarketTabs(activeMarketCategory);
    renderCatalog(activeMarketCategory, 0);
  }

  private buildMarketItemCard(
    item: DecorationItem,
    cx: number,
    cy: number,
    cardW: number,
    cardH: number,
    subtitle: Phaser.GameObjects.Text,
    onPurchased: () => void
  ): Phaser.GameObjects.Container {
    const isOwned = this.inventory.includes(item.id);
    const canAfford = this.coins >= item.price;

    const row = this.add.container(cx, cy);
    const rbg = this.add.graphics();
    rbg.fillStyle(isOwned ? 0xf0fdf4 : 0xffffff, 1);
    rbg.lineStyle(1.5, isOwned ? 0x86efac : 0xe2e8f0, 1);
    rbg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 14);
    rbg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 14);

    const iconSize = cardH < 86 ? 44 : 52;
    const icon = this.add.image(-cardW / 2 + 34, 0, 'atlas', item.icon).setDisplaySize(iconSize, iconSize);

    const btnW = 90;
    const textLeft = -cardW / 2 + 66;
    const textWrapW = Math.max(90, cardW - 66 - btnW - 22);

    const name = createCrispText(this, textLeft, -cardH / 2 + 22, item.name, {
      fontSize: cardH < 86 ? '13px' : '15px',
      color: '#0f172a',
      fontStyle: 'bold',
      wordWrap: { width: textWrapW }
    }).setOrigin(0, 0.5);

    const desc = createCrispText(this, textLeft, 8, item.description, {
      fontSize: '12px',
      color: '#475569',
      wordWrap: { width: textWrapW }
    }).setOrigin(0, 0.5);

    const buyBtn = this.add.container(cardW / 2 - btnW / 2 - 10, 0);
    const bbg = this.add.graphics();
    const btnH = 48;
    let btnText = '';

    if (isOwned) {
      bbg.fillStyle(0x065f46, 1);
      btnText = 'OWNED ✓';
    } else if (canAfford) {
      bbg.fillStyle(0x5b21b6, 1);
      btnText = `${item.price} 🪙`;
    } else {
      bbg.fillStyle(0x475569, 1);
      btnText = `${item.price} 🪙`;
    }

    bbg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 12);
    const blbl = createCrispText(this, 0, 0, btnText, {
      fontSize: '13px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    buyBtn.add([bbg, blbl]);
    buyBtn.setSize(btnW, btnH);

    if (!isOwned && canAfford) {
      buyBtn.setInteractive({ useHandCursor: true });
      buyBtn.on('pointerdown', async () => {
        if (this.isActionInProgress) return;
        this.isActionInProgress = true;
        try {
          audioService.playClick();
          const success = await storageService.purchaseItem(item.id, item.price);
          if (success) {
            audioService.playCatch(true);
            await this.refreshStorageData();
            this.coinText.setText(`${this.coins}`);
            subtitle.setText(`Balance: ${this.coins} Princess Coins 🪙`);
            onPurchased();
            this.renderSlots();
          }
        } catch (err) {
          console.error('Failed to purchase item:', err);
        } finally {
          this.isActionInProgress = false;
        }
      });
    } else if (!isOwned && !canAfford) {
      buyBtn.setInteractive({ useHandCursor: true });
      buyBtn.on('pointerdown', () => {
        audioService.playMiss();
        const needed = item.price - this.coins;
        subtitle.setText(`Need ${needed} more 🪙 for ${item.name}!`);
        subtitle.setColor('#b45309');
      });
    }

    row.add([rbg, icon, name, desc, buyBtn]);
    return row;
  }

  private closeModal(): void {
    if (this.modalContainer) {
      this.modalContainer.destroy();
      this.modalContainer = undefined;
    }
  }
}
