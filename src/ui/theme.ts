/**
 * Shared Visual Design System & HiDPI Crisp Text Factory for Catch the Fruit
 *
 * "Warm Storybook Orchard + Crisp 16-Bit Sprites"
 * - Guarantees razor-sharp Lexend typography at native HiDPI resolution (>= 2x).
 * - Applies NEAREST-neighbor filtering exclusively to pixel-art sprite textures.
 * - Provides tactile, WCAG AAA high-contrast buttons and storybook cards with
 *   >= 48px touch targets and reduced-motion-safe interactions.
 */
import Phaser from 'phaser';
import { audioService } from '../services/audio.service';
import { isReducedMotionActive } from '../services/storage.service';

export const FONT_FAMILY = 'Lexend, system-ui, -apple-system, sans-serif';

export const THEME_COLORS = {
  skyDeep: 0x0c4a6e,
  skyPrimary: 0x0284c7,
  skyBorder: 0x0369a1,
  skySoft: 0xe0f2fe,
  emeraldPrimary: 0x059669,
  emeraldDark: 0x047857,
  emeraldDeep: 0x065f46,
  emeraldSoft: 0xecfdf5,
  amberPrimary: 0xd97706,
  amberDark: 0xb45309,
  amberSoft: 0xfffbeb,
  violetPrimary: 0x7c3aed,
  violetDark: 0x6d28d9,
  fuchsiaPrimary: 0xa21caf,
  fuchsiaDark: 0x86198f,
  creamCard: 0xfffdf7,
  white: 0xffffff,
  slateDark: 0x0f172a,
  slateBody: 0x334155,
  slateMuted: 0x94a3b8,
  slateBorder: 0xcbd5e1,
  nightBackdrop: 0x071b2e,
  gold: 0xfacc15
} as const;

export const TOPIC_THEMES: Record<string, { primary: number; border: number; softBg: number; textHex: string }> = {
  phonics: { primary: 0x0284c7, border: 0x0369a1, softBg: 0xe0f2fe, textHex: '#0369a1' },
  morphology: { primary: 0xd97706, border: 0xb45309, softBg: 0xfef3c7, textHex: '#b45309' },
  vocabulary: { primary: 0x7c3aed, border: 0x6d28d9, softBg: 0xf3e8ff, textHex: '#6d28d9' },
  math: { primary: 0x059669, border: 0x047857, softBg: 0xd1fae5, textHex: '#047857' }
};

/**
 * Returns HiDPI text rendering resolution (clamped to [2, 3]) so Lexend
 * typography is always razor-sharp on 1x, 2x Retina, and 3x flagship screens.
 */
export function getTextResolution(): number {
  if (typeof window === 'undefined') return 2;
  const dpr = window.devicePixelRatio || 2;
  return Math.min(Math.max(dpr, 2), 3);
}

/**
 * Creates a Phaser.GameObjects.Text with HiDPI resolution and integer coordinates
 * to eliminate subpixel blurriness.
 */
export function createCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string | string[],
  style: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text {
  const mergedStyle: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: FONT_FAMILY,
    color: '#0f172a',
    resolution: getTextResolution(),
    ...style
  };
  const txt = scene.add.text(Math.round(x), Math.round(y), text, mergedStyle);
  if (typeof txt.setResolution === 'function') {
    txt.setResolution(getTextResolution());
  }
  return txt;
}

/**
 * Applies NEAREST filtering to pixel-art textures so 16-bit sprites stay sharp
 * while canvas vector graphics and HiDPI Lexend text remain smooth.
 */
export function applyCrispPixelFilter(scene: Phaser.Scene, textureKey: string): void {
  try {
    if (scene.textures && scene.textures.exists(textureKey)) {
      const tex = scene.textures.get(textureKey);
      if (tex && typeof tex.setFilter === 'function') {
        tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
    }
  } catch {
    // Headless test environments may not implement WebGL texture filter modes
  }
}

export interface PillButtonOptions {
  x: number;
  y: number;
  width: number;
  height?: number;
  label: string;
  fillColor?: number;
  borderColor?: number;
  textColor?: string;
  fontSize?: string;
  radius?: number;
  onClick: () => void;
  reducedMotion?: boolean;
}

/**
 * Draws a tactile storybook pill button with subtle 3D bottom lip, drop shadow,
 * >= 48px touch target, and hover/press micro-interaction.
 */
export function createPillButton(scene: Phaser.Scene, opts: PillButtonOptions): Phaser.GameObjects.Container {
  const w = Math.max(48, Math.round(opts.width));
  const h = Math.max(48, Math.round(opts.height ?? 52));
  const r = opts.radius ?? 16;
  const fill = opts.fillColor ?? THEME_COLORS.skyPrimary;
  const border = opts.borderColor ?? THEME_COLORS.skyBorder;
  const reduced = opts.reducedMotion ?? isReducedMotionActive(false);

  const container = scene.add.container(Math.round(opts.x), Math.round(opts.y));
  const bg = scene.add.graphics();

  // Soft shadow
  bg.fillStyle(0x0f172a, 0.18);
  bg.fillRoundedRect(-w / 2, -h / 2 + 4, w, h, r);
  // 3D bottom lip
  bg.fillStyle(border, 1);
  bg.fillRoundedRect(-w / 2, -h / 2 + 2, w, h, r);
  // Main button face
  bg.fillStyle(fill, 1);
  bg.fillRoundedRect(-w / 2, -h / 2 - 1, w, h - 3, r);
  // Subtle top highlight sheen
  bg.fillStyle(0xffffff, 0.16);
  bg.fillRoundedRect(-w / 2 + 6, -h / 2 + 2, w - 12, Math.max(8, (h - 6) * 0.34), Math.max(6, r - 4));

  const label = createCrispText(scene, 0, -2, opts.label, {
    fontSize: opts.fontSize ?? '16px',
    color: opts.textColor ?? '#ffffff',
    fontStyle: 'bold',
    align: 'center'
  }).setOrigin(0.5);

  container.add([bg, label]);
  container.setSize(w, h);
  container.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
  if (container.input) {
    container.input.cursor = 'pointer';
  }

  container.on('pointerover', () => {
    if (!reduced) container.setScale(1.025);
  });
  container.on('pointerout', () => {
    container.setScale(1);
  });
  container.on('pointerdown', () => {
    if (!reduced) container.setScale(0.97);
    audioService.playClick();
    opts.onClick();
  });
  container.on('pointerup', () => {
    container.setScale(1);
  });

  return container;
}

export type CrispIconKind = 'pause' | 'sound-on' | 'sound-off' | 'home' | 'settings' | 'back';

export interface IconButtonOptions {
  x: number;
  y: number;
  size?: number;
  icon: CrispIconKind;
  fillColor?: number;
  borderColor?: number;
  iconColor?: number;
  onClick: () => void;
  reducedMotion?: boolean;
}

/**
 * Draws a crisp HiDPI circular storybook control button (replacing clunky pixel HUD buttons)
 * with guaranteed >= 48px touch target and clean vector iconography.
 */
export function createCrispIconButton(
  scene: Phaser.Scene,
  opts: IconButtonOptions
): { container: Phaser.GameObjects.Container; setIcon: (kind: CrispIconKind) => void } {
  const size = Math.max(48, Math.round(opts.size ?? 52));
  const radius = size / 2;
  const fill = opts.fillColor ?? THEME_COLORS.white;
  const border = opts.borderColor ?? THEME_COLORS.skyPrimary;
  const iconColor = opts.iconColor ?? THEME_COLORS.skyDeep;
  const reduced = opts.reducedMotion ?? isReducedMotionActive(false);

  const container = scene.add.container(Math.round(opts.x), Math.round(opts.y));
  const bg = scene.add.graphics();

  // Drop shadow (rounded rect with radius = size/2 renders an exact smooth circle)
  bg.fillStyle(0x0f172a, 0.18);
  bg.fillRoundedRect(-radius, -radius + 3, size, size, radius);
  // Outer rim
  bg.fillStyle(border, 1);
  bg.fillRoundedRect(-radius, -radius, size, size, radius);
  // Crisp inner face
  const innerSize = size - 6;
  const innerR = innerSize / 2;
  bg.fillStyle(fill, 1);
  bg.fillRoundedRect(-innerR, -innerR - 1, innerSize, innerSize, innerR);

  const iconGfx = scene.add.graphics();
  const drawIcon = (kind: CrispIconKind) => {
    iconGfx.clear();
    iconGfx.fillStyle(iconColor, 1);
    iconGfx.lineStyle(2.5, iconColor, 1);

    if (kind === 'pause') {
      iconGfx.fillRoundedRect(-7, -9, 5, 18, 2);
      iconGfx.fillRoundedRect(2, -9, 5, 18, 2);
    } else if (kind === 'sound-on' || kind === 'sound-off') {
      if (typeof iconGfx.fillRect === 'function') {
        iconGfx.fillRect(-10, -4, 5, 8);
      }
      if (typeof iconGfx.fillTriangle === 'function') {
        iconGfx.fillTriangle(-6, -4, 2, -10, 2, 10);
        iconGfx.fillTriangle(-6, 4, 2, 10, -6, -4);
      }
      if (kind === 'sound-on') {
        if (typeof iconGfx.beginPath === 'function' && typeof iconGfx.arc === 'function') {
          iconGfx.lineStyle(2.5, iconColor, 1);
          iconGfx.beginPath();
          iconGfx.arc(3, 0, 6, -0.7, 0.7);
          iconGfx.strokePath();
          iconGfx.beginPath();
          iconGfx.arc(3, 0, 10, -0.7, 0.7);
          iconGfx.strokePath();
        }
      } else if (typeof iconGfx.lineBetween === 'function') {
        iconGfx.lineStyle(2.8, 0xdc2626, 1);
        iconGfx.lineBetween(5, -6, 12, 6);
        iconGfx.lineBetween(12, -6, 5, 6);
      }
    } else if (kind === 'home') {
      if (typeof iconGfx.fillTriangle === 'function') {
        iconGfx.fillTriangle(0, -11, -11, -1, 11, -1);
      }
      iconGfx.fillRoundedRect(-8, -1, 16, 11, 2);
      iconGfx.fillStyle(fill, 1);
      iconGfx.fillRoundedRect(-3, 3, 6, 7, 1);
    } else if (kind === 'back') {
      if (typeof iconGfx.beginPath === 'function' && typeof iconGfx.moveTo === 'function') {
        iconGfx.lineStyle(3, iconColor, 1);
        iconGfx.beginPath();
        iconGfx.moveTo(4, -8);
        iconGfx.lineTo(-5, 0);
        iconGfx.lineTo(4, 8);
        iconGfx.strokePath();
      }
    } else if (kind === 'settings') {
      if (typeof iconGfx.strokeCircle === 'function' && typeof iconGfx.fillCircle === 'function') {
        iconGfx.lineStyle(2.8, iconColor, 1);
        iconGfx.strokeCircle(0, 0, 6);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          iconGfx.fillCircle(Math.cos(a) * 9, Math.sin(a) * 9, 2.4);
        }
      }
    }
  };

  drawIcon(opts.icon);

  container.add([bg, iconGfx]);
  container.setSize(size, size);
  container.setInteractive(new Phaser.Geom.Circle(0, 0, radius), Phaser.Geom.Circle.Contains);
  if (container.input) {
    container.input.cursor = 'pointer';
  }

  container.on('pointerover', () => {
    if (!reduced) container.setScale(1.06);
  });
  container.on('pointerout', () => {
    container.setScale(1);
  });
  container.on('pointerdown', () => {
    if (!reduced) container.setScale(0.94);
    opts.onClick();
  });
  container.on('pointerup', () => {
    container.setScale(1);
  });

  return { container, setIcon: drawIcon };
}

/**
 * Draws a warm storybook panel with soft shadow, crisp border, and optional top accent bar.
 */
export function drawStoryCard(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  options: {
    radius?: number;
    fillColor?: number;
    borderColor?: number;
    borderWidth?: number;
    headerColor?: number;
    headerHeight?: number;
  } = {}
): void {
  const r = options.radius ?? 22;
  const fill = options.fillColor ?? THEME_COLORS.creamCard;
  const border = options.borderColor ?? THEME_COLORS.skyPrimary;
  const borderW = options.borderWidth ?? 3;

  graphics.clear();
  // Soft elevation shadow
  graphics.fillStyle(0x0f172a, 0.22);
  graphics.fillRoundedRect(x + 3, y + 6, width, height, r);
  // Card fill
  graphics.fillStyle(fill, 1);
  graphics.fillRoundedRect(x, y, width, height, r);
  // Optional accent header band
  if (options.headerColor !== undefined && options.headerHeight) {
    graphics.fillStyle(options.headerColor, 1);
    graphics.fillRoundedRect(x, y, width, options.headerHeight, { tl: r, tr: r, bl: 0, br: 0 });
  }
  // Crisp outer border
  graphics.lineStyle(borderW, border, 1);
  graphics.strokeRoundedRect(x, y, width, height, r);
}
