"""Tier 1 FG-04: Economy, Home Depot, Fugu Express, Bambu 3D Prints & Treehouse (T1-ECON-01 .. T1-ECON-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    complete_home_depot_shift,
    debug_warp,
    get_dialog_overlay,
    interact,
    locate_first,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG04EconomyCraft(E2ETestCase):
    def test_T1_ECON_01_home_depot_cart_store_purchase(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=41&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "home_depot")
        interact(page)

        store_txt = get_dialog_overlay(page).inner_text()
        for item in ("Nails", "Screws", "Lumber"):
            self.assertRegex(store_txt, re.compile(item, re.I))

        before = get_snapshot(page)["state"]
        add_btn = locate_first(
            page,
            [
                ("role:button:add-nails", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:remove|minus|drop|\s-\s|^-\s*)).*(?:(?:\+|\badd\b|\bbuy\b|\bmore\b).*nails|nails.*\+)", re.I))),
                ("role:button:nails-non-decrement", lambda t: t.get_by_role("button", name=re.compile(r"^(?!.*(?:-|remove|minus|drop)).*nails", re.I))),
            ],
            "Add Nails cart button",
        )
        add_btn.click()
        buy_btn = locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|purchase|confirm", re.I)))],
            "Home Depot checkout button",
        )
        buy_btn.click()
        advance_dialog_queue(page, page=page, max_steps=5)
        after = get_snapshot(page)["state"]
        self.assertLess(float(after["dollars"]), float(before["dollars"]))
        self.assertNotEqual(before["inventory"], after["inventory"])

    def test_T1_ECON_02_restored_home_depot_work_shift(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=42&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "home_depot")
        before = get_snapshot(page)["state"]
        interact(page)

        shift_btn = locate_first(
            page,
            [("role:button:shift", lambda t: t.get_by_role("button", name=re.compile(r"work.*shift|shift", re.I)))],
            "Home Depot Work Shift button",
        )
        shift_btn.click()
        after = complete_home_depot_shift(page)["state"]
        self.assertGreater(float(after["dollars"]), float(before["dollars"]))
        self.assertEqual(get_snapshot(page)["screen"], "playing")

    def test_T1_ECON_03_bambu_lab_ten_family_prints_catalog(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=43&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "garage")
        interact(page)

        dlg = get_dialog_overlay(page)
        txt = dlg.inner_text()
        self.assertRegex(txt, re.compile(r"x1c|bambu", re.I))
        self.assertRegex(txt, re.compile(r"a1\s*mini", re.I))
        required_prints = (
            r"airless\s*basketball",
            r"3d\s*(?:printed\s*)?shoes",
            r"dog\s*toy",
            r"treehouse.*clip|cable\s*clip",
            r"neptune",
            r"airless\s*tennis",
            r"amulet",
            r"ams\s*riser",
            r"robot\s*head",
        )
        for pat in required_prints:
            self.assertRegex(txt, re.compile(pat, re.I), f"Missing Bambu print matching /{pat}/")
        print_entries = dlg.locator('[data-testid^="print-"], [data-print-id], .print-card').count()
        if print_entries == 0:
            # Count distinct print-action buttons inside the catalog dialog (excluding Close/Cancel).
            print_entries = dlg.evaluate(
                """(el) => Array.from(el.querySelectorAll('button, li'))
                  .map((n) => (n.textContent || '').trim())
                  .filter((t) => t.length > 0 && !/^(close|cancel|back|exit|ok)$/i.test(t)).length"""
            )
        self.assertGreaterEqual(print_entries, 10, f"Expected >= 10 Bambu 3D print entries, found {print_entries}")

    def test_T1_ECON_04_fall_creek_freeze_dried_supply_shop(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=44&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "wilderness", "campsite")
        interact(page)

        txt = get_dialog_overlay(page).inner_text()
        for pat in (
            r"spaghetti",
            r"alfredo",
            r"salt\s*(&|and)\s*pepper",
            r"tikka\s*masala",
            r"4\.9",
            r"beef\s*stew",
            r"fried\s*rice",
            r"rice\s*(&|and)\s*chicken",
            r"mango\s*sticky\s*rice",
            r"not\s*a\s*treat",
            r"milk",
        ):
            self.assertRegex(txt, re.compile(pat, re.I), f"Missing Freeze-Dried lore /{pat}/")

    def test_T1_ECON_05_fugu_express_menu_and_mystery_roll(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=45&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "downtown", "fugu_express")
        interact(page)

        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"cheddar.*onion|onion.*cheddar", re.I))
        self.assertRegex(txt, re.compile(r"california\s*roll", re.I))
        self.assertRegex(txt, re.compile(r"dumpling", re.I))
        mystery_btn = locate_first(
            page,
            [("role:button:mystery-roll", lambda t: t.get_by_role("button", name=re.compile(r"mystery\s*roll", re.I)))],
            "Fugu Express Mystery Roll option",
        )
        mystery_btn.click()
        active_dlg = get_snapshot(page).get("activeDialog")
        self.assertIsNotNone(active_dlg, "Mystery Roll outcome dialog must appear immediately")
        self.assertTrue(str(active_dlg["id"]).startswith("fugu_mystery_"), f"Expected Mystery Roll outcome dialog, got {active_dlg['id']}")
        result_txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(result_txt, re.compile(r"jackpot|oh no!|hidden cheddar", re.I))

    def test_T1_ECON_06_treehouse_ten_stage_progression(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=46&debug=1")
        start_sibling(page, "asher")
        # Fund & buy starter Home Depot materials so Build strictly advances stage 0 -> 1+.
        debug_warp(page, "downtown", "home_depot")
        interact(page)
        locate_first(
            page,
            [("role:button:shift", lambda t: t.get_by_role("button", name=re.compile(r"work.*shift|shift", re.I)))],
            "Home Depot Work Shift button",
        ).click()
        complete_home_depot_shift(page)
        interact(page)
        for mat_pat, qty in ((r"nails", 2), (r"screws", 2), (r"lumber", 1)):
            mat_btn = locate_first(
                page,
                [
                    ("role:button:add-mat", lambda t, p=mat_pat: t.get_by_role("button", name=re.compile(rf"^(?!.*(?:remove|minus|drop|\s-\s|^-\s*)).*(?:(?:\+|\badd\b|\bbuy\b|\bmore\b).*{p}|{p}.*\+)", re.I))),
                    ("role:button:mat-non-decrement", lambda t, p=mat_pat: t.get_by_role("button", name=re.compile(rf"^(?!.*(?:-|remove|minus|drop)).*{p}", re.I))),
                ],
                f"Home Depot {mat_pat} button",
            )
            for _ in range(qty):
                mat_btn.click()
        locate_first(
            page,
            [("role:button:checkout", lambda t: t.get_by_role("button", name=re.compile(r"buy|checkout|purchase|confirm", re.I)))],
            "Home Depot checkout button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=5)

        debug_warp(page, "home", "treehouse")
        before = get_snapshot(page)["state"]
        interact(page)

        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"build:\s*\d+/10|stage\s*\d+\s*/\s*10", re.I))
        self.assertRegex(txt, re.compile(r"couch", re.I))
        self.assertRegex(txt, re.compile(r"tv", re.I))
        self.assertRegex(txt, re.compile(r"led", re.I))

        build_btn = locate_first(
            page,
            [("role:button:build", lambda t: t.get_by_role("button", name=re.compile(r"build|upgrade", re.I)))],
            "Treehouse Build stage button",
        )
        build_btn.click()
        advance_dialog_queue(page, page=page, max_steps=4)
        after = get_snapshot(page)["state"]
        self.assertGreater(int(after["treehouse"]["stage"]), int(before["treehouse"]["stage"]))
