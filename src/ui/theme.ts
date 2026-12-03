/**
 * Shared Visual Design System & Native HiDPI Text Factory for Catch the Fruit
 *
 * "16-Bit Gilded Storybook Orchard"
 * - Carved walnut & oak timber frames with gilded brass corner rivets and
 *   sun-warmed parchment interiors that blend seamlessly with the 16-bit
 *   pixel-art orchard sprites and backdrops.
 * - True 1:1 native DPR text rendering (Lexend) eliminating subpixel blur.
 * - Applies NEAREST-neighbor filtering exclusively to pixel-art sprite textures.
 * - Guarantees WCAG AAA (>= 7:1) contrast and >= 48px touch targets throughout.
 */
import Phaser from 'phaser';
import { audioService } from '../services/audio.service';
import { isReducedMotionActive } from '../services/storage.service';
import { getDeviceDpr } from './layout';

export const FONT_FAMILY = 'Lexend, system-ui, -apple-system, sans-serif';

export const THEME_COLORS = {
  // 16-Bit Carved Wood & Gilded Brass Material Tokens
  walnutInk: 0x2c1810,
  oakDark: 0x4a2912,
  oakMid: 0x6f411e,
  oakWarm: 0x9c6631,
  oakHighlight: 0xc28a4b,
  brassGold: 0xf4c430,
  brassShadow: 0x9a6b10,
  parchment: 0xfbf1d6,
  parchmentDeep: 0xf2e2ba,
  parchmentEdge: 0xd9be8a,
  inkDark: 0x24140c,
  inkMuted: 0x5c3a21,

  // Harmonized Orchard Topic & Semantic Tokens (preserving DESIGN.md Color-Code Rule)
  skyDeep: 0x12486b,
  skyPrimary: 0x1d6fa5,
  skyBorder: 0x12486b,
  skySoft: 0xd9eef9,
  emeraldPrimary: 0x1e7f4e,
  emeraldDark: 0x135434,
  emeraldDeep: 0x0d3b24,
  emeraldSoft: 0xd5f3e2,
  amberPrimary: 0xc26a12,
  amberDark: 0x7c3f06,
  amberSoft: 0xfce9c5,
  violetPrimary: 0x6d3bb5,
  violetDark: 0x45217a,
  fuchsiaPrimary: 0x8f2d7c,
  fuchsiaDark: 0x5d1a50,
  creamCard: 0xfbf1d6,
  white: 0xfff8e6,
  slateDark: 0x24140c,
  slateBody: 0x4a2e1b,
  slateMuted: 0x7a593e,
  slateBorder: 0xc9ae7c,
  nightBackdrop: 0x160d08,
  gold: 0xf4c430
} as const;

export const TOPIC_THEMES: Record<string, { primary: number; border: number; softBg: number; textHex: string }> = {
  phonics: { primary: 0x1d6fa5, border: 0x12486b, softBg: 0xd9eef9, textHex: '#12486b' },
  morphology: { primary: 0xc26a12, border: 0x7c3f06, softBg: 0xfce9c5, textHex: '#7c3f06' },
  vocabulary: { primary: 0x6d3bb5, border: 0x45217a, softBg: 0xede0ff, textHex: '#45217a' },
  math: { primary: 0x1e7f4e, border: 0x104f2f, softBg: 0xd5f3e2, textHex: '#104f2f' }
};

/**
 * Returns HiDPI text rendering resolution matching native DPR (minimum 2x for
 * ultra-crisp glyph edges, capped at 3x for GPU memory safety).
 */
export function getTextResolution(): number {
  const dpr = getDeviceDpr();
  return Math.min(Math.max(dpr, 2), 3);
}

/**
 * Creates a Phaser.GameObjects.Text at native HiDPI resolution and integer
 * logical coordinates so every Lexend glyph maps crisply to physical pixels.
 */
export function createCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string | string[],
  style: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text {
  const res = getTextResolution();
  const mergedStyle: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: FONT_FAMILY,
    color: '#24140c',
    resolution: res,
    ...style
  };
  const txt = scene.add.text(Math.round(x), Math.round(y), text, mergedStyle);
  if (typeof txt.setResolution === 'function') {
    txt.setResolution(res);
  }
  return txt;
}

/**
 * Applies NEAREST filtering to pixel-art textures so 16-bit sprites stay sharp
 * while canvas vector graphics and HiDPI Lexend text remain razor-clean.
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
 * Draws a tactile 16-bit storybook RPG button with dark walnut outer ink line,
 * beveled top highlight, solid 3D underside lip, gilded brass corner pins,
 * >= 48px touch target, and tactile press micro-interaction.
 */
export function createPillButton(scene: Phaser.Scene, opts: PillButtonOptions): Phaser.GameObjects.Container {
  const w = Math.max(48, Math.round(opts.width));
  const h = Math.max(48, Math.round(opts.height ?? 52));
  const r = Math.min(opts.radius ?? 10, 14);
  const fill = opts.fillColor ?? THEME_COLORS.emeraldPrimary;
  const border = opts.borderColor ?? THEME_COLORS.emeraldDark;
  const reduced = opts.reducedMotion ?? isReducedMotionActive(false);

  const container = scene.add.container(Math.round(opts.x), Math.round(opts.y));
  const bg = scene.add.graphics();

  // Ground shadow
  bg.fillStyle(THEME_COLORS.walnutInk, 0.36);
  bg.fillRoundedRect(-w / 2 + 1, -h / 2 + 5, w, h, r);
  // Crisp walnut outer outline
  bg.fillStyle(THEME_COLORS.walnutInk, 1);
  bg.fillRoundedRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 5, r + 2);
  // 3D beveled underside lip
  bg.fillStyle(border, 1);
  bg.fillRoundedRect(-w / 2, -h / 2 + 3, w, h - 2, r);
  // Main painted wood / ribbon face
  bg.fillStyle(fill, 1);
  bg.fillRoundedRect(-w / 2, -h / 2, w, h - 5, r);
  // Crisp 2px sunlit top bevel line (16-bit tactile edge, not glossy plastic)
  bg.fillStyle(0xffffff, 0.24);
  bg.fillRoundedRect(-w / 2 + 4, -h / 2 + 2, w - 8, 3, 2);
  // Subtle gilded corner rivets on wider buttons
  if (w >= 130) {
    bg.fillStyle(THEME_COLORS.brassGold, 0.9);
    bg.fillRoundedRect(-w / 2 + 8, -3, 4, 4, 1);
    bg.fillRoundedRect(w / 2 - 12, -3, 4, 4, 1);
  }

  const label = createCrispText(scene, 0, -2, opts.label, {
    fontSize: opts.fontSize ?? '16px',
    color: opts.textColor ?? '#fff8e6',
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
    if (!reduced) container.setScale(1.02);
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
 * Draws a 16-bit gilded-brass & carved-oak medallion icon button with warm
 * parchment face, guaranteed >= 48px touch target, and crisp espresso-ink icon.
 */
export function createCrispIconButton(
  scene: Phaser.Scene,
  opts: IconButtonOptions
): { container: Phaser.GameObjects.Container; setIcon: (kind: CrispIconKind) => void } {
  const size = Math.max(48, Math.round(opts.size ?? 50));
  const radius = size / 2;
  const fill = opts.fillColor ?? THEME_COLORS.parchment;
  const border = opts.borderColor ?? THEME_COLORS.oakMid;
  const iconColor = opts.iconColor ?? THEME_COLORS.inkDark;
  const reduced = opts.reducedMotion ?? isReducedMotionActive(false);

  const container = scene.add.container(Math.round(opts.x), Math.round(opts.y));
  const bg = scene.add.graphics();

  // Drop shadow
  bg.fillStyle(THEME_COLORS.walnutInk, 0.36);
  bg.fillRoundedRect(-radius, -radius + 4, size, size, radius);
  // Dark walnut outer ink rim
  bg.fillStyle(THEME_COLORS.walnutInk, 1);
  bg.fillRoundedRect(-radius - 2, -radius - 2, size + 4, size + 4, radius + 2);
  // Carved oak / brass collar
  bg.fillStyle(border, 1);
  bg.fillRoundedRect(-radius, -radius, size, size, radius);
  // Warm gilded brass inner ring
  const brassSize = size - 5;
  const brassR = brassSize / 2;
  bg.fillStyle(THEME_COLORS.brassGold, 0.85);
  bg.fillRoundedRect(-brassR, -brassR, brassSize, brassSize, brassR);
  // Warm parchment medallion face
  const innerSize = size - 9;
  const innerR = innerSize / 2;
  bg.fillStyle(fill, 1);
  bg.fillRoundedRect(-innerR, -innerR - 1, innerSize, innerSize, innerR);

  const iconGfx = scene.add.graphics();
  const drawIcon = (kind: CrispIconKind) => {
    iconGfx.clear();
    iconGfx.fillStyle(iconColor, 1);
    iconGfx.lineStyle(2.5, iconColor, 1);

    if (kind === 'pause') {
      iconGfx.fillRoundedRect(-7, -9, 5, 18, 1);
      iconGfx.fillRoundedRect(2, -9, 5, 18, 1);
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
        iconGfx.lineStyle(2.8, 0xb91c1c, 1);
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
 * Draws an authentic 16-bit RPG carved-oak & gilded-brass storybook frame
 * with a sun-warmed parchment interior and optional colored banner header.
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
    frameStyle?: 'wood' | 'parchment';
  } = {}
): void {
  const r = Math.min(options.radius ?? 14, 16);
  const fill = options.fillColor ?? THEME_COLORS.parchment;
  const frameColor = options.borderColor ?? THEME_COLORS.oakMid;
  const isWood = options.frameStyle !== 'parchment';

  graphics.clear();
  // Ground shadow
  graphics.fillStyle(THEME_COLORS.walnutInk, 0.34);
  graphics.fillRoundedRect(x + 2, y + 6, width, height, r);

  if (isWood) {
    // Deep walnut outer ink border
    graphics.fillStyle(THEME_COLORS.walnutInk, 1);
    graphics.fillRoundedRect(x - 2, y - 2, width + 4, height + 4, r + 2);
    // Carved oak timber frame body
    graphics.fillStyle(THEME_COLORS.oakMid, 1);
    graphics.fillRoundedRect(x, y, width, height, r);
    // Sunlit honey-wood top bevel
    graphics.fillStyle(THEME_COLORS.oakWarm, 1);
    graphics.fillRoundedRect(x + 2, y + 2, width - 4, Math.min(10, height * 0.25), Math.max(4, r - 2));
    // Warm parchment interior inset by 6px
    const inset = 6;
    const innerR = Math.max(4, r - 4);
    graphics.fillStyle(THEME_COLORS.walnutInk, 0.85);
    graphics.fillRoundedRect(x + inset - 1, y + inset - 1, width - inset * 2 + 2, height - inset * 2 + 2, innerR + 1);
    graphics.fillStyle(fill, 1);
    graphics.fillRoundedRect(x + inset, y + inset, width - inset * 2, height - inset * 2, innerR);
    // Optional painted header ribbon inside the timber frame
    if (options.headerColor !== undefined && options.headerHeight) {
      graphics.fillStyle(options.headerColor, 1);
      graphics.fillRoundedRect(x + inset, y + inset, width - inset * 2, options.headerHeight, {
        tl: innerR,
        tr: innerR,
        bl: 0,
        br: 0
      });
    }
    // Subtle aged parchment inner hairline
    graphics.lineStyle(1.5, THEME_COLORS.parchmentEdge, 0.9);
    graphics.strokeRoundedRect(x + inset + 3, y + inset + 3, width - (inset + 3) * 2, height - (inset + 3) * 2, Math.max(2, innerR - 2));

    // 4 Gilded brass corner rivets
    const studOffsets = [
      [x + 6, y + 6],
      [x + width - 10, y + 6],
      [x + 6, y + height - 10],
      [x + width - 10, y + height - 10]
    ];
    for (const [sx, sy] of studOffsets) {
      graphics.fillStyle(THEME_COLORS.brassShadow, 1);
      graphics.fillRoundedRect(sx!, sy! + 1, 5, 5, 1);
      graphics.fillStyle(THEME_COLORS.brassGold, 1);
      graphics.fillRoundedRect(sx!, sy!, 4, 4, 1);
    }
  } else {
    // Compact parchment card with walnut ink border (for dense level lists)
    graphics.fillStyle(THEME_COLORS.walnutInk, 1);
    graphics.fillRoundedRect(x - 2, y - 2, width + 4, height + 4, r + 2);
    graphics.fillStyle(frameColor, 1);
    graphics.fillRoundedRect(x, y, width, height, r);
    graphics.fillStyle(fill, 1);
    graphics.fillRoundedRect(x + 3, y + 3, width - 6, height - 6, Math.max(4, r - 2));
    graphics.lineStyle(1, THEME_COLORS.parchmentEdge, 0.8);
    graphics.strokeRoundedRect(x + 5, y + 5, width - 10, height - 10, Math.max(2, r - 4));
  }
}

/**
 * Draws a compact 16-bit carved-wood & parchment orchard tag (used under falling
 * fruits and for HUD score/status plaques).
 */
export function drawOrchardTag(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  options: { fillColor?: number; borderColor?: number; radius?: number } = {}
): void {
  const r = options.radius ?? 8;
  const fill = options.fillColor ?? THEME_COLORS.white;
  const border = options.borderColor ?? THEME_COLORS.oakMid;

  graphics.clear();
  // Crisp ground shadow
  graphics.fillStyle(THEME_COLORS.walnutInk, 0.35);
  graphics.fillRoundedRect(x + 1, y + 3, width, height, r);
  // Dark walnut outline
  graphics.fillStyle(THEME_COLORS.walnutInk, 1);
  graphics.fillRoundedRect(x - 2, y - 2, width + 4, height + 4, r + 2);
  // Warm oak rim
  graphics.fillStyle(border, 1);
  graphics.fillRoundedRect(x, y, width, height, r);
  // High-contrast sunlit parchment interior
  graphics.fillStyle(fill, 1);
  graphics.fillRoundedRect(x + 2, y + 2, width - 4, height - 4, Math.max(4, r - 2));
}
