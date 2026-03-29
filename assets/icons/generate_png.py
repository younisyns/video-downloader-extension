#!/usr/bin/env python3
"""
VideoGrab Pro – Icon Generator
Generates PNG icons (16×16, 48×48, 128×128) from the SVG source using Pillow.

Requirements:
    pip install Pillow cairosvg

Usage:
    python generate_png.py
"""

import os
import sys

SIZES = [16, 48, 128]
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def generate_with_cairosvg():
    import cairosvg
    for size in SIZES:
        svg_path = os.path.join(SCRIPT_DIR, f'icon{size}.svg')
        png_path = os.path.join(SCRIPT_DIR, f'icon{size}.png')
        cairosvg.svg2png(url=svg_path, write_to=png_path, output_width=size, output_height=size)
        print(f'Generated {png_path}')


def generate_fallback_with_pillow():
    """Generate simple placeholder PNGs without cairosvg."""
    from PIL import Image, ImageDraw

    BG      = (26,  26,  46,  255)   # #1a1a2e
    PRIMARY = (233, 69,  96,  255)   # #e94560
    WHITE   = (255, 255, 255, 255)

    for size in SIZES:
        img  = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)

        # Background circle
        margin = max(1, size // 16)
        draw.ellipse([margin, margin, size - margin - 1, size - margin - 1], fill=PRIMARY)

        # Play triangle (rough proportions)
        cx, cy = size // 2, size // 2
        tri_w  = int(size * 0.35)
        tri_h  = int(size * 0.40)
        left_x = cx - tri_w // 2 + max(1, size // 16)
        pts = [
            (left_x,          cy - tri_h // 2),
            (left_x,          cy + tri_h // 2),
            (left_x + tri_w,  cy),
        ]
        draw.polygon(pts, fill=WHITE)

        # Download underline
        bar_y  = size - int(size * 0.18)
        bar_x1 = int(size * 0.25)
        bar_x2 = int(size * 0.75)
        lw     = max(1, size // 16)
        draw.line([(bar_x1, bar_y), (bar_x2, bar_y)], fill=WHITE, width=lw)

        png_path = os.path.join(SCRIPT_DIR, f'icon{size}.png')
        img.save(png_path, 'PNG')
        print(f'Generated {png_path}  ({size}x{size})')


if __name__ == '__main__':
    # Try cairosvg first (higher quality SVG rendering), fall back to Pillow
    try:
        generate_with_cairosvg()
        print('Icons generated via cairosvg.')
    except ImportError:
        print('cairosvg not found; using Pillow fallback.')
        try:
            generate_fallback_with_pillow()
            print('Icons generated via Pillow.')
        except ImportError:
            print('ERROR: Neither cairosvg nor Pillow is installed.')
            print('Install with:  pip install Pillow cairosvg')
            sys.exit(1)
