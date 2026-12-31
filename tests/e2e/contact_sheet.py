#!/usr/bin/env python3
"""Aspect-preserving PNG contact-sheet stitcher using Pillow 13.0.0.

Composites desktop (1440x900) and mobile (390x844) screenshot captures into a
single labeled dark-slate grid PNG without stretching or clipping either aspect
ratio. Writes atomically inside the target output directory (never ``/tmp``).
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

FONT_CANDIDATES = (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
)

BG_COLOR = (15, 23, 42)        # #0f172a
HEADER_BG = (2, 6, 23)         # #020617
CELL_BG = (30, 41, 59)         # #1e293b
BORDER_COLOR = (51, 65, 85)    # #334155
WARN_BORDER = (245, 158, 11)   # #f59e0b
TEXT_COLOR = (226, 232, 240)   # #e2e8f0
MUTED_COLOR = (148, 163, 184)  # #94a3b8


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in FONT_CANDIDATES:
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size=size)
            except OSError:
                continue
    return ImageFont.load_default()


def _normalize_single_line(text: str) -> str:
    return " ".join(str(text).split())


def _truncate_label(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
) -> str:
    text = _normalize_single_line(text)
    if draw.textlength(text, font=font) <= max_width:
        return text
    ellipsis = "..."
    lo, hi = 0, len(text)
    best = ellipsis
    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = text[:mid].rstrip() + ellipsis
        if draw.textlength(candidate, font=font) <= max_width:
            best = candidate
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def build_contact_sheet(
    images: list[tuple[Path | str, str]],
    out_path: Path | str,
    title: str = "Family Stick RPG E2E",
    *,
    cols: int = 2,
    tile_width: int = 720,
    expected_sizes: list[tuple[int, int] | None] | None = None,
) -> dict[str, Any]:
    """Build a labeled PNG contact sheet preserving aspect ratio of every tile."""
    if not images:
        raise ValueError("build_contact_sheet requires at least one image")
    if cols < 1:
        raise ValueError("cols must be >= 1")
    if tile_width < 120:
        raise ValueError("tile_width must be >= 120")

    loaded: list[tuple[Image.Image, str, int, int, bool]] = []
    max_scaled_h = 0
    for idx, (img_path, label) in enumerate(images):
        p = Path(img_path)
        if not p.is_file():
            raise FileNotFoundError(f"Contact sheet input not found: {p}")
        with Image.open(p) as raw:
            rgb = raw.convert("RGB")
            orig_w, orig_h = rgb.size
        if orig_w <= 0 or orig_h <= 0:
            raise ValueError(f"Invalid image dimensions for {p}: {orig_w}x{orig_h}")

        # Cap portrait height reasonably while keeping aspect ratio exact.
        max_tile_h = int(round(tile_width * 0.95))
        scale = min(tile_width / orig_w, max_tile_h / orig_h)
        new_w = max(1, int(round(orig_w * scale)))
        new_h = max(1, int(round(orig_h * scale)))
        resized = rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
        max_scaled_h = max(max_scaled_h, new_h)

        warn = False
        if expected_sizes and idx < len(expected_sizes) and expected_sizes[idx] is not None:
            exp_w, exp_h = expected_sizes[idx]  # type: ignore[misc]
            warn = (orig_w, orig_h) != (exp_w, exp_h)

        loaded.append((resized, label, orig_w, orig_h, warn))

    pad = 16
    header_h = 44
    label_h = 28
    cell_inner_h = max(120, max_scaled_h)
    cell_w = tile_width
    cell_h = label_h + cell_inner_h
    actual_cols = min(cols, len(loaded))
    rows = int(math.ceil(len(loaded) / actual_cols))

    sheet_w = pad + actual_cols * (cell_w + pad)
    sheet_h = header_h + pad + rows * (cell_h + pad)

    canvas = Image.new("RGB", (sheet_w, sheet_h), BG_COLOR)
    draw = ImageDraw.Draw(canvas)
    title_font = _load_font(20)
    label_font = _load_font(13)

    draw.rectangle([0, 0, sheet_w, header_h], fill=HEADER_BG)
    title_text = _truncate_label(draw, _normalize_single_line(title), title_font, sheet_w - pad * 2)
    draw.text((pad, 11), title_text, fill=TEXT_COLOR, font=title_font)

    tile_meta: list[dict[str, Any]] = []
    for idx, (tile_img, label, orig_w, orig_h, warn) in enumerate(loaded):
        row = idx // actual_cols
        col = idx % actual_cols
        x0 = pad + col * (cell_w + pad)
        y0 = header_h + pad + row * (cell_h + pad)
        border = WARN_BORDER if warn else BORDER_COLOR

        draw.rectangle([x0, y0, x0 + cell_w, y0 + cell_h], fill=CELL_BG, outline=border, width=2)
        draw.rectangle([x0 + 1, y0 + 1, x0 + cell_w - 1, y0 + label_h], fill=HEADER_BG)

        safe_label = _normalize_single_line(label)
        full_label = f"{safe_label} ({orig_w}x{orig_h})"
        if warn:
            full_label = "! " + full_label
        clipped = _truncate_label(draw, full_label, label_font, cell_w - 16)
        draw.text((x0 + 8, y0 + 6), clipped, fill=WARN_BORDER if warn else MUTED_COLOR, font=label_font)

        tw, th = tile_img.size
        paste_x = x0 + (cell_w - tw) // 2
        paste_y = y0 + label_h + (cell_inner_h - th) // 2
        canvas.paste(tile_img, (paste_x, paste_y))

        tile_meta.append(
            {
                "label": safe_label,
                "orig_size": [orig_w, orig_h],
                "rendered_size": [tw, th],
                "aspect_preserved": abs((orig_w / orig_h) - (tw / th)) <= 0.02,
                "warn": warn,
            }
        )

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out.with_suffix(out.suffix + ".tmp")
    canvas.save(tmp_path, format="PNG")
    os.replace(tmp_path, out)

    if not out.is_file() or out.stat().st_size <= 0:
        raise RuntimeError(f"Failed to write non-empty contact sheet to {out}")

    return {
        "out_path": str(out),
        "width": sheet_w,
        "height": sheet_h,
        "tiles": tile_meta,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Stitch labeled aspect-preserving E2E contact sheet")
    parser.add_argument("--inputs", nargs="+", required=True, help="Input PNG paths")
    parser.add_argument("--labels", nargs="*", default=[], help="Optional label per input image")
    parser.add_argument("--title", default="Family Stick RPG E2E")
    parser.add_argument("--out", required=True, help="Output PNG path")
    parser.add_argument("--cols", type=int, default=2)
    parser.add_argument("--tile-width", type=int, default=720)
    args = parser.parse_args(argv)

    pairs: list[tuple[Path, str]] = []
    for idx, inp in enumerate(args.inputs):
        p = Path(inp)
        label = args.labels[idx] if idx < len(args.labels) else p.stem
        pairs.append((p, label))

    meta = build_contact_sheet(
        pairs,
        Path(args.out),
        title=args.title,
        cols=args.cols,
        tile_width=args.tile_width,
    )
    sys.stdout.write(
        f"Wrote {meta['out_path']} ({meta['width']}x{meta['height']}, {len(meta['tiles'])} tiles)\n"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
