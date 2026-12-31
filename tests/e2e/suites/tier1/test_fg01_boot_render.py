"""Tier 1 FG-01: App Shell, Boot, Canvas DPR & Rendering (T1-BOOT-01 .. T1-BOOT-05)."""

from __future__ import annotations

import re

from helpers.actions import locate_first, start_sibling
from helpers.assertions import (
    assert_canvas_frames_differ,
    assert_canvas_non_blank,
    assert_dpr_aspect_ratio,
    assert_no_hollow_unicode_glyphs,
    assert_single_raf_loop,
    install_raf_probe,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG01BootRender(E2ETestCase):
    def test_T1_BOOT_01_title_screen_and_sibling_selector(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=42")

        heading = locate_first(
            page,
            [
                ("role:heading", lambda t: t.get_by_role("heading", name=re.compile(r"family stick rpg|treehouse legends", re.I))),
                ("text:title", lambda t: t.get_by_text(re.compile(r"family stick rpg|treehouse legends", re.I))),
            ],
            "title screen heading",
        )
        self.assertTrue(heading.is_visible())

        locate_first(
            page,
            [
                ("testid:start-asher", lambda t: t.get_by_test_id("start-asher")),
                ("role:button:asher", lambda t: t.get_by_role("button", name=re.compile(r"asher", re.I))),
            ],
            "Asher start button",
        )
        locate_first(
            page,
            [
                ("testid:start-elliot", lambda t: t.get_by_test_id("start-elliot")),
                ("role:button:elliot", lambda t: t.get_by_role("button", name=re.compile(r"elliot", re.I))),
            ],
            "Elliot start button",
        )
        locate_first(
            page,
            [
                ("testid:btn-settings", lambda t: t.get_by_test_id("btn-settings")),
                ("role:button:settings", lambda t: t.get_by_role("button", name=re.compile(r"setting|option|audio", re.I))),
            ],
            "Settings button on title screen",
        )
        locate_first(
            page,
            [
                ("testid:btn-saves", lambda t: t.get_by_test_id("btn-saves")),
                ("role:button:saves", lambda t: t.get_by_role("button", name=re.compile(r"save|load|slot|continue", re.I))),
            ],
            "Saves/Load button on title screen",
        )

        snap = get_snapshot(page)
        self.assertEqual(snap["screen"], "title", "Gameplay must not auto-start before sibling selection")

    def test_T1_BOOT_02_clean_single_loop_start_asher(self) -> None:
        _, page, _ = self.new_context("desktop")
        install_raf_probe(page)
        self.open_app(page, "?seed=101")

        snap = start_sibling(page, "asher")
        self.assertEqual(snap["screen"], "playing")
        self.assertEqual(snap["state"]["character"], "asher")
        assert_single_raf_loop(page, observe_ms=350, max_peak=1)
        stats = assert_canvas_non_blank(page, min_non_uniform_ratio=0.08)
        self.assertGreater(stats["nonUniformRatio"], 0.08)

    def test_T1_BOOT_03_dpr_canvas_sizing_and_aspect_ratio_desktop(self) -> None:
        _, page, _ = self.new_context("desktop", dpr=1)
        self.open_app(page, "?seed=7")
        start_sibling(page, "asher")

        metrics = assert_dpr_aspect_ratio(page, max_distortion=0.02)
        self.assertGreater(metrics["width"], 0)
        self.assertGreater(metrics["height"], 0)
        frame_a = page.screenshot()
        page.keyboard.down("d")
        page.wait_for_timeout(260)
        page.keyboard.up("d")
        page.wait_for_timeout(80)
        frame_b = page.screenshot()
        diff_ratio = assert_canvas_frames_differ(frame_a, frame_b, min_diff_ratio=0.002)
        self.assertGreater(diff_ratio, 0.002)

    def test_T1_BOOT_04_articulated_sibling_rendering_differs(self) -> None:
        _, page_a, _ = self.new_context("desktop")
        self.open_app(page_a, "?seed=55")
        start_sibling(page_a, "asher")
        page_a.wait_for_timeout(200)
        canvas_a = locate_first(
            page_a,
            [("testid:game-canvas", lambda t: t.get_by_test_id("game-canvas")), ("css:canvas", lambda t: t.locator("canvas"))],
            "game canvas (Asher)",
        ).screenshot()

        _, page_e, _ = self.new_context("desktop")
        self.open_app(page_e, "?seed=55")
        start_sibling(page_e, "elliot")
        page_e.wait_for_timeout(200)
        canvas_e = locate_first(
            page_e,
            [("testid:game-canvas", lambda t: t.get_by_test_id("game-canvas")), ("css:canvas", lambda t: t.locator("canvas"))],
            "game canvas (Elliot)",
        ).screenshot()

        assert_canvas_non_blank(page_a)
        assert_canvas_non_blank(page_e)
        diff = assert_canvas_frames_differ(canvas_a, canvas_e, min_diff_ratio=0.003)
        self.assertGreater(diff, 0.003)

    def test_T1_BOOT_05_vector_icons_and_zero_hollow_unicode_glyphs(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=9")
        assert_no_hollow_unicode_glyphs(page)
        start_sibling(page, "elliot")
        page.wait_for_timeout(150)
        assert_no_hollow_unicode_glyphs(page)
        vector_count = page.evaluate(
            "() => document.querySelectorAll('svg, canvas').length"
        )
        self.assertGreaterEqual(vector_count, 2, "Expected inline SVG vector icons plus game canvas")
