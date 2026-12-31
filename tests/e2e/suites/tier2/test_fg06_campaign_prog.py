"""Tier 2 FG-06 Boundaries: Act Gates, Bounty Idempotency, Postcards, NG+ Carry-Over, Wrapped (T2-PROG-01..05)."""

from __future__ import annotations

import re

from helpers.actions import (
    advance_dialog_queue,
    complete_home_depot_shift,
    debug_fast_forward,
    debug_warp,
    get_drawer_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
)
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG06CampaignProgBoundaries(E2ETestCase):
    def test_T2_PROG_01_act_gate_prevents_premature_boss_skip(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=251&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "treehouse")
        interact(page)
        st = get_snapshot(page)["state"]
        self.assertIsNone(st["activeBattle"], "Treehouse at Act 1 stage 0 must NOT skip straight to Evil Hamburger boss")

    def test_T2_PROG_02_daily_bounty_duplicate_claim_idempotent(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=252&debug=1")
        start_sibling(page, "asher")

        bounties = list(get_snapshot(page)["state"].get("dailyBounties") or [])
        self.assertGreater(len(bounties), 0, "Expected at least 1 rolled daily bounty")
        preferred_order = ("food", "church", "study", "minigame", "battle", "dog_dodge", "print", "work")
        chosen = None
        for atype in preferred_order:
            for b in bounties:
                if b.get("actionType") == atype and not b.get("claimed"):
                    chosen = b
                    break
            if chosen:
                break
        if chosen is None:
            chosen = bounties[0]
        atype = chosen.get("actionType")
        target_cnt = int(chosen.get("target", 1))
        for _ in range(max(1, target_cnt)):
            if atype == "food":
                debug_warp(page, "downtown", "fugu_express")
                interact(page)
                locate_first(page, [("role:button:cal-roll", lambda t: t.get_by_role("button", name=re.compile(r"california\s*roll", re.I)))], "California Roll").click()
                advance_dialog_queue(page, page=page, max_steps=4)
            elif atype == "church":
                debug_warp(page, "home", "grace_marietta")
                interact(page)
                locate_first(page, [("role:button:hang", lambda t: t.get_by_role("button", name=re.compile(r"hang\s*out", re.I)))], "Church hang out").click()
                advance_dialog_queue(page, page=page, max_steps=4)
            elif atype == "study":
                debug_warp(page, "home", "office")
                interact(page)
                locate_first(page, [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|solder|study|code", re.I)))], "Office study action").click()
                advance_dialog_queue(page, page=page, max_steps=4)
            elif atype == "minigame":
                debug_warp(page, "downtown", "home_depot")
                interact(page)
                locate_first(page, [("role:button:shift", lambda t: t.get_by_role("button", name=re.compile(r"work.*shift|shift", re.I)))], "Home Depot Shift").click()
                complete_home_depot_shift(page)
            elif atype == "battle":
                debug_warp(page, "home", "combat_demo")
                interact(page)
                for _turn in range(15):
                    ab = get_snapshot(page)["state"].get("activeBattle")
                    if not ab or ab.get("status") != "ongoing":
                        break
                    locate_first(
                        page,
                        [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]'))],
                        "Combat move button",
                    ).click()
                    page.wait_for_timeout(320)
                ab_end = get_snapshot(page)["state"].get("activeBattle")
                if ab_end is not None:
                    fin = page.get_by_role("button", name=re.compile(r"continue|finish|done|victory|ok", re.I)).first
                    if fin.count() > 0 and fin.is_visible():
                        fin.click()
                        page.wait_for_timeout(120)
            elif atype == "dog_dodge":
                debug_warp(page, "home", "dog_chase_demo")
                interact(page)
                if get_snapshot(page)["state"].get("activeMinigame") is None:
                    locate_first(page, [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))], "Dog Chase").click()
                locate_first(page, [("testid:mg-dogtoy-throw", lambda t: t.get_by_test_id("mg-dogtoy-throw"))], "Throw Dog Toy").click()
                page.wait_for_timeout(900)
                advance_dialog_queue(page, page=page, max_steps=4)

        open_drawer(page, "quests")
        bal0 = int(get_snapshot(page)["shaniCoins"]["balance"])
        claim_btn = locate_first(
            page,
            [
                ("testid:bounty-claim-enabled", lambda t: t.locator('[data-testid^="bounty-claim-"]:not([disabled])')),
                ("testid:bounty-claim", lambda t: t.locator(f'[data-testid="bounty-claim-{chosen["id"]}"]')),
                ("role:button:bounty", lambda t: t.get_by_role("button", name=re.compile(r"claim.*bounty|daily.*claim", re.I))),
            ],
            "Daily bounty claim button",
        )
        claim_btn.click()
        bal1 = bal0
        for _ in range(30):
            page.wait_for_timeout(50)
            bal1 = int(get_snapshot(page)["shaniCoins"]["balance"])
            if bal1 > bal0:
                break
        claimed_btn = get_drawer_panel(page, "quests").get_by_test_id(f"bounty-claim-{chosen['id']}")
        if claimed_btn.count() > 0 and claimed_btn.is_enabled():
            claimed_btn.click()
            page.wait_for_timeout(120)
        bal2 = int(get_snapshot(page)["shaniCoins"]["balance"])
        self.assertEqual(bal2, bal1, "Duplicate bounty claim must award 0 extra coins")
        self.assertGreater(bal1, bal0, "Completed daily bounty claim must award Shani Coins")
        page.keyboard.press("Escape")
        debug_fast_forward(page, 1440)
        day2_snap = get_snapshot(page)["state"]
        self.assertGreaterEqual(int(day2_snap["day"]), 2)
        day2_bounties = list(day2_snap.get("dailyBounties") or [])
        self.assertGreaterEqual(len(day2_bounties), 1, "Day 2 must generate fresh daily bounties")
        for b in day2_bounties:
            self.assertEqual(int(b.get("dayGenerated", 0)), int(day2_snap["day"]), "Refreshed bounty dayGenerated must match current day")
            self.assertFalse(bool(b.get("claimed")), "Refreshed Day 2 bounty must be unclaimed")
            self.assertEqual(int(b.get("progress", -1)), 0, "Refreshed Day 2 bounty progress must reset to 0")
        open_drawer(page, "quests")
        day2_txt = get_drawer_panel(page, "quests").inner_text()
        self.assertRegex(day2_txt, re.compile(r"daily\s*bount", re.I))
        day2_claims = get_drawer_panel(page, "quests").locator('[data-testid^="bounty-claim-"]')
        self.assertGreaterEqual(day2_claims.count(), 1, "Day 2 daily bounty claim buttons must render")
        self.assertTrue(day2_claims.first.is_visible(), "Day 2 daily bounty must refresh visibly")

    def test_T2_PROG_03_duplicate_postcard_and_achievement_idempotency(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=253&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "wilderness", "scenic_overlook")
        interact(page)
        c1 = list(get_snapshot(page)["state"]["collectibles"])
        bal1 = int(get_snapshot(page)["shaniCoins"]["balance"])
        debug_warp(page, "wilderness", "scenic_overlook")
        interact(page)
        c2 = list(get_snapshot(page)["state"]["collectibles"])
        bal2 = int(get_snapshot(page)["shaniCoins"]["balance"])
        self.assertEqual(len(c1), len(c2), "Re-visiting postcard spot must not duplicate collectible")
        self.assertEqual(bal1, bal2, "Re-visiting postcard spot must not double-award Shani Coins")

    def test_T2_PROG_04_ng_plus_preserves_cosmetics_and_resets_run_cleanly(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=254&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "wrapped_finale")
        owned_before = list(get_snapshot(page)["state"]["ownedCosmetics"])
        equipped_before = dict(get_snapshot(page)["state"]["equippedCosmetics"]) if isinstance(get_snapshot(page)["state"]["equippedCosmetics"], dict) else list(get_snapshot(page)["state"]["equippedCosmetics"])

        locate_first(
            page,
            [("testid:btn-ngplus", lambda t: t.get_by_test_id("btn-ngplus")),
             ("role:button:ngplus", lambda t: t.get_by_role("button", name=re.compile(r"new game\+|rematch", re.I)))],
            "NG+ launch button",
        ).click()
        after = get_snapshot(page)["state"]
        self.assertEqual(int(after["ngPlusLevel"]), 1)
        self.assertEqual(int(after["day"]), 1)
        self.assertIsNone(after["activeBattle"])
        self.assertEqual(list(after["ownedCosmetics"]), owned_before)
        after_eq = dict(after["equippedCosmetics"]) if isinstance(after["equippedCosmetics"], dict) else list(after["equippedCosmetics"])
        self.assertEqual(after_eq, equipped_before)

    def test_T2_PROG_05_wrapped_summary_minimal_data_no_nan(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=255&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "wrapped_finale")
        txt = locate_first(
            page,
            [("testid:wrapped-screen", lambda t: t.get_by_test_id("wrapped-screen")),
             ("text:wrapped", lambda t: t.get_by_text(re.compile(r"family wrapped", re.I)))],
            "Family Wrapped summary",
        ).inner_text()
        self.assertNotRegex(txt, re.compile(r"\b(?:NaN|undefined|Infinity)\b"))
