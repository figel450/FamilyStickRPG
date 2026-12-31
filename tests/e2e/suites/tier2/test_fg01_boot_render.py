"""Tier 2 FG-01 Boundaries: Viewports, DPR, Resize, Glyphs, Start Idempotency, Seed & Debug Lock (T2-BOOT-01..07)."""

from __future__ import annotations

import math
import re

from helpers.actions import hold_move, locate_first, open_drawer, start_sibling
from helpers.assertions import (
    assert_dpr_aspect_ratio,
    assert_no_hollow_unicode_glyphs,
    assert_single_raf_loop,
    install_raf_probe,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG01BootRenderBoundaries(E2ETestCase):
    def test_T2_BOOT_01_canvas_aspect_ratio_across_odd_viewports(self) -> None:
        viewports = [(1920, 1080), (1280, 720), (768, 1024), (390, 844), (360, 640)]
        for w, h in viewports:
            _, page, _ = self.new_context(width=w, height=h, dpr=1)
            self.open_app(page, "?seed=201")
            start_sibling(page, "asher")
            m = assert_dpr_aspect_ratio(page, max_distortion=0.02)
            self.assertGreater(m["width"], 0, f"Zero canvas width at {w}x{h}")
            self.assertGreater(m["height"], 0, f"Zero canvas height at {w}x{h}")

    def test_T2_BOOT_02_high_dpr_scaling_2_and_3(self) -> None:
        for dpr in (2, 3):
            _, page, _ = self.new_context(width=1280, height=720, dpr=dpr)
            self.open_app(page, "?seed=202")
            start_sibling(page, "elliot")
            m = assert_dpr_aspect_ratio(page, max_distortion=0.02, max_dpr=2.0)
            self.assertGreaterEqual(m["width"], int(m["rectWidth"] * 1.5))

    def test_T2_BOOT_03_dynamic_window_resize_mid_gameplay(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=203")
        s0 = start_sibling(page, "asher")["state"]
        x0, y0 = float(s0["x"]), float(s0["y"])

        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(150)
        assert_dpr_aspect_ratio(page, max_distortion=0.02)

        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(150)
        assert_dpr_aspect_ratio(page, max_distortion=0.02)

        s1 = get_snapshot(page)["state"]
        self.assertAlmostEqual(float(s1["x"]), x0, delta=2.0)
        self.assertAlmostEqual(float(s1["y"]), y0, delta=2.0)

    def test_T2_BOOT_04_strict_hollow_glyph_and_broken_img_regression(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=204")
        assert_no_hollow_unicode_glyphs(page)
        start_sibling(page, "asher")
        assert_no_hollow_unicode_glyphs(page)

        for drawer in ("map", "wardrobe", "achievements"):
            open_drawer(page, drawer)
            page.wait_for_timeout(100)
            assert_no_hollow_unicode_glyphs(page)
            page.keyboard.press("Escape")

    def test_T2_BOOT_05_rapid_triple_click_start_idempotency(self) -> None:
        # Baseline single-click movement speed for identical seed & hold duration.
        _, base_page, _ = self.new_context("desktop")
        self.open_app(base_page, "?seed=205")
        b0 = start_sibling(base_page, "asher")["state"]
        hold_move(base_page, "d", 360)
        b1 = get_snapshot(base_page)["state"]
        single_dist = math.hypot(float(b1["x"]) - float(b0["x"]), float(b1["y"]) - float(b0["y"]))
        self.assertGreater(single_dist, 5.0, "Baseline single-click movement must move player")

        _, page, _ = self.new_context("desktop")
        install_raf_probe(page)
        self.open_app(page, "?seed=205")
        locate_first(
            page,
            [
                ("testid:start-asher", lambda t: t.get_by_test_id("start-asher")),
                ("role:button:asher", lambda t: t.get_by_role("button", name=re.compile(r"asher", re.I))),
            ],
            "Asher start button",
        )
        # Bug #1 regression: 3 rapid clicks must launch exactly ONE game loop.
        page.evaluate(
            """() => {
              const el = document.querySelector('[data-testid="start-asher"]') ||
                Array.from(document.querySelectorAll('button')).find((b) => /asher/i.test(b.textContent || ''));
              if (el) { el.click(); el.click(); el.click(); }
            }"""
        )
        page.wait_for_timeout(200)
        t0 = get_snapshot(page)
        self.assertEqual(t0["screen"], "playing")
        assert_single_raf_loop(page, observe_ms=350, max_peak=1)
        hold_move(page, "d", 360)
        t1 = get_snapshot(page)["state"]
        triple_dist = math.hypot(float(t1["x"]) - float(t0["state"]["x"]), float(t1["y"]) - float(t0["state"]["y"]))
        ratio = triple_dist / single_dist
        self.assertGreaterEqual(ratio, 0.80, f"Triple-click speed too slow vs baseline: ratio={ratio:.3f}")
        self.assertLessEqual(ratio, 1.25, f"Triple-click spawned duplicate speed loop: ratio={ratio:.3f}")

    def test_T2_BOOT_06_invalid_seed_url_parameter_fallback(self) -> None:
        for bad_seed in ("notanumber", "-999", "999999999999"):
            _, page, _ = self.new_context("desktop")
            self.open_app(page, f"?seed={bad_seed}")
            snap = start_sibling(page, "asher")
            seed_val = snap["state"]["seed"]
            self.assertFalse(isinstance(seed_val, bool))
            self.assertIsInstance(seed_val, int)
            self.assertTrue(math.isfinite(seed_val), "Seed must be finite")
            self.assertGreaterEqual(seed_val, 0)
            self.assertLessEqual(seed_val, 0xFFFFFFFF)

    def test_T2_BOOT_07_debug_absent_locks_out_dev_helpers(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=207")
        s0 = start_sibling(page, "asher")["state"]
        before_district, before_day = s0["district"], s0["day"]

        result = page.evaluate(
            """() => {
              const d = window.__FAMILY_RPG_DEBUG__;
              if (!d) return { ok: false, reason: 'no_bridge' };
              const info = { hasWarp: typeof d.warpToZone === 'function', hasFF: typeof d.setFastForward === 'function' };
              if (info.hasWarp) {
                try { d.warpToZone('wilderness', 'fall_creek_falls'); } catch (e) { info.warpThrew = true; }
              }
              if (info.hasFF) {
                try { d.setFastForward(2880); } catch (e) { info.ffThrew = true; }
              }
              return { ok: true, info };
            }"""
        )
        self.assertTrue(result["ok"], "Debug bridge itself must still exist read-only")
        s1 = get_snapshot(page)["state"]
        self.assertEqual(s1["district"], before_district, "warpToZone must NOT work without ?debug=1")
        self.assertEqual(s1["day"], before_day, "setFastForward must NOT work without ?debug=1")
