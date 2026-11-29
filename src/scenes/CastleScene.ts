import Phaser from 'phaser';
import { storageService, isReducedMotionActive } from '../services/storage.service';
import { audioService } from '../services/audio.service';
import { decorationService } from '../services/decoration.service';
import { DecorationCategory, DecorationItem, DecorationSlotType } from '../schema/decorations.schema';

export interface SlotDefinition {
  id: string;
  name: string;
  category: DecorationCategory;
  slotType: DecorationSlotType;
  x: number;
  y: number;
}

// Calibrated for the 480x800 canvas so zero sprites clip offscreen or overlap Princess Penelope (y=695)
export const CASTLE_OUTSIDE_SLOTS: SlotDefinition[] = [
  { id: 'banners', name: 'Tower Banners', category: 'outside', slotType: 'banners', x: 240, y: 175 },
  { id: 'gate', name: 'Path Lamppost', category: 'outside', slotType: 'gate', x: 390, y: 450 },
  { id: 'centerpiece', name: 'Courtyard Patio', category: 'outside', slotType: 'centerpiece', x: 240, y: 515 },
  { id: 'garden_left', name: 'Rose Garden Left', category: 'outside', slotType: 'garden', x: 90, y: 575 },
  { id: 'garden_right', name: 'Rose Garden Right', category: 'outside', slotType: 'garden', x: 390, y: 575 }
];

export const CASTLE_INSIDE_SLOTS: SlotDefinition[] = [
  { id: 'chandelier', name: 'Crystal Chandelier', category: 'inside', slotType: 'wall', x: 240, y: 145 },
  { id: 'wall', name: 'Gallery Mirror', category: 'inside', slotType: 'wall', x: 90, y: 310 },
  { id: 'throne', name: 'Royal Throne', category: 'inside', slotType: 'throne', x: 240, y: 495 },
  { id: 'table', name: 'Tea & Books Table', category: 'inside', slotType: 'table', x: 90, y: 575 },
  { id: 'seating', name: 'Cozy Parlor Seating', category: 'inside', slotType: 'seating', x: 390, y: 575 }
];

export class CastleScene extends Phaser.Scene {
  private currentView: DecorationCategory = 'outside';
  private background!: Phaser.GameObjects.Image;
  private coinText!: Phaser.GameObjects.Text;
  private coins: number = 0;
  private inventory: string[] = [];
  private placedDecorations: { outside: Record<string, string>; inside: Record<string, string> } = {
    outside: {},
    inside: {}
  };
  private slotContainers: Phaser.GameObjects.Container[] = [];
  private viewToggleContainer?: Phaser.GameObjects.Container;
  private princess?: Phaser.GameObjects.Sprite;
  private returnTo: string = 'MenuScene';
  private modalContainer?: Phaser.GameObjects.Container;
  private isActionInProgress: boolean = false;
  private reducedMotion: boolean = false;

  private outsideSlots: SlotDefinition[] = CASTLE_OUTSIDE_SLOTS;
  private insideSlots: SlotDefinition[] = CASTLE_INSIDE_SLOTS;

  constructor() {
    super({ key: 'CastleScene' });
  }

  init(data?: { returnTo?: string; initialView?: DecorationCategory }): void {
    if (data?.returnTo) this.returnTo = data.returnTo;
    if (data?.initialView) this.currentView = data.initialView;
    this.reducedMotion = isReducedMotionActive(false);
    if (this.viewToggleContainer) {
      this.viewToggleContainer.destroy();
      this.viewToggleContainer = undefined;
    }
  }

  async create(): Promise<void> {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    // Load user storage data
    await this.refreshStorageData();

    // 1. Background Image (scaled to fill 480x800 canvas)
    this.background = this.add.image(width / 2, height / 2, this.currentView === 'outside' ? 'castle-exterior' : 'castle-interior')
      .setDisplaySize(width, height)
      .setDepth(0);

    // 2. Top Navigation Bar (Header)
    this.createHeader(width);

    // 3. Render Placement Slots for current view
    this.renderSlots();

    // 4. Princess Penelope in Scene
    this.createPrincess(width, height);

    // 5. Bottom Action Bar: "Open Marketplace" Button
    this.createBottomBar(width, height);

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
  }

  private async refreshStorageData(): Promise<void> {
    const progress = await storageService.getProgress();
    this.coins = progress.coins ?? 0;
    this.inventory = progress.inventory ?? [];
    this.placedDecorations = progress.placedDecorations ?? { outside: {}, inside: {} };
    this.reducedMotion = isReducedMotionActive(progress.settings?.reducedMotion);
  }

  private createHeader(width: number): void {
    const headerBg = this.add.graphics().setDepth(10);
    headerBg.fillStyle(0x0f172a, 0.45);
    headerBg.fillRect(0, 0, width, 60);

    // Back Button (hitbox >= 48px)
    const backBtn = this.add.container(54, 30).setDepth(11);
    const backLabel = this.add.text(0, 0, '◀ Back', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);
    backBtn.add(backLabel);
    backBtn.setSize(88, 48);
    backBtn.setInteractive({ useHandCursor: true });

    backBtn.on('pointerdown', () => {
      audioService.playClick();
      this.scene.start(this.returnTo);
    });

    // Coin Display Pill (Top Right)
    const coinPill = this.add.container(width - 80, 28).setDepth(11);
    const pillBg = this.add.graphics();
    pillBg.fillStyle(0x000000, 0.5);
    pillBg.lineStyle(1.5, 0xfacc15, 1);
    pillBg.fillRoundedRect(-60, -16, 120, 32, 16);
    pillBg.strokeRoundedRect(-60, -16, 120, 32, 16);

    const coinIcon = this.add.image(-40, 0, 'atlas', 'coin-gold').setDisplaySize(24, 24);
    this.coinText = this.add.text(-22, 0, `${this.coins}`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#facc15',
      fontStyle: 'bold'
    }).setOrigin(0, 0.5);

    coinPill.add([pillBg, coinIcon, this.coinText]);

    // View Toggle Tabs (Outside vs Inside)
    this.createViewToggle(width);
  }

  private createViewToggle(width: number): void {
    if (this.viewToggleContainer) {
      this.viewToggleContainer.destroy();
      this.viewToggleContainer = undefined;
    }

    const toggleContainer = this.add.container(width / 2, 85).setDepth(10);
    this.viewToggleContainer = toggleContainer;

    const outsideBtn = this.createTabButton(-105, 0, '🏰 Grounds', this.currentView === 'outside', () => {
      this.switchView('outside');
    });

    const insideBtn = this.createTabButton(105, 0, '👑 Parlor', this.currentView === 'inside', () => {
      this.switchView('inside');
    });

    toggleContainer.add([outsideBtn, insideBtn]);
  }

  private createTabButton(x: number, y: number, text: string, isActive: boolean, onClick: () => void): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);

    const bg = this.add.rectangle(0, 0, 190, 48, isActive ? 0x075985 : 0x0f172a, isActive ? 0.95 : 0.65)
      .setStrokeStyle(isActive ? 2 : 1, isActive ? 0x38bdf8 : 0x94a3b8)
      .setInteractive({ useHandCursor: true });

    const label = this.add.text(0, 0, text, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    bg.on('pointerdown', () => {
      audioService.playClick();
      onClick();
    });

    container.add([bg, label]);
    container.setSize(190, 48);
    return container;
  }

  private switchView(view: DecorationCategory): void {
    if (this.currentView === view) return;
    this.currentView = view;

    // Update background texture
    this.background.setTexture(view === 'outside' ? 'castle-exterior' : 'castle-interior');

    // Re-render slots
    this.renderSlots();

    // Re-draw toggle buttons (cleanly replacing previous container)
    const width = this.cameras.main.width;
    this.createViewToggle(width);
  }

  private renderSlots(): void {
    // Clear previous slot containers
    for (const container of this.slotContainers) {
      container.destroy();
    }
    this.slotContainers = [];

    const slots = this.currentView === 'outside' ? this.outsideSlots : this.insideSlots;
    const placed = this.placedDecorations[this.currentView] || {};

    for (const slot of slots) {
      const container = this.add.container(slot.x, slot.y).setDepth(5);
      const placedItemId = placed[slot.id];
      const placedItem = placedItemId ? decorationService.getItemById(placedItemId) : undefined;

      if (placedItem) {
        // Grounding drop shadow for 2D floor/patio items
        if (slot.slotType !== 'banners' && slot.slotType !== 'wall') {
          const shadow = this.add.ellipse(0, (slot.slotType === 'centerpiece' || slot.slotType === 'throne' ? 52 : 44) - 4, 76, 14, 0x000000, 0.26);
          container.add(shadow);
        }

        // Render placed decoration sprite
        const sprite = this.add.image(0, 0, 'atlas', placedItem.icon);
        const targetSize = slot.slotType === 'centerpiece' || slot.slotType === 'throne' ? 104 : 88;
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

        // Small badge label showing item name
        const nameBadge = this.add.text(0, 48, placedItem.name, {
          fontFamily: 'Lexend, sans-serif',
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
        bg.fillStyle(0xffffff, 0.55);
        bg.lineStyle(2, 0x38bdf8, 0.9);

        if (isWallSlot) {
          bg.fillRoundedRect(-36, -20, 72, 40, 10);
          bg.strokeRoundedRect(-36, -20, 72, 40, 10);
        } else {
          bg.fillEllipse(0, 4, 80, 38);
          bg.strokeEllipse(0, 4, 80, 38);
        }

        const plusText = this.add.text(0, -4, '+', {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '22px',
          color: '#075985', // Sky 800 (WCAG AAA >= 7:1)
          fontStyle: 'bold'
        }).setOrigin(0.5);

        const slotLabel = this.add.text(0, 14, 'Place', {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '11px',
          color: '#0c4a6e', // Sky 900 (WCAG AAA >= 7:1)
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
    const x = width / 2;
    const y = height - 105;

    // Grounding shadow under Penelope's sneakers
    this.add.ellipse(x, y + 44, 52, 14, 0x000000, 0.25).setDepth(5);

    this.princess = this.add.sprite(x, y, 'atlas', 'princess-idle-1')
      .setDepth(6)
      .setDisplaySize(72, 96);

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

    const startY = this.cameras.main.height - 105;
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
    this.showSpeechBubble(this.princess.x, this.princess.y - 70, speech);
  }

  private showSpeechBubble(x: number, y: number, text: string): void {
    const bubble = this.add.container(x, y).setDepth(30);
    const bubbleBg = this.add.graphics();
    bubbleBg.fillStyle(0xffffff, 0.95);
    bubbleBg.lineStyle(2, 0xd946ef, 1.0);
    bubbleBg.fillRoundedRect(-120, -22, 240, 44, 16);
    bubbleBg.strokeRoundedRect(-120, -22, 240, 44, 16);
    bubble.add(bubbleBg);

    const bubbleText = this.add.text(0, 0, text, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '13px',
      color: '#4a044e',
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
    const marketBtn = this.add.container(width / 2, height - 36).setDepth(15);

    const bg = this.add.graphics();
    bg.fillStyle(0x5b21b6, 1); // Violet 800 (WCAG AAA contrast >= 7:1)
    bg.lineStyle(2, 0x7c3aed, 0.9);
    bg.fillRoundedRect(-140, -24, 280, 48, 24);
    bg.strokeRoundedRect(-140, -24, 280, 48, 24);

    const icon = this.add.text(-105, 0, '🛍️', { fontSize: '20px' }).setOrigin(0.5);
    const label = this.add.text(10, 0, 'ROYAL MARKETPLACE', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    marketBtn.add([bg, icon, label]);
    marketBtn.setSize(280, 48);
    marketBtn.setInteractive({ useHandCursor: true });
    marketBtn.on('pointerdown', () => {
      audioService.playClick();
      this.openMarketplaceModal();
    });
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

    this.closeModal();
    this.modalContainer = this.add.container(0, 0).setDepth(500);

    // Dim backdrop (tapping outside closes modal)
    const backdrop = this.createModalBackdrop(width, height);
    this.modalContainer.add(backdrop);

    const modalW = 460;
    const modalH = 720;
    const modalY = Math.max(10, (height - modalH) / 2);

    const cardBg = this.add.graphics();
    cardBg.fillStyle(0xffffff, 1);
    cardBg.lineStyle(3, 0xd946ef, 1);
    cardBg.fillRoundedRect((width - modalW) / 2, modalY, modalW, modalH, 20);
    cardBg.strokeRoundedRect((width - modalW) / 2, modalY, modalW, modalH, 20);
    this.modalContainer.add(cardBg);

    // Header
    const title = this.add.text(width / 2, modalY + 34, '🛍️ ROYAL MARKETPLACE 🛍️', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '20px',
      color: '#c026d3',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    const subtitle = this.add.text(width / 2, modalY + 60, `Balance: ${this.coins} Princess Coins 🪙`, {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '14px',
      color: '#d97706',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    // Top Right Close button (✕)
    const closeBtn = this.createCloseButton((width + modalW) / 2 - 28, modalY + 32);

    this.modalContainer.add([title, subtitle, closeBtn]);

    // Bottom Return Button (hitbox >= 48px, WCAG AAA >= 7:1)
    const returnBtn = this.add.container(width / 2, modalY + modalH - 34);
    const retBg = this.add.graphics();
    retBg.fillStyle(0x075985, 1); // Sky 800 (WCAG AAA >= 7:1)
    retBg.lineStyle(2, 0x0369a1, 1);
    retBg.fillRoundedRect(-120, -24, 240, 48, 16);
    retBg.strokeRoundedRect(-120, -24, 240, 48, 16);

    const retText = this.add.text(0, 0, '← Back to Castle', {
      fontFamily: 'Lexend, sans-serif',
      fontSize: '15px',
      color: '#ffffff',
      fontStyle: 'bold'
    }).setOrigin(0.5);

    returnBtn.add([retBg, retText]);
    returnBtn.setSize(240, 48);
    returnBtn.setInteractive({ useHandCursor: true });
    returnBtn.on('pointerover', () => returnBtn.setScale(1.03));
    returnBtn.on('pointerout', () => returnBtn.setScale(1.0));
    returnBtn.on('pointerdown', () => {
      audioService.playClick();
      this.closeModal();
    });
    this.modalContainer.add(returnBtn);

    // Marketplace Category Tabs & Paginated Catalog (4 items/page for dyslexia-friendly 13px-15px text)
    let activeMarketCategory: DecorationCategory = this.currentView;
    let currentPage = 0;
    const PAGE_SIZE = 4;

    const renderCatalog = (cat: DecorationCategory, page: number = 0) => {
      activeMarketCategory = cat;
      const items = decorationService.getItemsByCategory(cat);
      const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
      currentPage = Math.max(0, Math.min(page, totalPages - 1));
      const pageItems = items.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

      // Remove existing item rows
      if ((this.modalContainer as any).__itemsGroup) {
        (this.modalContainer as any).__itemsGroup.destroy();
      }

      const itemsGroup = this.add.container(0, 0);
      (this.modalContainer as any).__itemsGroup = itemsGroup;

      const rowHeight = 96;
      const gap = 10;
      const step = rowHeight + gap;
      let rowY = modalY + 146 + rowHeight / 2;

      for (const item of pageItems) {
        const isOwned = this.inventory.includes(item.id);
        const canAfford = this.coins >= item.price;

        const row = this.add.container(width / 2, rowY);
        const rbg = this.add.graphics();
        rbg.fillStyle(isOwned ? 0xf0fdf4 : 0xf8fafc, 1);
        rbg.lineStyle(1.5, isOwned ? 0x86efac : 0xe2e8f0, 1);
        rbg.fillRoundedRect(-215, -rowHeight / 2, 430, rowHeight, 14);
        rbg.strokeRoundedRect(-215, -rowHeight / 2, 430, rowHeight, 14);

        const icon = this.add.image(-175, 0, 'atlas', item.icon).setDisplaySize(54, 54);

        const name = this.add.text(-136, -32, item.name, {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '15px',
          color: '#0f172a',
          fontStyle: 'bold'
        });

        const desc = this.add.text(-136, -8, item.description, {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '13px',
          color: '#334155', // Slate 700 (WCAG AAA >= 7:1)
          wordWrap: { width: 224 }
        });

        // Price / Status Button (hitbox >= 48px, WCAG AAA >= 7:1)
        const buyBtn = this.add.container(152, 0);
        const bbg = this.add.graphics();
        const btnW = 96;
        const btnH = 48;
        let btnText = '';

        if (isOwned) {
          bbg.fillStyle(0x065f46, 1); // Emerald 800 (WCAG AAA >= 7:1)
          btnText = 'OWNED ✓';
        } else if (canAfford) {
          bbg.fillStyle(0x5b21b6, 1); // Violet 800 (WCAG AAA >= 7:1)
          btnText = `${item.price} 🪙`;
        } else {
          bbg.fillStyle(0x475569, 1); // Slate 600 (WCAG AAA >= 7:1)
          btnText = `${item.price} 🪙`;
        }

        bbg.fillRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 14);
        const blbl = this.add.text(0, 0, btnText, {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '13px',
          color: '#ffffff',
          fontStyle: 'bold'
        }).setOrigin(0.5);

        buyBtn.add([bbg, blbl]);
        // Set size BEFORE setInteractive so Phaser has valid hitArea dimensions!
        buyBtn.setSize(btnW, btnH);

        if (!isOwned && canAfford) {
          buyBtn.setInteractive({ useHandCursor: true });
          buyBtn.on('pointerover', () => buyBtn.setScale(1.05));
          buyBtn.on('pointerout', () => buyBtn.setScale(1.0));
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
                renderCatalog(activeMarketCategory, currentPage);
                this.renderSlots();
              }
            } catch (err) {
              console.error('Failed to purchase item:', err);
            } finally {
              this.isActionInProgress = false;
            }
          });
        } else if (!isOwned && !canAfford) {
          // Helpful feedback instead of silently dead button
          buyBtn.setInteractive({ useHandCursor: true });
          buyBtn.on('pointerdown', () => {
            audioService.playMiss();
            const needed = item.price - this.coins;
            subtitle.setText(`Need ${needed} more 🪙 for ${item.name}!`);
            subtitle.setColor('#b45309');
          });
        }

        row.add([rbg, icon, name, desc, buyBtn]);
        itemsGroup.add(row);
        rowY += step;
      }

      // Pagination bar when > 1 page (touch targets >= 48px)
      if (totalPages > 1) {
        const pagerY = modalY + modalH - 92;
        const pageLabel = this.add.text(width / 2, pagerY, `Page ${currentPage + 1} of ${totalPages}`, {
          fontFamily: 'Lexend, sans-serif',
          fontSize: '14px',
          color: '#1e293b',
          fontStyle: 'bold'
        }).setOrigin(0.5);
        itemsGroup.add(pageLabel);

        if (currentPage > 0) {
          const prevBtn = this.add.container(width / 2 - 130, pagerY);
          const pbg = this.add.graphics();
          pbg.fillStyle(0xe2e8f0, 1);
          pbg.fillRoundedRect(-54, -24, 108, 48, 12);
          const plbl = this.add.text(0, 0, '◀ Prev', {
            fontFamily: 'Lexend, sans-serif',
            fontSize: '14px',
            color: '#0f172a',
            fontStyle: 'bold'
          }).setOrigin(0.5);
          prevBtn.add([pbg, plbl]);
          prevBtn.setSize(108, 48);
          prevBtn.setInteractive({ useHandCursor: true });
          prevBtn.on('pointerdown', () => {
            audioService.playClick();
            renderCatalog(activeMarketCategory, currentPage - 1);
          });
          itemsGroup.add(prevBtn);
        }

        if (currentPage < totalPages - 1) {
          const nextBtn = this.add.container(width / 2 + 130, pagerY);
          const nbg = this.add.graphics();
          nbg.fillStyle(0xe2e8f0, 1);
          nbg.fillRoundedRect(-54, -24, 108, 48, 12);
          const nlbl = this.add.text(0, 0, 'Next ▶', {
            fontFamily: 'Lexend, sans-serif',
            fontSize: '14px',
            color: '#0f172a',
            fontStyle: 'bold'
          }).setOrigin(0.5);
          nextBtn.add([nbg, nlbl]);
          nextBtn.setSize(108, 48);
          nextBtn.setInteractive({ useHandCursor: true });
          nextBtn.on('pointerdown', () => {
            audioService.playClick();
            renderCatalog(activeMarketCategory, currentPage + 1);
          });
          itemsGroup.add(nextBtn);
        }
      }

      this.modalContainer?.add(itemsGroup);
    };

    // Category Tabs in Marketplace (re-rendered on switch so active highlight always updates)
    let tabsGroup: Phaser.GameObjects.Container | undefined;
    const renderMarketTabs = (cat: DecorationCategory) => {
      if (tabsGroup) {
        tabsGroup.destroy();
      }
      tabsGroup = this.add.container(0, 0);
      const tabOutside = this.createTabButton(width / 2 - 100, modalY + 98, '🌸 Outside Decor', cat === 'outside', () => {
        renderMarketTabs('outside');
        renderCatalog('outside', 0);
      });
      const tabInside = this.createTabButton(width / 2 + 100, modalY + 98, '🛋️ Inside Furniture', cat === 'inside', () => {
        renderMarketTabs('inside');
        renderCatalog('inside', 0);
      });
      tabsGroup.add([tabOutside, tabInside]);
      this.modalContainer?.add(tabsGroup);
    };

    renderMarketTabs(activeMarketCategory);
    renderCatalog(activeMarketCategory, 0);
  }

  private closeModal(): void {
    if (this.modalContainer) {
      this.modalContainer.destroy();
      this.modalContainer = undefined;
    }
  }
}
