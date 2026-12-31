"""Tier 2 FG-05 Boundaries: Sibling Separation, Bento Sleep Reset, Buff Expiry, Skill Lock, Level Cap (T2-SIB-01..05)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_fast_forward,
    debug_warp,
    earn_dollars_via_home_depot,
    get_dialog_overlay,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG05SiblingsSkillsBoundaries(E2ETestCase):
    def test_T2_SIB_01_sibling_exclusive_perk_separation(self) -> None:
        _, page_a, _ = self.new_context("desktop")
        self.open_app(page_a, "?seed=241&debug=1")
        start_sibling(page_a, "asher")
        debug_warp(page_a, "downtown", "fugu_express")
        interact(page_a)
        dlg_a = get_dialog_overlay(page_a)
        a_txt = dlg_a.inner_text()
        self.assertRegex(a_txt, re.compile(r"dumpling", re.I))
        self.assertEqual(dlg_a.get_by_role("button", name=re.compile(r"bento", re.I)).count(), 0)

        _, page_e, _ = self.new_context("desktop")
        self.open_app(page_e, "?seed=241&debug=1")
        start_sibling(page_e, "elliot")
        debug_warp(page_e, "downtown", "fugu_express")
        interact(page_e)
        dlg_e = get_dialog_overlay(page_e)
        self.assertRegex(dlg_e.inner_text(), re.compile(r"bento", re.I))
        self.assertEqual(dlg_e.get_by_role("button", name=re.compile(r"dumpling", re.I)).count(), 0)

    def test_T2_SIB_02_bento_bonus_resets_after_sleep(self) -> None:
        # Bug #6 fix: hasBentoBonus must reset to False upon sleeping.
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=242&debug=1")
        start_sibling(page, "elliot")
        earn_dollars_via_home_depot(page, 150)
        debug_warp(page, "downtown", "fugu_express")
        interact(page)
        locate_first(
            page,
            [("role:button:bento", lambda t: t.get_by_role("button", name=re.compile(r"bento", re.I)))],
            "Bento Box button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        self.assertTrue(bool(get_snapshot(page)["state"]["buffs"]["hasBentoBonus"]))

        cur_min = int(get_snapshot(page)["state"]["clockMinutes"])
        debug_fast_forward(page, (1200 - cur_min) % 1440)
        debug_warp(page, "home", "bedroom")
        interact(page)
        locate_first(
            page,
            [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed", re.I)))],
            "Bedroom Sleep button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)
        self.assertFalse(
            bool(get_snapshot(page)["state"]["buffs"]["hasBentoBonus"]),
            "hasBentoBonus must reset to false after sleeping",
        )

    def test_T2_SIB_03_dumpling_and_companion_timers_expire_without_underflow(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=243&debug=1")
        start_sibling(page, "asher")
        earn_dollars_via_home_depot(page, 150)
        debug_warp(page, "downtown", "fugu_express")
        interact(page)
        locate_first(
            page,
            [("role:button:dumplings", lambda t: t.get_by_role("button", name=re.compile(r"dumpling", re.I)))],
            "Dumplings button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        self.assertGreater(float(get_snapshot(page)["state"]["buffs"]["dumplingTimer"]), 0.0)

        debug_warp(page, "home", "taj_house")
        interact(page)
        locate_first(
            page,
            [("role:button:knock", lambda t: t.get_by_role("button", name=re.compile(r"knock|hangout|invite|rohan|taj", re.I)))],
            "Taj House recruit option",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)
        self.assertIsNotNone(get_snapshot(page)["state"]["companion"], "Companion must be recruited before expiry check")

        debug_fast_forward(page, 2 * 1440)
        st = get_snapshot(page)["state"]
        buffs = st["buffs"]
        self.assertEqual(float(buffs["dumplingTimer"]), 0.0, "Expired dumplingTimer must clamp to 0 (no underflow)")
        if "companionTimer" in buffs:
            self.assertEqual(float(buffs["companionTimer"]), 0.0, "Expired companionTimer must clamp to 0")
        self.assertIsNone(st["companion"], "Recruited companion must expire after 2 days")

    def test_T2_SIB_04_skill_unlock_with_zero_points_rejected(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=244")
        start_sibling(page, "asher")
        open_drawer(page, "skills")
        s0 = get_snapshot(page)["state"]
        locked_tier2 = locate_first(
            page,
            [("testid:skill-tier2-btn", lambda t: t.locator('button[data-testid^="skill-perk-"][data-skill-tier="2"], button[data-testid^="skill-perk-"][data-skill-tier="3"]')),
             ("testid:skill-any-btn", lambda t: t.locator('button[data-testid^="skill-perk-"]'))],
            "Skill tree locked node button",
        )
        self.assertTrue(locked_tier2.is_disabled(), "Locked tier-2/3 skill button must be disabled with 0 skill points")
        s1 = get_snapshot(page)["state"]
        self.assertGreaterEqual(int(s1["skillPoints"]), 0)
        self.assertEqual(len(s1["unlockedSkills"]), len(s0["unlockedSkills"]))

    def test_T2_SIB_05_level_cap_30_boundary_no_nan_xp_bar(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=245&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "max_level_demo")
        st = get_snapshot(page)["state"]
        self.assertLessEqual(int(st["level"]), 30, "Level must clamp at max level 30")
        bad_bars = page.evaluate(
            """() => Array.from(document.querySelectorAll('[role="progressbar"], .xp-bar-fill')).filter((el) => {
              const w = el.style.width || '';
              return w.includes('NaN') || (w.endsWith('%') && parseFloat(w) > 100.5);
            }).length"""
        )
        self.assertEqual(bad_bars, 0, "XP progress bar must never exceed 100% or render NaN width")
