"""Tier 1 FG-05: Playable Siblings, Buffs, Companions & Skill Trees (T1-SIB-01 .. T1-SIB-05)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    earn_dollars_via_home_depot,
    get_dialog_overlay,
    get_drawer_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG05SiblingsSkills(E2ETestCase):
    def test_T1_SIB_01_asher_vs_elliot_distinct_kits_and_perks(self) -> None:
        _, page_a, _ = self.new_context("desktop")
        self.open_app(page_a, "?seed=51&debug=1")
        sa = start_sibling(page_a, "asher")["state"]
        self.assertEqual(sa["character"], "asher")
        debug_warp(page_a, "home", "office")
        interact(page_a)
        self.assertRegex(get_dialog_overlay(page_a).inner_text(), re.compile(r"minecraft", re.I))

        _, page_e, _ = self.new_context("desktop")
        self.open_app(page_e, "?seed=51&debug=1")
        se = start_sibling(page_e, "elliot")["state"]
        self.assertEqual(se["character"], "elliot")
        debug_warp(page_e, "home", "office")
        interact(page_e)
        self.assertRegex(get_dialog_overlay(page_e).inner_text(), re.compile(r"solder|circuit", re.I))

    def test_T1_SIB_02_dumplings_and_bento_timed_buffs_initialized(self) -> None:
        _, page_a, _ = self.new_context("desktop")
        self.open_app(page_a, "?seed=52&debug=1")
        s_a = start_sibling(page_a, "asher")["state"]
        self.assertIn("dumplingTimer", s_a["buffs"])
        self.assertIn("hasBentoBonus", s_a["buffs"])
        self.assertEqual(s_a["buffs"]["dumplingTimer"], 0)
        earn_dollars_via_home_depot(page_a, 150)
        debug_warp(page_a, "downtown", "fugu_express")
        interact(page_a)
        locate_first(
            page_a,
            [("role:button:dumplings", lambda t: t.get_by_role("button", name=re.compile(r"dumpling", re.I)))],
            "Asher Dumplings option",
        ).click()
        advance_dialog_queue(page_a, page=page_a, max_steps=4)
        self.assertGreater(float(get_snapshot(page_a)["state"]["buffs"]["dumplingTimer"]), 0)

        _, page_e, _ = self.new_context("desktop")
        self.open_app(page_e, "?seed=52&debug=1")
        start_sibling(page_e, "elliot")
        earn_dollars_via_home_depot(page_e, 150)
        debug_warp(page_e, "downtown", "fugu_express")
        interact(page_e)
        locate_first(
            page_e,
            [("role:button:bento", lambda t: t.get_by_role("button", name=re.compile(r"bento", re.I)))],
            "Elliot Bento Box option",
        ).click()
        advance_dialog_queue(page_e, page=page_e, max_steps=4)
        self.assertTrue(bool(get_snapshot(page_e)["state"]["buffs"]["hasBentoBonus"]))

    def test_T1_SIB_03_rohan_and_taj_companion_recruitment_multiplier(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=53&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "taj_house")
        interact(page)
        knock = locate_first(
            page,
            [("role:button:knock", lambda t: t.get_by_role("button", name=re.compile(r"knock|hangout|invite|rohan|taj", re.I)))],
            "Taj House recruit option",
        )
        knock.click()
        advance_dialog_queue(page, page=page, max_steps=6)
        st = get_snapshot(page)["state"]
        self.assertIsNotNone(st["companion"], "Recruiting Rohan or Taj must populate state.companion")
        self.assertRegex(str(st["companion"]), re.compile(r"rohan|taj", re.I))

    def test_T1_SIB_04_three_skill_trees_twenty_four_plus_perks(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=54")
        start_sibling(page, "elliot")
        open_drawer(page, "skills")

        txt = get_drawer_panel(page, "skills").inner_text()
        for branch in ("Maker", "Athletics", "Comedy"):
            self.assertRegex(txt, re.compile(branch, re.I), f"Missing skill branch {branch}")

        perk_count = page.evaluate(
            """() => document.querySelectorAll('[data-testid^="skill-perk-"], [data-skill-id], .skill-node').length"""
        )
        self.assertGreaterEqual(perk_count, 24, f"Expected >= 24 skill perks, found {perk_count}")

    def test_T1_SIB_05_unlocking_skill_perk_spends_points(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=55&debug=1")
        start_sibling(page, "asher")
        # Earn at least 1 skillPoint via Office XP activities if starting at 0.
        if int(get_snapshot(page)["state"]["skillPoints"]) < 1:
            debug_warp(page, "home", "office")
            for _ in range(6):
                if int(get_snapshot(page)["state"]["skillPoints"]) >= 1:
                    break
                interact(page)
                locate_first(
                    page,
                    [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|solder|study|code|circuit", re.I)))],
                    "Office XP-earning action",
                ).click()
                advance_dialog_queue(page, page=page, max_steps=6)

        open_drawer(page, "skills")
        s0 = get_snapshot(page)["state"]
        unlocked_before = list(s0["unlockedSkills"])
        sp_before = int(s0["skillPoints"])
        self.assertGreater(sp_before, 0, "Expected skillPoints >= 1 after Office XP activities")

        perk_btn = locate_first(
            page,
            [
                ("testid:skill-perk-tier1", lambda t: t.locator('[data-testid^="skill-perk-"] button, [data-testid^="skill-perk-"]')),
                ("role:button:unlock", lambda t: t.get_by_role("button", name=re.compile(r"unlock|learn", re.I))),
            ],
            "Tier-1 skill unlock button",
        )
        perk_btn.click()
        s1 = get_snapshot(page)["state"]
        self.assertEqual(int(s1["skillPoints"]), sp_before - 1)
        self.assertEqual(len(s1["unlockedSkills"]), len(unlocked_before) + 1)
