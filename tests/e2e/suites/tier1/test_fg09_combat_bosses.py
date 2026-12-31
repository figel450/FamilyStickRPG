"""Tier 1 FG-09: Pokemon-Style RPG Combat & Evil Hamburger Bosses (T1-CMB-01 .. T1-CMB-05)."""

from __future__ import annotations

import re

from helpers.actions import (
    debug_warp,
    get_overlay_panel,
    interact,
    locate_first,
    start_sibling,
)
from helpers.assertions import assert_canvas_non_blank
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier1FG09CombatBosses(E2ETestCase):
    def test_T1_CMB_01_turn_based_move_and_clear_damage_numbers(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=91&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "combat_demo")
        interact(page)

        st = get_snapshot(page)["state"]
        self.assertIsNotNone(st["activeBattle"], "RPG combat encounter must populate activeBattle")
        assert_canvas_non_blank(page)

        move_btn = locate_first(
            page,
            [
                ("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
                ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|tackle|bonk|strike|slam|blast|joke", re.I))),
            ],
            "Combat move button",
        )
        hp_before = get_overlay_panel(page, kind="battle").inner_text()
        self.assertRegex(hp_before, re.compile(r"\bhp\b", re.I))
        move_btn.click()
        page.wait_for_timeout(150)
        page.keyboard.press("Space")
        page.wait_for_timeout(350)
        log_txt = get_overlay_panel(page, kind="battle").inner_text()
        self.assertRegex(log_txt, re.compile(r"\b\d+\s*(?:dmg|damage)\b|dealt\s*\d+|-\d+", re.I))

    def test_T1_CMB_02_type_matchups_crits_and_status_effects(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=92&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "combat_demo")
        interact(page)

        battle = get_overlay_panel(page, kind="battle")
        txt = battle.inner_text()
        self.assertRegex(txt, re.compile(r"type|maker|trail|comedy|heart|tech|power|dmg", re.I))
        moves = battle.locator('[data-testid^="combat-move-"]')
        self.assertGreaterEqual(moves.count(), 2, "Expected >= 2 combat moves with type/power tags")

        b0 = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(b0, dict)
        moves.nth(0).click()
        page.wait_for_timeout(120)
        page.keyboard.press("Space")
        page.wait_for_timeout(350)
        b1 = get_snapshot(page)["state"]["activeBattle"]
        if isinstance(b1, dict) and "turn" in b0 and "turn" in b1:
            self.assertGreater(int(b1["turn"]), int(b0["turn"]))
        if isinstance(b1, dict):
            moves.nth(1).click()
            page.wait_for_timeout(120)
            page.keyboard.press("Space")
            page.wait_for_timeout(350)
            b2 = get_snapshot(page)["state"]["activeBattle"]
            if isinstance(b2, dict) and isinstance(b1, dict) and "turn" in b2:
                self.assertGreater(int(b2["turn"]), int(b1["turn"]))
            after_txt = get_overlay_panel(page, kind="battle").inner_text()
            self.assertRegex(
                after_txt,
                re.compile(r"effective|crit|status|burn|stun|buff|debuff|dmg|damage|-\d+|defeat|victory", re.I),
            )

    def test_T1_CMB_03_sibling_tag_team_switch(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=93&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "combat_demo")
        interact(page)

        tag_btn = locate_first(
            page,
            [
                ("testid:combat-tag-switch", lambda t: t.get_by_test_id("combat-tag-switch")),
                ("role:button:tag", lambda t: t.get_by_role("button", name=re.compile(r"tag|switch|swap|elliot|asher", re.I))),
            ],
            "Sibling Tag-Team switch button",
        )
        before_sib = get_snapshot(page)["state"]["activeSibling"]
        tag_btn.click()
        page.wait_for_timeout(200)
        after_sib = get_snapshot(page)["state"]["activeSibling"]
        self.assertNotEqual(before_sib, after_sib, "Tag switch must swap active sibling fighter")

    def test_T1_CMB_04_evil_hamburger_part1_boss_encounter(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=94&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "boss_evil_hamburger_p1")
        interact(page)

        txt = get_overlay_panel(page, kind="battle").inner_text()
        self.assertRegex(txt, re.compile(r"evil\s*hamburger", re.I))
        self.assertRegex(txt, re.compile(r"couch|tv|fire", re.I))
        self.assertIsNotNone(get_snapshot(page)["state"]["activeBattle"])

    def test_T1_CMB_05_evil_hamburger_part2_super_power_juice_finale(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=95&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "boss_evil_hamburger_p2")
        interact(page)

        txt = get_overlay_panel(page, kind="battle").inner_text()
        self.assertRegex(txt, re.compile(r"evil\s*hamburger", re.I))
        self.assertRegex(txt, re.compile(r"super\s*power\s*juice", re.I))
        self.assertRegex(txt, re.compile(r"phase|mom|dad|rohan|taj|dog|crew|assist", re.I))
        self.assertIsNotNone(get_snapshot(page)["state"]["activeBattle"])
