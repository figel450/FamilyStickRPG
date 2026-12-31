"""Tier 1 FG-08: New Family Minigames & Retro Doom Easter Egg (T1-MGNF-01 .. T1-MGNF-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    debug_warp,
    get_dialog_overlay,
    get_overlay_panel,
    interact,
    locate_first,
    start_sibling,
)
from helpers.assertions import assert_canvas_non_blank
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG08MinigamesNew(E2ETestCase):
    def test_T1_MGNF_01_burgerpallooza_rating_tour_and_skip_zucchini(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=81&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)

        overlay = get_dialog_overlay(page)
        txt = overlay.inner_text()
        for pat in (
            r"wendy",
            r"chick-fil-a|chick fil a",
            r"limerick",
            r"moxie",
            r"freddy",
            r"cookout",
            r"hardee",
            r"awesome\s*sauce",
            r"skip\s*the\s*zucchini",
            r"doritos\s*walkin",
            r"skinny\s*fries",
            r"adult\s*size",
        ):
            self.assertRegex(txt, re.compile(pat, re.I), f"Missing BurgerPallooza lore /{pat}/")
        spot_count = overlay.locator('[data-testid^="burger-spot-"], [data-spot-id], .burger-spot').count()
        if spot_count == 0:
            spot_count = overlay.evaluate(
                """(el) => Array.from(el.querySelectorAll('button, li'))
                  .map((n) => (n.textContent || '').trim())
                  .filter((t) => t.length > 0 && !/^(close|cancel|back|exit|ok)$/i.test(t)).length"""
            )
        self.assertGreaterEqual(spot_count, 10, f"Expected >= 10 BurgerPallooza spots, found {spot_count}")

        bluff = locate_first(
            page,
            [("role:button:skip-zucchini", lambda t: t.get_by_role("button", name=re.compile(r"skip.*zucchini|moxie", re.I)))],
            "Skip the Zucchini bluff button",
        )
        bluff.click()
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"zucchini|bluff|score|rating|awesome", re.I))

    def test_T1_MGNF_02_freeze_dried_camp_packing_lore(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=82&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "wilderness", "campsite")
        interact(page)

        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"alfredo", re.I))
        self.assertRegex(txt, re.compile(r"salt.*pepper", re.I))
        self.assertRegex(txt, re.compile(r"tikka\s*masala", re.I))
        self.assertRegex(txt, re.compile(r"4\.9", re.I))
        self.assertRegex(txt, re.compile(r"mango\s*sticky\s*rice", re.I))
        self.assertRegex(txt, re.compile(r"not\s*a\s*treat", re.I))

    def test_T1_MGNF_03_slurpee_roadtrip_and_bambu_calibration(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=83&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "slurpee_711")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"slurpee|7/11|mix|flavor", re.I))

        debug_warp(page, "home", "garage")
        interact(page)
        cal_btn = locate_first(
            page,
            [("role:button:calibrate", lambda t: t.get_by_role("button", name=re.compile(r"calibrat|print\s*lab|print", re.I)))],
            "Bambu 3D Print Calibration launch button",
        )
        cal_btn.click()
        assert_canvas_non_blank(page)
        self.assertRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"calibrat|align|layer|bed|bambu|nozzle", re.I))

    def test_T1_MGNF_04_ellicode_circuit_and_sibling_supreme_court(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=84&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "office")
        interact(page)
        locate_first(
            page,
            [("role:button:circuit", lambda t: t.get_by_role("button", name=re.compile(r"circuit|solder|ellicode", re.I)))],
            "Ellicode Circuit Puzzle button",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"])

        debug_warp(page, "home", "supreme_court")
        interact(page)
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        for pat in (
            r"smug",
            r"because\s*i\s*said\s*so|wig",
            r"too\s*young|propeller",
            r"logic-?saurus|ancient\s*one",
        ):
            self.assertRegex(txt, re.compile(pat, re.I), f"Missing Supreme Court archetype /{pat}/")

    def test_T1_MGNF_05_911_tap_tap_tap_and_fireman_rescue(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=85&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "fire_rescue")
        interact(page)

        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(txt, re.compile(r"911|tap", re.I))
        tap_btn = locate_first(
            page,
            [
                ("testid:mg-911-tap", lambda t: t.get_by_test_id("mg-911-tap")),
                ("role:button:tap", lambda t: t.get_by_role("button", name=re.compile(r"911|tap|hose|spray", re.I))),
            ],
            "911 tap-tap-tap / hose button",
        )
        for _ in range(3):
            tap_btn.click()
            page.wait_for_timeout(120)
        after_txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(after_txt, re.compile(r"weeee|siren|fire|hose|yay|rescue|extinguish", re.I))

    def test_T1_MGNF_06_park_games_and_secret_retro_doom_cabinet(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=86&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "sports", "braves_diamond")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"braves|bat|swing", re.I))

        debug_warp(page, "downtown", "arcade")
        interact(page)
        doom_btn = locate_first(
            page,
            [
                ("testid:retro-doom-btn", lambda t: t.get_by_test_id("retro-doom-btn")),
                ("role:button:doom", lambda t: t.get_by_role("button", name=re.compile(r"retro\s*doom|doom|cabinet", re.I))),
            ],
            "Secret Retro Doom arcade cabinet button",
        )
        doom_btn.click()
        assert_canvas_non_blank(page)
        exit_btn = locate_first(
            page,
            [("role:button:exit", lambda t: t.get_by_role("button", name=re.compile(r"exit|back|quit|close", re.I)))],
            "Retro Doom exit button",
        )
        exit_btn.click()
        self.assertEqual(get_snapshot(page)["screen"], "playing")
