/**
 * Responsive Layout & Viewport Math for Catch the Fruit
 *
 * Pure, framework-agnostic functions supporting both portrait phones and
 * landscape phones/tablets/Chromebooks/desktops without hardcoding 480x800.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportMetrics {
  width: number;
  height: number;
  isLandscape: boolean;
  isCompactHeight: boolean;
  isWideDesktop: boolean;
  safePadding: number;
  contentMaxWidth: number;
  playfield: {
    left: number;
    right: number;
    width: number;
    top: number;
    bottom: number;
    height: number;
    centerX: number;
  };
  uiScale: number;
}

/**
 * Returns the clamped native devicePixelRatio for true Retina / HiDPI canvas
 * backbuffer rendering. Returns 1 in Node/jsdom test environments.
 */
export function getDeviceDpr(): number {
  if (typeof window === 'undefined') return 1;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/jsdom|happy-dom/i.test(ua)) return 1;
  const raw = window.devicePixelRatio || 1;
  return Math.min(Math.max(raw, 1), 2.5);
}

/**
 * Configures a Phaser scene's main camera for 1:1 physical-pixel HiDPI rendering
 * while preserving logical CSS pixel coordinates (0..cssW, 0..cssH).
 */
export function applyHiDpiCamera(scene: { cameras?: { main?: any } }): number {
  const dpr = getDeviceDpr();
  const cam = scene?.cameras?.main;
  if (cam && dpr > 1 && typeof cam.setZoom === 'function') {
    if (typeof cam.setOrigin === 'function') {
      cam.setOrigin(0, 0);
    }
    cam.setZoom(dpr);
    if (typeof cam.setScroll === 'function') {
      cam.setScroll(0, 0);
    }
  }
  return dpr;
}

/**
 * Returns the scene's logical CSS viewport dimensions (width, height),
 * dividing the physical backbuffer size by DPR when HiDPI camera zoom is active.
 */
export function getLogicalViewport(scene: { cameras?: { main?: any } }): { width: number; height: number } {
  const cam = scene?.cameras?.main;
  const rawW = cam?.width || 480;
  const rawH = cam?.height || 800;
  const dpr = getDeviceDpr();
  if (dpr > 1 && cam && typeof cam.setZoom === 'function') {
    return {
      width: Math.max(320, Math.round(rawW / dpr)),
      height: Math.max(320, Math.round(rawH / dpr))
    };
  }
  return {
    width: Math.max(320, Math.round(rawW)),
    height: Math.max(320, Math.round(rawH))
  };
}

/**
 * Computes responsive layout metrics for any viewport dimensions.
 * Guarantees comfortable playfield corridor widths in landscape so Grade 2–3
 * learners don't have to scan across an entire 1920px monitor, while utilizing
 * the full width on portrait phones.
 */
export function getViewportMetrics(rawWidth: number, rawHeight: number): ViewportMetrics {
  const width = Math.max(320, Math.round(rawWidth || 480));
  const height = Math.max(320, Math.round(rawHeight || 800));
  const isLandscape = width > height;
  const isCompactHeight = height < 520;
  const isWideDesktop = width >= 1024;
  const safePadding = isCompactHeight ? 12 : width >= 768 ? 24 : 16;

  // Center playable fruit corridor in landscape (max 700px) so 3 lanes stay scannable
  const maxPlayfieldW = isLandscape ? Math.min(width - safePadding * 2, 700) : width;
  const playfieldLeft = Math.round((width - maxPlayfieldW) / 2);
  const playfieldTop = isCompactHeight ? 104 : 148;
  const playfieldBottom = Math.max(playfieldTop + 180, height - (isCompactHeight ? 52 : 76));

  const contentMaxWidth = isLandscape ? Math.min(width - safePadding * 2, 1040) : Math.min(width - safePadding * 2, 520);

  // Gentle UI scale factor clamped to avoid giant or microscopic controls
  const baseDim = Math.min(width, height);
  const uiScale = Math.max(0.85, Math.min(1.15, baseDim / 480));

  return {
    width,
    height,
    isLandscape,
    isCompactHeight,
    isWideDesktop,
    safePadding,
    contentMaxWidth,
    playfield: {
      left: playfieldLeft,
      right: playfieldLeft + maxPlayfieldW,
      width: maxPlayfieldW,
      top: playfieldTop,
      bottom: playfieldBottom,
      height: playfieldBottom - playfieldTop,
      centerX: Math.round(width / 2)
    },
    uiScale
  };
}

/**
 * Computes an aspect-cover rectangle (zero stretching/distortion) so an image
 * completely fills a viewport while preserving its native aspect ratio.
 */
export function fitCoverRect(imgW: number, imgH: number, viewW: number, viewH: number): Rect {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const scale = Math.max(viewW / safeImgW, viewH / safeImgH);
  const width = Math.ceil(safeImgW * scale);
  const height = Math.ceil(safeImgH * scale);
  const x = Math.round((viewW - width) / 2);
  const y = Math.round((viewH - height) / 2);
  return { x, y, width, height };
}

/**
 * Computes deterministic vertical fall speed (px/sec) from actual playfield drop
 * distance so learners always get the exact same reading time (`fallDurationMs`)
 * whether playing on a tall portrait phone or a shorter landscape screen.
 */
export function computeFallSpeed(dropDistancePx: number, fallDurationMs: number): number {
  const safeDistance = Math.max(180, dropDistancePx);
  const safeDurationSec = Math.max(0.8, fallDurationMs / 1000);
  return safeDistance / safeDurationSec;
}

/**
 * Projects a normalized slot coordinate (nx, ny in [0, 1]) inside a viewport
 * while clamping away from edges and header/footer bars so zero decorations clip.
 */
export function projectNormalizedSlot(
  nx: number,
  ny: number,
  viewW: number,
  viewH: number,
  options: { marginX?: number; topBound?: number; bottomBound?: number } = {}
): { x: number; y: number } {
  const marginX = options.marginX ?? 56;
  const topBound = options.topBound ?? 120;
  const bottomBound = options.bottomBound ?? Math.max(topBound + 120, viewH - 140);

  const usableW = Math.max(100, viewW - marginX * 2);
  const usableH = Math.max(100, bottomBound - topBound);

  const x = Math.round(Math.max(marginX, Math.min(viewW - marginX, marginX + nx * usableW)));
  const y = Math.round(Math.max(topBound, Math.min(bottomBound, topBound + ny * usableH)));
  return { x, y };
}
