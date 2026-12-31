"""Tier 2 FG-09 Boundaries: Double-Attack, Defeat Without playerDied, HP Clamp & Phase Locks (T2-CMB-01..05)."""

from __future__ import annotations

import re

from helpers.actions import debug_warp, get_overlay_panel, interact, locate_first, start_sibling
from helpers.browser import E2ETestCase
from helpers.contracts import assert_no_player_died, get_mock_transcript, get_snapshot


class TestTier2FG09CombatBossBoundaries(E2ETestCase):
    def test_T2_CMB_01_rapid_double_click_attack_executes_one_turn(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=281&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "combat_demo")
        interact(page)
        move_btn = locate_first(
            page,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "Combat move button",
        )
        b0 = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(b0, dict)
        self.assertIn("turn", b0, "activeBattle must expose numeric turn counter")
        turn0 = int(b0["turn"])
        move_btn.dblclick()
        page.wait_for_timeout(300)
        b1 = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(b1, dict)
        self.assertIn("turn", b1, "activeBattle must retain numeric turn counter")
        self.assertEqual(int(b1["turn"]) - turn0, 1, "Rapid double-click on attack must execute strictly 1 turn")

    def test_T2_CMB_02_zero_hp_defeat_never_emits_player_died_or_coin_revive(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=200, seed=282, debug=True)
        start_sibling(game_frame, "asher")
        debug_warp(game_frame, "home", "combat_defeat_demo")
        host_page.wait_for_timeout(300)

        overlay = get_overlay_panel(game_frame, kind="battle") if get_snapshot(game_frame)["state"]["activeBattle"] is not None else get_overlay_panel(game_frame, kind="dialog")
        txt = overlay.inner_text()
        self.assertNotRegex(txt, re.compile(r"second\s*chance.*coin|50\s*sc.*revive|pay.*revive", re.I))
        transcript = get_mock_transcript(host_page)
        assert_no_player_died(transcript)

    def test_T2_CMB_03_heal_at_full_hp_clamps_and_no_negative_hp(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=283&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "combat_demo")
        interact(page)
        battle = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(battle, dict)
        self.assertIn("playerHp", battle)
        self.assertIn("playerMaxHp", battle)
        self.assertLessEqual(float(battle["playerHp"]), float(battle["playerMaxHp"]))
        self.assertGreaterEqual(float(battle["playerHp"]), 0.0)
        heal_btn = get_overlay_panel(page, kind="battle").get_by_test_id("combat-move-shared_mom_hug_heal")
        self.assertEqual(heal_btn.count(), 1, "shared_mom_hug_heal move button must be visible in battle UI")
        self.assertTrue(heal_btn.is_visible(), "shared_mom_hug_heal move button must be visible")
        self.assertTrue(heal_btn.is_enabled(), "shared_mom_hug_heal move button must be enabled at full energy")
        heal_btn.click()
        page.wait_for_timeout(200)
        after_b = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(after_b, dict)
        self.assertLessEqual(float(after_b["playerHp"]), float(after_b["playerMaxHp"]))
        self.assertGreaterEqual(float(after_b["playerHp"]), 0.0)

    def test_T2_CMB_04_evil_hamburger_p1_no_negative_hp_display(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=284&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "boss_evil_hamburger_p1")
        interact(page)
        for _ in range(2):
            if get_snapshot(page)["state"]["activeBattle"] is None:
                break
            locate_first(
                page,
                [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
                 ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
                "P1 Boss move button",
            ).click()
            page.wait_for_timeout(120)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
        b_after = get_snapshot(page)["state"]["activeBattle"]
        if isinstance(b_after, dict) and "enemyHp" in b_after:
            self.assertGreaterEqual(float(b_after["enemyHp"]), 0.0)
        if b_after is not None:
            txt = get_overlay_panel(page, kind="battle").inner_text()
            self.assertNotRegex(txt, re.compile(r"hp:\s*-\d+", re.I))

    def test_T2_CMB_05_evil_hamburger_p2_multi_phase_turn_queue_safe(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=285&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "boss_evil_hamburger_p2")
        interact(page)
        b0 = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(b0, dict)
        turn0 = int(b0.get("turn", 0))
        for _ in range(2):
            if get_snapshot(page)["state"]["activeBattle"] is None:
                break
            locate_first(
                page,
                [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
                 ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
                "P2 Boss move button",
            ).click()
            page.wait_for_timeout(120)
            page.keyboard.press("Space")
            page.wait_for_timeout(260)
        b_end = get_snapshot(page)["state"]["activeBattle"]
        if isinstance(b_end, dict):
            self.assertGreater(int(b_end.get("turn", 0)), turn0)
            self.assertNotRegex(get_overlay_panel(page, kind="battle").inner_text(), re.compile(r"\b(?:NaN|undefined)\b"))
