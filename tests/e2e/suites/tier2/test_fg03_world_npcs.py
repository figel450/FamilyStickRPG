"""Tier 2 FG-03 Boundaries: Locked Zones, Hitbox Separation, Interact Spam, Church Stack, Follower (T2-WORLD-01..05)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    get_dialog_overlay,
    get_drawer_panel,
    hold_move,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG03WorldNPCBoundaries(E2ETestCase):
    def test_T2_WORLD_01_fast_travel_locked_or_invalid_zone(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=221&debug=1")
        s0 = start_sibling(page, "asher")["state"]
        before_district = s0["district"]
        page.evaluate(
            """() => {
              try { window.__FAMILY_RPG_DEBUG__.warpToZone('bogus_district', 'nowhere'); } catch (_e) {}
            }"""
        )
        s1 = get_snapshot(page)["state"]
        self.assertEqual(s1["district"], before_district, "Invalid warp target must not corrupt state.district")
        open_drawer(page, "map")
        self.assertRegex(get_drawer_panel(page, "map").inner_text(), re.compile(r"home|downtown|sports|wilderness", re.I))

    def test_T2_WORLD_02_npc_vs_zone_hitboxes_never_occlude(self) -> None:
        # Bugs #3 & #4: Dad inside GP Center and Mom not occluding Treehouse.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=222&debug=1")
        start_sibling(page, "asher")

        debug_warp(page, "home", "treehouse")
        for key in (None, "a", "d"):
            if key:
                debug_warp(page, "home", "treehouse")
                hold_move(page, key, 100)
            interact(page)
            t_txt = get_dialog_overlay(page).inner_text()
            self.assertRegex(t_txt, re.compile(r"treehouse|stage|build", re.I))
            self.assertNotRegex(t_txt, re.compile(r"cuddles with mom", re.I))
            advance_dialog_queue(page, page=page, max_steps=4)

        debug_warp(page, "home", "gp_center")
        for key in (None, "w", "d"):
            if key:
                debug_warp(page, "home", "gp_center")
                hold_move(page, key, 80)
            interact(page)
            d_txt = get_dialog_overlay(page).inner_text()
            self.assertRegex(d_txt, re.compile(r"dad|kyle|gp center|fusion", re.I))
            advance_dialog_queue(page, page=page, max_steps=4)

    def test_T2_WORLD_03_rapid_repeated_interact_spam_no_drift_or_skip(self) -> None:
        # Bug #7 + legacy 4587dd8 fix.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=223&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "mom")
        y0 = float(get_snapshot(page)["state"]["y"])
        for _ in range(10):
            page.keyboard.press("e")
            page.wait_for_timeout(25)
        advance_dialog_queue(page, page=page, max_steps=12)
        y1 = float(get_snapshot(page)["state"]["y"])
        self.assertAlmostEqual(y0, y1, delta=0.5, msg="Repeated E spam must never shift player y position")

    def test_T2_WORLD_04_church_global_event_stacking_positive_energy_label(self) -> None:
        # Bug #15: Church friend bonus must stack with global gag event & print positive energy value.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=224&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "grace_marietta")
        interact(page)
        txt = get_dialog_overlay(page).inner_text()
        self.assertNotRegex(txt, re.compile(r"used\s*-\d+\s*energy", re.I))
        self.assertRegex(txt, re.compile(r"david|will|joey|brian|church", re.I))
        friend_btn = locate_first(
            page,
            [("role:button:friend", lambda t: t.get_by_role("button", name=re.compile(r"david|will|joey|brian|hang|sleepover", re.I)))],
            "Church friend option",
        )
        friend_btn.click()
        page.wait_for_timeout(120)
        if get_snapshot(page)["activeDialog"] is not None:
            res_txt = get_dialog_overlay(page).inner_text()
            self.assertNotRegex(res_txt, re.compile(r"used\s*-\d+\s*energy", re.I))
        advance_dialog_queue(page, page=page, max_steps=5)
        self.assertGreaterEqual(float(get_snapshot(page)["state"]["energy"]), 0.0)

    def test_T2_WORLD_05_district_transition_preserves_companion_validity(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=225&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "taj_house")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=6, prefer_option=0)
        comp_before = get_snapshot(page)["state"]["companion"]

        debug_warp(page, "downtown", "arcade")
        st_after = get_snapshot(page)["state"]
        self.assertEqual(st_after["district"], "downtown")
        self.assertEqual(st_after["companion"], comp_before)
