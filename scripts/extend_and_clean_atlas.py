#!/usr/bin/env python3
"""
scripts/extend_and_clean_atlas.py
- Cleans leftover chroma-key green halos and stray edge artifacts on existing atlas sprites.
- Downsamples the 3 new 16:9 landscape backdrops (background-landscape,
  castle-exterior-landscape, castle-interior-landscape) to crisp 480x270 frames.
- Extends public/assets/atlas.png to power-of-two 2048x1024 while preserving all
  existing 1024x1024 frame coordinates intact.
"""

import json
import os
from collections import deque
import numpy as np
from PIL import Image

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS_PNG = os.path.join(ROOT_DIR, 'public', 'assets', 'atlas.png')
ATLAS_JSON = os.path.join(ROOT_DIR, 'public', 'assets', 'atlas.json')

BRAIN_DIR = '/home/gallabot/.gemini/antigravity/brain/0f2e8a4f-d551-408f-a82d-64facba879b5'
LANDSCAPE_SOURCES = {
    'background-landscape': os.path.join(BRAIN_DIR, 'orchard_landscape_1795958501115.jpg'),
    'castle-exterior-landscape': os.path.join(BRAIN_DIR, 'castle_exterior_landscape_1795958509890.jpg'),
    'castle-interior-landscape': os.path.join(BRAIN_DIR, 'castle_interior_landscape_1795958518781.jpg'),
}

# Sprites that have leftover chroma-key green fringes or stray edge lines
GREEN_FRINGE_FRAMES = [
    'lamppost',
    'bookshelf',
    'princess-catch',
    'garden-arch',
    'chandelier',
    'throne',
    'fountain',
    'tea-table',
    'rose-bush',
    'peacock',
    'velvet-sofa',
    'chaise-lounge',
    'vanity-mirror',
    'royal-banners',
]


def is_chroma_green(r: int, g: int, b: int) -> bool:
    """Detects bright chroma-key green fringe pixels."""
    return (g >= 120) and (g - r >= 35) and (g - b >= 35)


def clean_sprite_region(region: Image.Image, remove_top_stray_line: bool = False) -> Image.Image:
    """Removes border-connected chroma-key green fringes and tiny isolated speckles."""
    arr = np.array(region.convert('RGBA'))
    h, w, _ = arr.shape

    # Optional: remove 1-3px stray horizontal artifact lines at the very top edge
    if remove_top_stray_line:
        for y in range(min(4, h)):
            row_alpha = arr[y, :, 3] > 0
            # If row has pixels but next row is completely empty, it's a stray crop line
            if np.any(row_alpha) and y + 1 < h and not np.any(arr[y + 1, :, 3] > 0):
                arr[y, :, :] = [0, 0, 0, 0]

    # Remove exterior/edge-touching chroma-key green pixels via BFS from transparent pixels
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    # Seed with all currently transparent pixels and image borders
    for y in range(h):
        for x in range(w):
            if arr[y, x, 3] == 0:
                visited[y, x] = True
                q.append((y, x))

    # Expand 2 layers into opaque pixels that are bright chroma-key green
    dirs = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    for _pass in range(2):
        to_clear = []
        for y in range(h):
            for x in range(w):
                if arr[y, x, 3] == 0:
                    continue
                r, g, b = int(arr[y, x, 0]), int(arr[y, x, 1]), int(arr[y, x, 2])
                if not is_chroma_green(r, g, b):
                    continue
                # Check if touching transparency or border
                touches_bg = (y == 0 or y == h - 1 or x == 0 or x == w - 1)
                if not touches_bg:
                    for dy, dx in dirs:
                        if arr[y + dy, x + dx, 3] == 0:
                            touches_bg = True
                            break
                if touches_bg:
                    to_clear.append((y, x))
        for y, x in to_clear:
            arr[y, x] = [0, 0, 0, 0]

    # Remove tiny disconnected speckle blobs (<= 18 pixels) near the edges of sprites
    opaque = arr[:, :, 3] > 0
    comp_visited = np.zeros((h, w), dtype=bool)
    components = []
    for y in range(h):
        for x in range(w):
            if opaque[y, x] and not comp_visited[y, x]:
                comp = []
                cq = deque([(y, x)])
                comp_visited[y, x] = True
                while cq:
                    cy, cx = cq.popleft()
                    comp.append((cy, cx))
                    for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]:
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and opaque[ny, nx] and not comp_visited[ny, nx]:
                            comp_visited[ny, nx] = True
                            cq.append((ny, nx))
                components.append(comp)

    if len(components) > 1:
        max_size = max(len(c) for c in components)
        for comp in components:
            # Only drop very small detached specks (<= 24px) that are much smaller than the main sprite
            if len(comp) <= 24 and len(comp) < max_size * 0.04:
                for cy, cx in comp:
                    arr[cy, cx] = [0, 0, 0, 0]

    return Image.fromarray(arr, mode='RGBA')


def main() -> None:
    with open(ATLAS_JSON, 'r', encoding='utf-8') as f:
        atlas_data = json.load(f)

    old_img = Image.open(ATLAS_PNG).convert('RGBA')
    frames = atlas_data['frames']

    # 1. Clean green fringes & stray lines on existing sprite frames
    cleaned_count = 0
    for key in list(frames.keys()):
        # Match by key or partial name for decorations
        should_clean = (
            key in GREEN_FRINGE_FRAMES
            or key.startswith('decor-')
            or key.startswith('princess-')
        )
        if not should_clean:
            continue

        rect = frames[key]['frame']
        x, y, w, h = rect['x'], rect['y'], rect['w'], rect['h']
        crop = old_img.crop((x, y, x + w, y + h))
        # Don't aggressively strip green from lush green plants/trees, only stray top lines & tiny specks
        is_plant = any(word in key for word in ('arch', 'bush', 'topiary', 'tree', 'plant'))
        if is_plant:
            # Only remove stray top lines & tiny disconnected specks
            arr = np.array(crop)
            for row in range(min(4, h)):
                if np.any(arr[row, :, 3] > 0) and row + 1 < h and not np.any(arr[row + 1, :, 3] > 0):
                    arr[row, :, :] = [0, 0, 0, 0]
            cleaned = Image.fromarray(arr, mode='RGBA')
        else:
            cleaned = clean_sprite_region(crop, remove_top_stray_line=True)

        old_img.paste(cleaned, (x, y))
        cleaned_count += 1

    print(f'Cleaned {cleaned_count} sprite frames in existing atlas.')

    # 2. Create 2048x1024 power-of-two extended atlas canvas
    new_atlas = Image.new('RGBA', (2048, 1024), (0, 0, 0, 0))
    # Preserve existing left 1024x1024 verbatim at (0, 0)
    new_atlas.paste(old_img.crop((0, 0, min(1024, old_img.width), min(1024, old_img.height))), (0, 0))

    # 3. Downsample & pack the 3 new 16:9 landscape backdrops (480x270) in right half
    target_w, target_h = 480, 270
    placements = [
        ('background-landscape', 1032, 8),
        ('castle-exterior-landscape', 1032, 286),
        ('castle-interior-landscape', 1032, 564),
    ]

    for frame_key, px, py in placements:
        src_path = LANDSCAPE_SOURCES[frame_key]
        if not os.path.exists(src_path):
            raise FileNotFoundError(f'Missing generated landscape backdrop: {src_path}')

        bg_img = Image.open(src_path).convert('RGBA')
        # Downsample cleanly (never upscale) to 480x270
        bg_resized = bg_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
        new_atlas.paste(bg_resized, (px, py))

        frames[frame_key] = {
            'frame': {'x': px, 'y': py, 'w': target_w, 'h': target_h},
            'rotated': False,
            'trimmed': False,
            'spriteSourceSize': {'x': 0, 'y': 0, 'w': target_w, 'h': target_h},
            'sourceSize': {'w': target_w, 'h': target_h},
            'pivot': {'x': 0.5, 'y': 0.5},
        }
        print(f'Packed {frame_key} ({target_w}x{target_h}) at ({px}, {py}).')

    atlas_data['meta']['size'] = {'w': 2048, 'h': 1024}
    atlas_data['meta']['version'] = '5.0-DualOrientationCrisp'

    new_atlas.save(ATLAS_PNG, format='PNG', optimize=True)
    with open(ATLAS_JSON, 'w', encoding='utf-8') as f:
        json.dump(atlas_data, f, indent=2)

    print(f'Saved extended 2048x1024 atlas to {ATLAS_PNG} and updated {ATLAS_JSON}.')


if __name__ == '__main__':
    main()
