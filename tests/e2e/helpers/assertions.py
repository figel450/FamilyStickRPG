"""Reusable opaque-box visual, layout, glyph, canvas, XSS, and loop assertions."""

from __future__ import annotations

import io
import math
from typing import Any

from PIL import Image, ImageChops

from helpers.contracts import ContractMissingError


def _get_canvas_metrics(target: Any) -> dict[str, Any]:
    metrics = target.evaluate(
        """() => {
          const canvas = document.querySelector('[data-testid="game-canvas"], canvas#gameCanvas, canvas');
          if (!canvas) return null;
          const r = canvas.getBoundingClientRect();
          return {
            width: canvas.width,
            height: canvas.height,
            rectWidth: r.width,
            rectHeight: r.height,
            dpr: window.devicePixelRatio || 1,
          };
        }"""
    )
    if not isinstance(metrics, dict):
        raise ContractMissingError("Game canvas element not found on page")
    return metrics


def assert_dpr_aspect_ratio(
    target: Any,
    *,
    max_distortion: float = 0.02,
    max_dpr: float = 3.0,
    size_tolerance_px: int = 3,
) -> dict[str, Any]:
    """Assert DPR backing-buffer scaling and aspect preservation within ``max_distortion``."""
    m = _get_canvas_metrics(target)
    w, h = int(m["width"]), int(m["height"])
    rw, rh = float(m["rectWidth"]), float(m["rectHeight"])
    dpr = float(m["dpr"])
    if w <= 0 or h <= 0 or rw <= 0 or rh <= 0:
        raise AssertionError(f"Canvas has degenerate size: backing={w}x{h}, css={rw}x{rh}")

    buf_ratio = w / h
    css_ratio = rw / rh
    distortion = abs(buf_ratio - css_ratio) / max(css_ratio, 1e-6)
    if distortion > max_distortion:
        raise AssertionError(
            f"Canvas aspect ratio distorted by {distortion:.4f} (> {max_distortion}): "
            f"backing={w}x{h} ({buf_ratio:.3f}) vs css={rw:.1f}x{rh:.1f} ({css_ratio:.3f})"
        )

    min_exp_w = rw * min(dpr, max_dpr)
    max_exp_w = rw * dpr
    tol = max(size_tolerance_px, rw * 0.03)
    if w < min_exp_w - tol or w > max_exp_w + tol:
        raise AssertionError(
            f"Canvas backing width {w} outside expected DPR range [{min_exp_w:.1f}, {max_exp_w:.1f}] "
            f"for CSS width {rw:.1f} and DPR {dpr:.2f}"
        )
    return {**m, "distortion": distortion}


def assert_no_horizontal_overflow(
    target: Any,
    *,
    tolerance_px: int = 0,
    expected_width: int | None = None,
    require_viewport_meta: bool = False,
) -> dict[str, Any]:
    """Assert horizontal content width fits within true layout viewport (mobile-safe)."""
    info = target.evaluate(
        """() => {
          const docEl = document.documentElement;
          const bodyEl = document.body;
          const vvW = window.visualViewport ? window.visualViewport.width : window.innerWidth;
          const scrollWidth = Math.max(docEl.scrollWidth, bodyEl ? bodyEl.scrollWidth : 0);
          const clientWidth = docEl.clientWidth;
          const innerWidth = window.innerWidth;
          const layoutWidth = Math.min(clientWidth || innerWidth, innerWidth, vvW || innerWidth);
          return {
            scrollWidth: Math.round(scrollWidth),
            clientWidth: Math.round(clientWidth),
            innerWidth: Math.round(innerWidth),
            layoutWidth: Math.round(layoutWidth),
            hasViewportMeta: Boolean(document.querySelector('meta[name="viewport"]')),
          };
        }"""
    )
    if require_viewport_meta and not info["hasViewportMeta"]:
        raise AssertionError("Missing <meta name='viewport'> tag for mobile layout")
    sw = int(info["scrollWidth"])
    lw = int(info["layoutWidth"])
    if expected_width is not None:
        if lw > expected_width + tolerance_px:
            raise AssertionError(
                f"Layout viewport width {lw}px exceeds expected_width={expected_width}px "
                f"(innerWidth={info['innerWidth']}px, clientWidth={info['clientWidth']}px, "
                f"hasViewportMeta={info['hasViewportMeta']})"
            )
        if sw > expected_width + tolerance_px:
            raise AssertionError(
                f"Horizontal overflow vs expected_width: scrollWidth={sw}px > expected_width={expected_width}px "
                f"(layoutWidth={lw}px, overflow={sw - expected_width}px)"
            )
    if sw > lw + tolerance_px:
        raise AssertionError(
            f"Horizontal overflow detected: scrollWidth={sw}px > layoutWidth={lw}px "
            f"(innerWidth={info['innerWidth']}px, clientWidth={info['clientWidth']}px, overflow={sw - lw}px)"
        )
    return info


def assert_touch_targets_unobstructed(
    target: Any,
    *,
    min_height_px: int = 32,
    check_selectors: tuple[str, ...] = (
        '[data-testid^="touch-"]',
        '[data-testid="dialog-overlay"] button',
        "button",
    ),
) -> dict[str, Any]:
    """Verify visible interactive controls remain inside viewport and meet tap-target floor."""
    report = target.evaluate(
        """([selectors, minH]) => {
          const docEl = document.documentElement;
          const vvW = window.visualViewport ? window.visualViewport.width : window.innerWidth;
          const vvH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
          const vw = Math.min(docEl.clientWidth || window.innerWidth, window.innerWidth, vvW || window.innerWidth);
          const vh = Math.min(docEl.clientHeight || window.innerHeight, window.innerHeight, vvH || window.innerHeight);
          const els = [];
          const seen = new Set();
          for (const sel of selectors) {
            for (const el of document.querySelectorAll(sel)) {
              if (seen.has(el)) continue;
              seen.add(el);
              const st = getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
              const r = el.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) continue;
              els.push({
                el,
                label: (el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40),
                x: r.left,
                y: r.top,
                right: r.right,
                bottom: r.bottom,
                w: r.width,
                h: r.height,
                isTouch: (el.getAttribute('data-testid') || '').startsWith('touch-'),
              });
            }
          }
          const strip = ({ el: _el, ...rest }) => rest;
          const clipped = els
            .filter((e) => e.x < -1 || e.y < -1 || e.right > vw + 1 || e.bottom > vh + 1)
            .map(strip);
          const tiny = els.filter((e) => e.h < minH || e.w < minH).map(strip);
          const overlaps = [];
          for (let i = 0; i < els.length; i += 1) {
            for (let j = i + 1; j < els.length; j += 1) {
              const a = els[i];
              const b = els[j];
              if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
              const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
              const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
              if (ox > 4 && oy > 4) {
                overlaps.push([a.label, b.label]);
              }
            }
          }
          const obstructed = [];
          for (const e of els) {
            if (e.x < -1 || e.y < -1 || e.right > vw + 1 || e.bottom > vh + 1) continue;
            const cx = Math.min(Math.max(e.x + e.w / 2, 0), Math.max(0, vw - 1));
            const cy = Math.min(Math.max(e.y + e.h / 2, 0), Math.max(0, vh - 1));
            const hit = document.elementFromPoint(cx, cy);
            if (!hit || (hit !== e.el && !e.el.contains(hit))) {
              obstructed.push({
                label: e.label,
                by: hit ? hit.tagName.toLowerCase() + (hit.id ? '#' + hit.id : '') : 'null',
              });
            }
          }
          return { vw, vh, count: els.length, clipped, tiny, overlaps, obstructed };
        }""",
        [list(check_selectors), min_height_px],
    )
    errs: list[str] = []
    if report["clipped"]:
        errs.append(f"Clipped off-viewport controls: {report['clipped'][:5]}")
    if report["tiny"]:
        errs.append(f"Controls below {min_height_px}px: {report['tiny'][:5]}")
    if report["overlaps"]:
        errs.append(f"Overlapping controls: {report['overlaps'][:5]}")
    if report["obstructed"]:
        errs.append(f"Obstructed controls: {report['obstructed'][:5]}")
    if errs:
        raise AssertionError("TOUCH_LAYOUT_FAILURE:\n- " + "\n- ".join(errs))
    return report


def assert_no_hollow_unicode_glyphs(target: Any) -> dict[str, Any]:
    """Scan visible DOM text, ARIA labels, and images for tofu/replacement glyphs & broken imgs."""
    report = target.evaluate(
        r"""() => {
          const badRe = /[\uFFFD\uFFFE\uFFFF\u25A1\uE000-\uF8FF\u{F0000}-\u{FFFFF}\u{100000}-\u{10FFFF}]/gu;
          function isHidden(el) {
            const selfSt = getComputedStyle(el);
            if (selfSt.visibility === 'hidden' || selfSt.visibility === 'collapse') return true;
            let cur = el;
            while (cur && cur.nodeType === 1) {
              const st = getComputedStyle(cur);
              if (st.display === 'none') return true;
              cur = cur.parentElement;
            }
            return false;
          }
          function fmtCodes(matches) {
            return matches.slice(0, 5).map((ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase());
          }
          const hits = [];
          const root = document.body || document.documentElement;
          if (!root) return { hits: [], brokenImgs: [] };
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode;
            const parent = node.parentElement;
            if (!parent) continue;
            const tag = parent.tagName.toLowerCase();
            if (tag === 'script' || tag === 'style' || tag === 'noscript') continue;
            if (isHidden(parent)) continue;
            const txt = node.nodeValue || '';
            const matches = txt.match(badRe);
            if (matches) {
              hits.push({
                kind: 'text',
                tag,
                codes: fmtCodes(matches),
                sample: txt.trim().slice(0, 60),
              });
            }
          }
          for (const attr of ['aria-label', 'title']) {
            for (const el of document.querySelectorAll('[' + attr + ']')) {
              if (isHidden(el)) continue;
              const label = el.getAttribute(attr) || '';
              const matches = label.match(badRe);
              if (matches) {
                hits.push({
                  kind: attr,
                  tag: el.tagName.toLowerCase(),
                  codes: fmtCodes(matches),
                  sample: label.slice(0, 60),
                });
              }
            }
          }
          const brokenImgs = [];
          for (const img of document.querySelectorAll('img')) {
            if (isHidden(img)) continue;
            if (!img.complete || img.naturalWidth === 0) {
              brokenImgs.push((img.getAttribute('src') || '').slice(0, 80));
            }
          }
          return { hits, brokenImgs };
        }"""
    )
    errs: list[str] = []
    if report["hits"]:
        errs.append(f"Hollow/replacement Unicode glyphs found: {report['hits'][:5]}")
    if report["brokenImgs"]:
        errs.append(f"Broken <img> elements found: {report['brokenImgs'][:5]}")
    if errs:
        raise AssertionError("GLYPH_OR_IMAGE_FAILURE:\n- " + "\n- ".join(errs))
    return report


def assert_canvas_non_blank(target: Any, *, min_unique_colors: int = 3, min_non_uniform_ratio: float = 0.02) -> dict[str, Any]:
    """Sample canvas pixels and assert it rendered varied non-flat graphics."""
    stats = target.evaluate(
        """() => {
          const canvas = document.querySelector('[data-testid="game-canvas"], canvas#gameCanvas, canvas');
          if (!canvas) return null;
          if (canvas.width <= 0 || canvas.height <= 0) {
            return { degenerate: true, width: canvas.width, height: canvas.height };
          }
          const sw = 80;
          const sh = 50;
          const probe = document.createElement('canvas');
          probe.width = sw;
          probe.height = sh;
          const ctx = probe.getContext('2d');
          ctx.drawImage(canvas, 0, 0, sw, sh);
          const data = ctx.getImageData(0, 0, sw, sh).data;
          const total = sw * sh;
          const counts = new Map();
          let nonZeroAlpha = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] > 0) nonZeroAlpha += 1;
            const key = (data[i] >> 3) + ',' + (data[i + 1] >> 3) + ',' + (data[i + 2] >> 3) + ',' + (data[i + 3] >> 5);
            counts.set(key, (counts.get(key) || 0) + 1);
          }
          let maxCount = 0;
          for (const c of counts.values()) {
            if (c > maxCount) maxCount = c;
          }
          return {
            uniqueBuckets: counts.size,
            nonZeroAlphaRatio: nonZeroAlpha / total,
            nonUniformRatio: 1 - maxCount / total,
          };
        }"""
    )
    if not isinstance(stats, dict):
        raise ContractMissingError("Game canvas element not found on page")
    if stats.get("degenerate"):
        raise AssertionError(f"Canvas has degenerate size: {stats['width']}x{stats['height']}")
    if stats["nonZeroAlphaRatio"] <= 0.01:
        raise AssertionError(f"Canvas appears completely transparent/blank: {stats}")
    if stats["uniqueBuckets"] < min_unique_colors or stats["nonUniformRatio"] < min_non_uniform_ratio:
        raise AssertionError(f"Canvas appears flat/single-color: {stats}")
    return stats


def assert_canvas_frames_differ(
    png_bytes_a: bytes,
    png_bytes_b: bytes,
    *,
    min_diff_ratio: float = 0.005,
) -> float:
    """Compare two PNG captures using Pillow and assert visible pixel differences."""
    with Image.open(io.BytesIO(png_bytes_a)) as ia, Image.open(io.BytesIO(png_bytes_b)) as ib:
        ra = ia.convert("RGBA")
        rb = ib.convert("RGBA")
        if ra.size != rb.size:
            rb = rb.resize(ra.size, Image.Resampling.NEAREST)
        diff = ImageChops.difference(ra, rb)
        raw = diff.tobytes()
        changed = 0
        total = len(raw) // 4
        for i in range(0, len(raw), 4):
            if raw[i] + raw[i + 1] + raw[i + 2] + raw[i + 3] > 24:
                changed += 1
        ratio = changed / max(1, total)
        if ratio < min_diff_ratio:
            raise AssertionError(
                f"Expected frames to differ by >= {min_diff_ratio:.4f}, got {ratio:.4f}"
            )
        return ratio


def assert_no_xss_fired(target: Any) -> None:
    """Assert zero XSS test-flag triggers fired inside the given page or frame."""
    state = target.evaluate(
        """() => ({
          fired: Boolean(window.__XSS_FIRED__),
          legacyFlag: Boolean(window.__XSS__),
          injectedImgs: document.querySelectorAll('img[src][onerror], svg[onload]').length,
        })"""
    )
    if state["fired"] or state["legacyFlag"] or int(state["injectedImgs"]) > 0:
        raise AssertionError(f"XSS_EXECUTION_DETECTED: {state}")


def install_raf_probe(page: Any) -> None:
    """Install a lightweight rAF chain counter before clicking Start (detects double-rAF Bug #1)."""
    page.add_init_script(
        """(() => {
          if (window.__RAF_PROBE_INSTALLED__) return;
          window.__RAF_PROBE_INSTALLED__ = true;
          const origRaf = window.requestAnimationFrame.bind(window);
          const origCancel = window.cancelAnimationFrame.bind(window);
          const active = new Map();
          let seq = 0;
          window.__RAF_STATS__ = { totalScheduled: 0, peakActive: 0, activeNow: 0 };
          window.requestAnimationFrame = (cb) => {
            seq += 1;
            const id = seq;
            window.__RAF_STATS__.totalScheduled += 1;
            active.set(id, true);
            window.__RAF_STATS__.activeNow = active.size;
            if (active.size > window.__RAF_STATS__.peakActive) {
              window.__RAF_STATS__.peakActive = active.size;
            }
            const realId = origRaf((ts) => {
              active.delete(id);
              window.__RAF_STATS__.activeNow = active.size;
              cb(ts);
            });
            active.set(id, realId);
            return id;
          };
          window.cancelAnimationFrame = (id) => {
            const realId = active.get(id);
            active.delete(id);
            window.__RAF_STATS__.activeNow = active.size;
            if (typeof realId === 'number') origCancel(realId);
          };
        })();"""
    )


def assert_single_raf_loop(target: Any, *, observe_ms: int = 350, max_peak: int = 1) -> dict[str, Any]:
    """Assert at most one active animation loop is running (prevents double-rAF speed bugs)."""
    target.evaluate(
        "() => { if (window.__RAF_STATS__) { window.__RAF_STATS__.totalScheduled = 0; window.__RAF_STATS__.peakActive = window.__RAF_STATS__.activeNow; } }"
    )
    target.wait_for_timeout(observe_ms)
    stats = target.evaluate("() => window.__RAF_STATS__ || null")
    if not isinstance(stats, dict):
        raise ContractMissingError("rAF probe was not installed before navigation")
    if int(stats["activeNow"]) > max_peak or int(stats["peakActive"]) > max_peak:
        raise AssertionError(
            f"Multiple concurrent rAF loops detected (double-rAF Bug #1?): {stats}"
        )
    if int(stats["totalScheduled"]) <= 0:
        raise AssertionError(f"Zero requestAnimationFrame ticks observed during gameplay: {stats}")
    return stats


def vector_distance(ax: float, ay: float, bx: float, by: float) -> float:
    return math.hypot(bx - ax, by - ay)
