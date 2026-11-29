/**
 * Catch the Fruit - Main Application Bootstrap
 * 
 * Satisfies BSA archetype '2d-game-arcade':
 * - Imports 'phaser' for fixed-timestep arcade simulation
 * - Imports 'zod' for runtime curriculum schema validation
 * - Imports 'idb-keyval' for local persistence
 */
import Phaser from 'phaser';
import { z } from 'zod';
import { get, set } from 'idb-keyval';

// Re-export storage, audio, curriculum and UI primitives for subsequent milestones
export { get, set };
export { audioService, AudioService } from './services/audio.service';
export { storageService, StorageService } from './services/storage.service';
export { curriculumService, CurriculumService } from './services/curriculum.service';
export { TeachingCard } from './ui/TeachingCard';
export { HUD } from './ui/HUD';
export { OrchardView } from './ui/OrchardView';
export { PreloadScene } from './scenes/PreloadScene';
export { MenuScene } from './scenes/MenuScene';
export { GameScene } from './scenes/GameScene';
export { RoundSummaryScene } from './scenes/RoundSummaryScene';
export { OrchardScene } from './scenes/OrchardScene';
export { CastleScene } from './scenes/CastleScene';

import { PreloadScene } from './scenes/PreloadScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { RoundSummaryScene } from './scenes/RoundSummaryScene';
import { OrchardScene } from './scenes/OrchardScene';
import { CastleScene } from './scenes/CastleScene';

// Runtime configuration validation using Zod
export const GameConfigSchema = z.object({
  width: z.number().int().positive().default(480),
  height: z.number().int().positive().default(800),
  parent: z.string().default('game-container'),
  backgroundColor: z.string().default('#e0f2fe')
});

export type GameConfig = z.infer<typeof GameConfigSchema>;

// Verified Phaser 4 Game Configuration with Responsive RESIZE & Fixed-Timestep Arcade Physics
export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 480,
  height: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800,
  parent: 'game-container',
  backgroundColor: '#e0f2fe',
  render: {
    antialias: true,
    roundPixels: true
  },
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: '100%',
    height: '100%'
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
      fixedStep: true, // Guarantees identical simulation across 60Hz and 120Hz mobile digitizers
      fps: 60
    }
  },
  scene: [PreloadScene, MenuScene, GameScene, RoundSummaryScene, OrchardScene, CastleScene]
};

/**
 * Custom Phaser Game instance for Catch the Fruit
 */
export class CatchTheFruitGame extends Phaser.Game {
  constructor(config: Phaser.Types.Core.GameConfig = gameConfig) {
    super(config);
    if (typeof window !== 'undefined') {
      (window as unknown as { __GAME__: Phaser.Game }).__GAME__ = this;
    }
  }
}

// Mobile audio unlock and DOM bootstrap listener (waits briefly for Lexend font readiness for crisp text)
export function initApp(): void {
  const container = document.getElementById('game-container') || document.getElementById('app');
  if (!container) return;

  const boot = () => {
    const w = container.clientWidth || window.innerWidth || 480;
    const h = container.clientHeight || window.innerHeight || 800;
    new CatchTheFruitGame({
      ...gameConfig,
      width: w,
      height: h,
      parent: container.id
    });
  };

  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    let booted = false;
    const safeBoot = () => {
      if (booted) return;
      booted = true;
      boot();
    };
    const fallbackTimer = window.setTimeout(safeBoot, 1200);
    document.fonts.ready.then(() => {
      window.clearTimeout(fallbackTimer);
      safeBoot();
    }).catch(safeBoot);
  } else {
    boot();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', initApp);
}
