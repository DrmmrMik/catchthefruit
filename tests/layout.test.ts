import { describe, it, expect } from 'vitest';
import {
  computeFallSpeed,
  fitCoverRect,
  getViewportMetrics,
  projectNormalizedSlot
} from '../src/ui/layout';
import { getTextResolution } from '../src/ui/theme';
import {
  CASTLE_INSIDE_SLOTS,
  CASTLE_OUTSIDE_SLOTS,
  getSlotScreenPosition
} from '../src/scenes/CastleScene';

describe('Responsive Dual-Orientation Layout & HiDPI Invariants', () => {
  const VIEWPORTS = [
    { name: 'Portrait Phone (390x844)', w: 390, h: 844, landscape: false },
    { name: 'Landscape Phone (844x390)', w: 844, h: 390, landscape: true },
    { name: 'Tablet Landscape (1024x768)', w: 1024, h: 768, landscape: true },
    { name: 'Desktop Wide (1440x900)', w: 1440, h: 900, landscape: true }
  ];

  it('classifies portrait vs landscape and clamps landscape playfield corridor cleanly', () => {
    for (const vp of VIEWPORTS) {
      const m = getViewportMetrics(vp.w, vp.h);
      expect(m.isLandscape, vp.name).toBe(vp.landscape);
      expect(m.playfield.left, vp.name).toBeGreaterThanOrEqual(0);
      expect(m.playfield.right, vp.name).toBeLessThanOrEqual(vp.w);
      expect(m.playfield.height, vp.name).toBeGreaterThanOrEqual(180);

      if (vp.landscape) {
        // Landscape playfield corridor never stretches across giant desktop monitors
        expect(m.playfield.width, vp.name).toBeLessThanOrEqual(700);
      } else {
        expect(m.playfield.width, vp.name).toBe(vp.w);
      }
    }
  });

  it('fitCoverRect fills viewport completely without distortion across orientations', () => {
    for (const vp of VIEWPORTS) {
      const imgW = vp.landscape ? 480 : 240;
      const imgH = vp.landscape ? 270 : 400;
      const rect = fitCoverRect(imgW, imgH, vp.w, vp.h);
      expect(rect.width, vp.name).toBeGreaterThanOrEqual(vp.w);
      expect(rect.height, vp.name).toBeGreaterThanOrEqual(vp.h);
      expect(rect.x, vp.name).toBeLessThanOrEqual(0);
      expect(rect.y, vp.name).toBeLessThanOrEqual(0);
      // Aspect ratio preserved within 1% rounding tolerance
      const expectedRatio = imgW / imgH;
      const actualRatio = rect.width / rect.height;
      expect(Math.abs(actualRatio - expectedRatio), vp.name).toBeLessThan(0.03);
    }
  });

  it('computeFallSpeed guarantees identical reading duration across portrait and landscape heights', () => {
    const durationMs = 2800;
    const portraitDrop = 560;
    const landscapeDrop = 240;

    const portraitSpeed = computeFallSpeed(portraitDrop, durationMs);
    const landscapeSpeed = computeFallSpeed(landscapeDrop, durationMs);

    expect(portraitDrop / portraitSpeed).toBeCloseTo(durationMs / 1000, 3);
    expect(landscapeDrop / landscapeSpeed).toBeCloseTo(durationMs / 1000, 3);
    // Shorter landscape drop falls slower in px/s so learners have the same reading time
    expect(landscapeSpeed).toBeLessThan(portraitSpeed);
  });

  it('projects all 10 CastleScene slots strictly within bounds across portrait and landscape viewports', () => {
    const allSlots = [...CASTLE_OUTSIDE_SLOTS, ...CASTLE_INSIDE_SLOTS];
    for (const vp of VIEWPORTS) {
      for (const slot of allSlots) {
        const pos = getSlotScreenPosition(slot, vp.w, vp.h);
        expect(pos.x, `${vp.name} ${slot.id} x`).toBeGreaterThanOrEqual(50);
        expect(pos.x, `${vp.name} ${slot.id} x`).toBeLessThanOrEqual(vp.w - 50);
        expect(pos.y, `${vp.name} ${slot.id} y`).toBeGreaterThanOrEqual(96);
        expect(pos.y, `${vp.name} ${slot.id} y`).toBeLessThanOrEqual(vp.h - 100);
      }
    }
  });

  it('projectNormalizedSlot clamps out-of-range coordinates safely', () => {
    const clampedLow = projectNormalizedSlot(-0.5, -1, 800, 400);
    const clampedHigh = projectNormalizedSlot(1.5, 2, 800, 400);
    expect(clampedLow.x).toBeGreaterThanOrEqual(56);
    expect(clampedHigh.x).toBeLessThanOrEqual(800 - 56);
    expect(clampedLow.y).toBeGreaterThanOrEqual(120);
    expect(clampedHigh.y).toBeLessThanOrEqual(400 - 140);
  });

  it('getTextResolution enforces crisp HiDPI resolution in [2, 3]', () => {
    const res = getTextResolution();
    expect(res).toBeGreaterThanOrEqual(2);
    expect(res).toBeLessThanOrEqual(3);
  });
});
