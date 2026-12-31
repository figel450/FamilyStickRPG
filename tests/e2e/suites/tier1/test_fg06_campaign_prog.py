"""Tier 1 FG-06: 5-Act Campaign, Quests, Bounties, Collectibles & NG+ (T1-PROG-01 .. T1-PROG-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    debug_warp,
    get_drawer_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG06CampaignProg(E2ETestCase):
    def test_T1_PROG_01_five_story_acts_structure_and_act1_active(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=61")
        start_sibling(page, "asher")
        open_drawer(page, "quests")

        txt = get_drawer_panel(page, "quests").inner_text()
        for pat in (
            r"backyard\s*blueprints",
            r"burgerpallooza",
            r"evil\s*hamburger",
            r"mountain\s*house|fall\s*creek",
            r"super\s*power\s*juice",
        ):
            self.assertRegex(txt, re.compile(pat, re.I), f"Campaign journal missing Act marker /{pat}/")

    def test_T1_PROG_02_quest_completion_advances_rewards(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=62&debug=1")
        s0 = start_sibling(page, "asher")
        q0 = s0["state"]["quests"]
        quests_before = len(q0)
        completed_before = sum(
            1 for q in (q0.values() if isinstance(q0, dict) else q0)
            if isinstance(q, dict) and q.get("completed")
        )
        xp_before = float(s0["state"]["xp"])

        # Complete an Act 1 starter interaction (Treehouse blueprint check).
        debug_warp(page, "home", "treehouse")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=6)
        s1 = get_snapshot(page)
        q1 = s1["state"]["quests"]
        completed_after = sum(
            1 for q in (q1.values() if isinstance(q1, dict) else q1)
            if isinstance(q, dict) and q.get("completed")
        )
        self.assertTrue(
            len(q1) > quests_before or completed_after > completed_before or float(s1["state"]["xp"]) > xp_before,
            "Treehouse Act 1 interaction must advance quests, completion count, or XP",
        )

    def test_T1_PROG_03_daily_bounties_panel_and_payout(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=63")
        snap = start_sibling(page, "elliot")
        self.assertIsInstance(snap["state"]["dailyBounties"], (list, dict))
        sc_before = int(snap["shaniCoins"].get("balance", 0))
        dollars_before = float(snap["state"]["dollars"])
        open_drawer(page, "quests")
        drawer = get_drawer_panel(page, "quests")
        txt = drawer.inner_text()
        self.assertRegex(txt, re.compile(r"daily\s*bount", re.I))
        self.assertRegex(txt, re.compile(r"\d+\s*(?:sc|shani|\$|dollars|xp)", re.I), "Daily bounty must show numeric reward")
        claim_btn = drawer.get_by_role("button", name=re.compile(r"claim", re.I))
        if claim_btn.count() > 0 and claim_btn.first.is_enabled():
            claim_btn.first.click()
            after = get_snapshot(page)
            self.assertTrue(
                int(after["shaniCoins"].get("balance", 0)) > sc_before
                or float(after["state"]["dollars"]) > dollars_before,
                "Claiming a daily bounty must increase Shani Coins balance or dollars",
            )

    def test_T1_PROG_04_twelve_travel_memory_postcards(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=64")
        start_sibling(page, "asher")
        open_drawer(page, "dex")
        tab = locate_first(
            page,
            [("role:tab:postcards", lambda t: t.get_by_role("tab", name=re.compile(r"postcard|travel", re.I))),
             ("role:button:postcards", lambda t: t.get_by_role("button", name=re.compile(r"postcard|travel", re.I)))],
            "Postcards tab",
        )
        tab.click()
        txt = get_drawer_panel(page, "dex").inner_text()
        for city in ("Flagstaff", "Orlando", "Atlanta"):
            self.assertRegex(txt, re.compile(city, re.I), f"Missing anchor postcard {city}")
        slots = page.evaluate(
            "() => document.querySelectorAll('[data-testid^=\"postcard-\"], .postcard-slot').length"
        )
        self.assertGreaterEqual(slots, 12, f"Expected 12 Travel Memory Postcard slots, found {slots}")

    def test_T1_PROG_05_thirty_plus_achievements_and_elliot_birthday_titles(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=65")
        start_sibling(page, "elliot")
        open_drawer(page, "achievements")
        txt = get_drawer_panel(page, "achievements").inner_text()
        for title in (
            "Engineer Extraordinaire",
            "Lover of AI",
            "Laugh Generator",
            "IT guy",
            "Outstanding Solderer",
            "Troubleshooting Pro",
        ):
            self.assertRegex(txt, re.compile(re.escape(title), re.I), f"Missing title badge {title}")
        ach_count = page.evaluate(
            "() => document.querySelectorAll('[data-testid^=\"achievement-\"], .achievement-card').length"
        )
        self.assertGreaterEqual(ach_count, 30, f"Expected >= 30 achievements, found {ach_count}")

    def test_T1_PROG_06_family_wrapped_and_ng_plus_launcher(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=66&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "wrapped_finale")
        wrapped = locate_first(
            page,
            [
                ("testid:wrapped-screen", lambda t: t.get_by_test_id("wrapped-screen")),
                ("text:wrapped", lambda t: t.get_by_text(re.compile(r"family wrapped|comeback champion", re.I))),
            ],
            "Family Wrapped summary screen",
        )
        self.assertTrue(wrapped.is_visible())

        ng_btn = locate_first(
            page,
            [
                ("testid:btn-ngplus", lambda t: t.get_by_test_id("btn-ngplus")),
                ("role:button:ngplus", lambda t: t.get_by_role("button", name=re.compile(r"new game\+|rematch", re.I))),
            ],
            "New Game+ / Rematch launcher button",
        )
        ng_btn.click()
        after = get_snapshot(page)["state"]
        self.assertEqual(int(after["ngPlusLevel"]), 1)
