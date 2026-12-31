"""Tier 2 FG-08 Boundaries: BurgerPallooza, Milk Check, Slurpee, Circuit, 911 & Retro Doom Memory (T2-MGNF-01..06)."""

from __future__ import annotations

import re

from helpers.actions import debug_warp, get_dialog_overlay, get_overlay_panel, interact, locate_first, start_sibling
from helpers.assertions import assert_single_raf_loop, install_raf_probe
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG08MinigamesNewBoundaries(E2ETestCase):
    def test_T2_MGNF_01_burgerpallooza_invalid_and_duplicate_rating(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=271&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)
        bal0 = int(get_snapshot(page)["shaniCoins"]["balance"])
        rate_btn = locate_first(
            page,
            [("role:button:rate5", lambda t: t.get_by_role("button", name=re.compile(r"5|awesome\s*sauce|wendy", re.I)))],
            "BurgerPallooza 5-Awesome-sauce button",
        )
        rate_btn.click()
        bal1 = int(get_snapshot(page)["shaniCoins"]["balance"])
        count1 = len(get_snapshot(page)["state"]["foodRatings"])
        if rate_btn.is_visible() and rate_btn.is_enabled():
            rate_btn.click()
        count2 = len(get_snapshot(page)["state"]["foodRatings"])
        bal2 = int(get_snapshot(page)["shaniCoins"]["balance"])
        self.assertEqual(count1, count2, "Re-rating a BurgerPallooza spot must not duplicate entries")
        self.assertEqual(bal1, bal2, "Re-rating must not double-award Shani Coins")
        self.assertGreaterEqual(bal1, bal0)

    def test_T2_MGNF_02_freeze_dried_milk_check_warning(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=272&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "wilderness", "campsite")
        interact(page)
        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"milk|dairy|pad\s*thai", re.I))

    def test_T2_MGNF_03_slurpee_cancel_and_bambu_cancel_preserve_state(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=273&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "slurpee_711")
        dollars_s0 = float(get_snapshot(page)["state"]["dollars"])
        interact(page)
        locate_first(
            page,
            [("role:button:slurpee", lambda t: t.get_by_role("button", name=re.compile(r"slurpee|mix|play|start", re.I)))],
            "Slurpee Mixing launch button",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"], "Slurpee minigame must launch before Escape")
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        self.assertIsNone(get_snapshot(page)["state"]["activeMinigame"])
        self.assertEqual(float(get_snapshot(page)["state"]["dollars"]), dollars_s0)
        self.assertEqual(get_snapshot(page)["screen"], "playing")

        debug_warp(page, "home", "garage")
        dollars_before = float(get_snapshot(page)["state"]["dollars"])
        interact(page)
        locate_first(
            page,
            [("role:button:calibrate", lambda t: t.get_by_role("button", name=re.compile(r"calibrat|print\s*lab|play", re.I)))],
            "Bambu Calibration launch button",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"], "Bambu Calibration must launch before Escape")
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        self.assertIsNone(get_snapshot(page)["state"]["activeMinigame"])
        self.assertEqual(float(get_snapshot(page)["state"]["dollars"]), dollars_before)

    def test_T2_MGNF_04_ellicode_invalid_wire_and_supreme_court_timeout(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=274&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "office")
        interact(page)
        locate_first(
            page,
            [("role:button:circuit", lambda t: t.get_by_role("button", name=re.compile(r"circuit|solder|ellicode", re.I)))],
            "Ellicode Circuit Puzzle button",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"])
        circuit_overlay = get_overlay_panel(page, kind="minigame")
        reset_or_check = circuit_overlay.get_by_role("button", name=re.compile(r"test|check|submit|reset|wire", re.I))
        if reset_or_check.count() > 0:
            reset_or_check.first.click()
            page.wait_for_timeout(100)
        self.assertNotRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"\b(?:NaN|undefined)\b"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)

        debug_warp(page, "home", "supreme_court")
        interact(page)
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(txt, re.compile(r"smug|verdict|objection|court", re.I))
        self.assertNotRegex(txt, re.compile(r"\bNaN\b"))

    def test_T2_MGNF_05_911_rescue_premature_or_missed_tap_no_nan(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=275&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "fire_rescue")
        interact(page)
        tap_btn = locate_first(
            page,
            [("testid:mg-911-tap", lambda t: t.get_by_test_id("mg-911-tap")),
             ("role:button:tap", lambda t: t.get_by_role("button", name=re.compile(r"911|tap|hose", re.I)))],
            "911 tap button",
        )
        tap_btn.click()
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertNotRegex(txt, re.compile(r"\b(?:NaN|Infinity)\b"))

    def test_T2_MGNF_06_retro_doom_repeated_enter_exit_no_raf_or_canvas_leak(self) -> None:
        _, page, _ = self.new_context("desktop")
        install_raf_probe(page)
        self.open_app(page, "?seed=276&debug=1")
        start_sibling(page, "asher")
        initial_canvas_count = page.evaluate("() => document.querySelectorAll('canvas').length")
        debug_warp(page, "downtown", "arcade")

        for _ in range(3):
            interact(page)
            locate_first(
                page,
                [("testid:retro-doom-btn", lambda t: t.get_by_test_id("retro-doom-btn")),
                 ("role:button:doom", lambda t: t.get_by_role("button", name=re.compile(r"retro\s*doom|doom|cabinet", re.I)))],
                "Retro Doom cabinet button",
            ).click()
            page.wait_for_timeout(120)
            locate_first(
                page,
                [("role:button:exit", lambda t: t.get_by_role("button", name=re.compile(r"exit|back|quit|close", re.I)))],
                "Retro Doom exit button",
            ).click()
            page.wait_for_timeout(100)

        assert_single_raf_loop(page, observe_ms=300, max_peak=1)
        canvas_count = page.evaluate("() => document.querySelectorAll('canvas').length")
        self.assertEqual(canvas_count, initial_canvas_count, f"Expected no leaked canvases ({initial_canvas_count}), got {canvas_count}")
