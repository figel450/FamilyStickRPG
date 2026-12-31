"""Tier 2 FG-04 Boundaries: Home Depot, Fugu, Bambu, Treehouse & Freeze-Dried (T2-ECON-01..06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    get_dialog_overlay,
    interact,
    locate_first,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG04EconomyCraftBoundaries(E2ETestCase):
    def test_T2_ECON_01_home_depot_zero_or_excess_quantity_rejected(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=231&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "home_depot")
        interact(page)
        before = get_snapshot(page)["state"]

        dlg = get_dialog_overlay(page)
        qty_inputs = dlg.locator("input[type='number']")
        if qty_inputs.count() > 0:
            qty_inputs.first.fill("-5")
        else:
            minus_btn = dlg.get_by_role("button", name=re.compile(r"^-$|-\s*nails|remove", re.I))
            if minus_btn.count() > 0 and minus_btn.first.is_enabled():
                minus_btn.first.click()
        buy_btn = locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|confirm", re.I)))],
            "Home Depot checkout button with empty/negative cart",
        )
        if buy_btn.is_enabled():
            buy_btn.click()
        after = get_snapshot(page)["state"]
        self.assertEqual(float(after["dollars"]), float(before["dollars"]))
        self.assertEqual(after["inventory"], before["inventory"])

    def test_T2_ECON_02_home_depot_too_expensive_keeps_store_open(self) -> None:
        # Bug #7 keepOpen regression: dismissing "Too Expensive" must keep store usable.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=232&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "home_depot")
        interact(page)
        lumber_btn = locate_first(
            page,
            [
                ("role:button:add-lumber", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:remove|minus|drop|\s-\s|^-\s*)).*(?:(?:\+|\badd\b|\bbuy\b|\bmore\b).*lumber|lumber.*\+)", re.I))),
                ("role:button:lumber-non-decrement", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:-|remove|minus|drop)).*lumber", re.I))),
            ],
            "Add Lumber button",
        )
        for _ in range(25):
            lumber_btn.click()
        buy_btn = locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|confirm", re.I)))],
            "Checkout button",
        )
        self.assertTrue(buy_btn.is_enabled(), "Checkout button must be clickable to trigger Too Expensive validation")
        buy_btn.click()
        page.wait_for_timeout(120)
        err_txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(err_txt, re.compile(r"not enough|can'?t afford|too expensive|insufficient", re.I))
        # Dismiss the error alert and verify Home Depot store controls stay open & clickable!
        page.keyboard.press("Enter")
        page.wait_for_timeout(120)
        store_dlg = get_dialog_overlay(page)
        store_txt = store_dlg.inner_text()
        for item in ("Nails", "Screws", "Lumber"):
            self.assertRegex(store_txt, re.compile(item, re.I), f"Home Depot must stay open showing {item} after dismissing error")

    def test_T2_ECON_03_fugu_mystery_roll_negative_clamps_energy(self) -> None:
        for seed in (233, 2331, 2332):
            _, page, _ = self.new_context("desktop")
            self.open_app(page, f"?seed={seed}&debug=1")
            start_sibling(page, "asher")
            debug_warp(page, "downtown", "fugu_express")
            interact(page)
            locate_first(
                page,
                [("role:button:mystery-roll", lambda t: t.get_by_role("button", name=re.compile(r"mystery\s*roll", re.I)))],
                "Mystery Roll option",
            ).click()
            advance_dialog_queue(page, page=page, max_steps=4)
            st = get_snapshot(page)["state"]
            self.assertGreaterEqual(float(st["energy"]), 0.0, "Energy must clamp >= 0 on bad Mystery Roll")
            self.assertGreaterEqual(float(st["dollars"]), 0.0)

    def test_T2_ECON_04_bambu_duplicate_craft_and_calibration_retry(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=234&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "garage")
        before = get_snapshot(page)["state"]
        interact(page)
        txt = get_dialog_overlay(page).inner_text()
        self.assertNotRegex(txt, re.compile(r"30%\s*chance\s*to\s*lose\s*\$300", re.I))
        self.assertRegex(txt, re.compile(r"calibrat|print|retry|skill", re.I))
        cal_btn = locate_first(
            page,
            [("role:button:calibrate", lambda t: t.get_by_role("button", name=re.compile(r"calibrat|print\s*lab|retry", re.I)))],
            "Bambu calibration button",
        )
        cal_btn.click()
        page.wait_for_timeout(120)
        after = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(after["dollars"]), float(before["dollars"]) - 299.0, "No cruel $300 random cash burn allowed")
        page.keyboard.press("Escape")
        page.wait_for_timeout(100)
        self.assertEqual(get_snapshot(page)["screen"], "playing")

    def test_T2_ECON_05_treehouse_build_missing_materials_blocks_premature_win(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=235&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "treehouse")
        interact(page)
        before_stage = int(get_snapshot(page)["state"]["treehouse"]["stage"])
        couch_btn = locate_first(
            page,
            [("role:button:couch", lambda t: t.get_by_role("button", name=re.compile(r"couch", re.I)))],
            "Treehouse Couch milestone button",
        )
        if couch_btn.is_enabled():
            couch_btn.click()
            advance_dialog_queue(page, page=page, max_steps=3)
        after = get_snapshot(page)["state"]
        th = after["treehouse"]
        self.assertEqual(int(th["stage"]), before_stage)
        self.assertFalse(bool(th.get("hasCouch", False)))
        self.assertFalse(bool(th.get("hasTV", th.get("hasTv", False))))
        self.assertFalse(bool(th.get("hasLEDs", th.get("hasLeds", False))))

    def test_T2_ECON_06_freeze_dried_mango_sticky_rice_prank_safe(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=236&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "wilderness", "campsite")
        interact(page)
        mango_btn = locate_first(
            page,
            [("role:button:mango", lambda t: t.get_by_role("button", name=re.compile(r"mango\s*sticky\s*rice", re.I)))],
            "Mango Sticky Rice item button",
        )
        mango_btn.click()
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"not\s*a\s*treat", re.I))
        st = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(st["fun"]), -100.0)
