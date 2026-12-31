"""Tier 2 FG-07 Boundaries: Basketball Reset, Dog Chase Bounds/Shoes/Touch, Math Race, Quit (T2-MGCL-01..06)."""

from __future__ import annotations

import re

from helpers.actions import debug_warp, get_dialog_overlay, get_overlay_panel, interact, locate_first, start_sibling, tap_touch_control
from helpers.assertions import assert_canvas_non_blank, assert_dpr_aspect_ratio
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG07MinigamesClassicBoundaries(E2ETestCase):
    def test_T2_MGCL_01_basketball_round2_reset_and_post_shot_spam(self) -> None:
        # Bug #14: spamming Space during post-shot cooldown must not auto-fire Round 2 frame 1.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=261&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "sports", "sports_complex")
        interact(page)
        locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball button",
        ).click()
        mg0 = get_snapshot(page)["state"]["activeMinigame"]
        self.assertIsNotNone(mg0)
        page.keyboard.press("Space")
        for _ in range(5):
            page.keyboard.press("Space")
            page.wait_for_timeout(40)
        page.wait_for_timeout(120)
        snap_after = get_snapshot(page)
        self.assertEqual(snap_after["screen"], "playing")
        mg1 = snap_after["state"]["activeMinigame"]
        if isinstance(mg0, dict) and isinstance(mg1, dict):
            shots0 = int(mg0.get("shotsTaken", mg0.get("shots", 0)) or 0)
            shots1 = int(mg1.get("shotsTaken", mg1.get("shots", 0)) or 0)
            self.assertLessEqual(shots1 - shots0, 1, f"Post-shot Space spam auto-fired extra Round 2 shot: {shots0} -> {shots1}")

    def test_T2_MGCL_02_dog_chase_bounds_beignet_clamp_and_cooldown(self) -> None:
        # Bug #12: energy clamps >= 0 on Beignet hit; obstacles inside canvas width.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=262&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "dog_chase_demo")
        interact(page)
        if get_snapshot(page)["state"]["activeMinigame"] is None:
            locate_first(
                page,
                [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))],
                "Dog Chase start button",
            ).click()
        metrics = assert_dpr_aspect_ratio(page, max_distortion=0.02)
        assert_canvas_non_blank(page)
        page.wait_for_timeout(600)
        st = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(st["energy"]), 0.0, "Dog hit must clamp energy >= 0")
        mg = st["activeMinigame"]
        if isinstance(mg, dict) and "obstacleX" in mg:
            self.assertLessEqual(float(mg["obstacleX"]), float(metrics["rectWidth"]) + 50.0)
        if isinstance(mg, dict) and "cooldown" in mg:
            self.assertGreaterEqual(float(mg["cooldown"]), 0.0)

    def test_T2_MGCL_03_dog_chase_touch_mode_omits_press_space(self) -> None:
        # Bug #12: touch mode prompt must NOT tell player "Press SPACE".
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=263&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "dog_chase_demo")
        interact(page)
        if get_snapshot(page)["state"]["activeMinigame"] is None:
            locate_first(
                page,
                [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))],
                "Dog Chase start button (mobile)",
            ).click()
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertNotRegex(txt, re.compile(r"press\s+space", re.I), "Mobile touch prompt must not say 'Press SPACE'")
        tap_touch_control(page, "action", hold_ms=100)
        st_after = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(st_after["energy"]), 0.0)
        if "3d" in str(st_after.get("inventory", "")).lower() and "shoes" in str(st_after.get("inventory", "")).lower():
            self.assertRegex(txt, re.compile(r"3d\s*shoes|jump", re.I))

    def test_T2_MGCL_04_target_math_wrong_answer_and_timeout_no_race(self) -> None:
        # Bug #8: wrong answer exits cleanly without stale dialog overwrites.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=264&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "sope_creek")
        interact(page)
        locate_first(
            get_dialog_overlay(page),
            [("role:button:target-exam", lambda t: t.get_by_role("button", name=re.compile(r"target\s*exam", re.I)))],
            "Target Exam button",
        ).click()
        inp = locate_first(
            page,
            [("role:textbox", lambda t: t.get_by_role("textbox")),
             ("css:input", lambda t: t.locator("input[type='number'], input[type='text']"))],
            "Target Math input",
        )
        inp.fill("999999")
        page.keyboard.press("Enter")
        page.wait_for_timeout(250)
        overlay = get_overlay_panel(page, kind="minigame") if get_snapshot(page)["state"]["activeMinigame"] is not None else get_overlay_panel(page, kind="dialog")
        self.assertRegex(overlay.inner_text(), re.compile(r"wrong|miss|incorrect|try again|fail|time'?s?\s*up|expired", re.I))
        # Complete remaining 2 exam questions with wrong answers and confirm clean exit without timeout race
        for _ in range(2):
            page.wait_for_timeout(850)
            if get_snapshot(page)["state"]["activeMinigame"] is None:
                break
            inp.fill("999999")
            page.keyboard.press("Enter")
        page.wait_for_timeout(1100)
        after_wait = get_snapshot(page)
        self.assertIsNone(after_wait["state"]["activeMinigame"], "Target Math must exit cleanly without timeout race")

    def test_T2_MGCL_05_minigame_escape_abort_restores_overworld(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=265&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "sports", "sports_complex")
        interact(page)
        locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball button",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"])
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        self.assertIsNone(get_snapshot(page)["state"]["activeMinigame"])
        self.assertEqual(get_snapshot(page)["screen"], "playing")

    def test_T2_MGCL_06_rapid_double_launch_no_stacked_overlays(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=266&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "sports", "sports_complex")
        interact(page)
        btn = locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball button",
        )
        btn.dblclick()
        page.wait_for_timeout(150)
        overlay_count = page.evaluate("() => document.querySelectorAll('[data-testid=\"minigame-overlay\"], .minigame-overlay').length")
        self.assertLessEqual(overlay_count, 1, "Must never stack multiple minigame overlays simultaneously")
