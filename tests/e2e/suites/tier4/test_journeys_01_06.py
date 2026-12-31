"""Tier 4 Journeys 01-06: Full Campaign/NG+, Mobile Portrait, Shenanigans Iframe, Elliot, Asher, Saves."""

from __future__ import annotations

import json
import re
from pathlib import Path

from helpers.actions import (
    advance_dialog_queue,
    buy_and_equip_cosmetic,
    debug_fast_forward,
    debug_warp,
    earn_dollars_via_home_depot,
    get_dialog_overlay,
    get_drawer_panel,
    get_overlay_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
    tap_touch_control,
    wait_for_audio_muted,
    wait_for_host_message_count,
)
from helpers.assertions import (
    assert_no_horizontal_overflow,
    assert_no_xss_fired,
    assert_touch_targets_unobstructed,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    assert_no_player_died,
    assert_stats_unchanged,
    get_mock_transcript,
    get_snapshot,
)


class TestTier4Journeys01to06(E2ETestCase):
    def test_T4_J01_full_five_act_campaign_wrapped_and_ng_plus(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=101&debug=1")
        start_sibling(page, "asher")

        # Buy/equip a cosmetic to verify NG+ carry-over.
        open_drawer(page, "wardrobe")
        cos_id = page.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 100);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(cos_id)
        buy_and_equip_cosmetic(page, cos_id)
        page.keyboard.press("Escape")

        # Act 1: Backyard Blueprints
        open_drawer(page, "quests")
        self.assertRegex(get_drawer_panel(page, "quests").inner_text(), re.compile(r"backyard\s*blueprints", re.I))
        page.keyboard.press("Escape")
        debug_warp(page, "home", "treehouse")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"treehouse|build|stage", re.I))
        advance_dialog_queue(page, page=page, max_steps=4)

        # Act 2: BurgerPallooza & Bambu Tech Lab
        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"awesome\s*sauce", re.I))
        rate_btn = get_dialog_overlay(page).get_by_role("button", name=re.compile(r"5|awesome\s*sauce|wendy|rate", re.I))
        if rate_btn.count() > 0 and rate_btn.first.is_enabled():
            rate_btn.first.click()
            advance_dialog_queue(page, page=page, max_steps=3)
        page.keyboard.press("Escape")

        # Act 3: Supreme Court & Fire Rescue
        debug_warp(page, "home", "supreme_court")
        interact(page)
        sc_txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertRegex(sc_txt, re.compile(r"smug", re.I))
        sc_btn = get_overlay_panel(page, kind="minigame").get_by_role("button", name=re.compile(r"object|argue|verdict|rule|submit|next", re.I))
        if sc_btn.count() > 0 and sc_btn.first.is_enabled():
            sc_btn.first.click()
            page.wait_for_timeout(120)
        page.keyboard.press("Escape")

        debug_warp(page, "home", "fire_rescue")
        interact(page)
        tap_btn = locate_first(
            page,
            [("testid:mg-911-tap", lambda t: t.get_by_test_id("mg-911-tap")),
             ("role:button:tap", lambda t: t.get_by_role("button", name=re.compile(r"911|tap|hose", re.I)))],
            "911 tap button",
        )
        tap_btn.click()
        page.keyboard.press("Escape")

        # Act 4: Fall Creek Falls Mountain House Expedition
        debug_warp(page, "wilderness", "fall_creek_falls")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=4)

        # Act 5: Evil Hamburger P2 -> attack turn -> Family Wrapped -> NG+
        debug_warp(page, "home", "boss_evil_hamburger_p2")
        interact(page)
        self.assertRegex(get_overlay_panel(page, kind="battle").inner_text(), re.compile(r"super\s*power\s*juice", re.I))
        locate_first(
            page,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "P2 Boss move",
        ).click()
        page.keyboard.press("Space")
        page.wait_for_timeout(200)

        debug_warp(page, "home", "wrapped_finale")
        wrapped = locate_first(
            page,
            [("testid:wrapped-screen", lambda t: t.get_by_test_id("wrapped-screen")),
             ("text:wrapped", lambda t: t.get_by_text(re.compile(r"family wrapped", re.I)))],
            "Family Wrapped screen",
        )
        self.assertRegex(wrapped.inner_text(), re.compile(r"family wrapped", re.I))
        locate_first(
            page,
            [("testid:btn-ngplus", lambda t: t.get_by_test_id("btn-ngplus")),
             ("role:button:ngplus", lambda t: t.get_by_role("button", name=re.compile(r"new game\+|rematch", re.I)))],
            "NG+ launcher button",
        ).click()
        ng = get_snapshot(page)["state"]
        self.assertEqual(int(ng["ngPlusLevel"]), 1)
        self.assertIn(cos_id, ng["ownedCosmetics"])

    def test_T4_J02_standalone_mobile_390x844_portrait_session(self) -> None:
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=102&debug=1")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        start_sibling(page, "elliot")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        assert_touch_targets_unobstructed(page, min_height_px=32)

        tap_touch_control(page, "right", hold_ms=160)
        tap_touch_control(page, "action", hold_ms=100)
        for drawer in ("wardrobe", "map", "quests"):
            open_drawer(page, drawer)
            assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
            page.keyboard.press("Escape")

        debug_warp(page, "sports", "sports_complex")
        interact(page)
        locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball v2 launch (mobile)",
        ).click()
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        assert_touch_targets_unobstructed(page, min_height_px=32)
        page.keyboard.press("Escape")

        debug_warp(page, "downtown", "home_depot")
        interact(page)
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        page.keyboard.press("Escape")

        page.reload(wait_until="domcontentloaded")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        locate_first(
            page,
            [("testid:btn-continue", lambda t: t.get_by_test_id("btn-continue")),
             ("role:button:continue", lambda t: t.get_by_role("button", name=re.compile(r"continue", re.I)))],
            "Continue after mobile reload",
        ).click()
        self.assertEqual(get_snapshot(page)["state"]["character"], "elliot")

    def test_T4_J03_shenanigans_hosted_iframe_full_session(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=150, seed=103, debug=True, daily_cap=1000)

        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('REQUEST_SESSION', 5000)")
        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('SHENANIGANS_SDK_INIT', 5000)")
        start_sibling(game_frame, "asher")

        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(true)")
        self.assertTrue(wait_for_audio_muted(game_frame, True, timeout_ms=2000))
        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(false)")
        self.assertFalse(wait_for_audio_muted(game_frame, False, timeout_ms=2000))

        before_stats = get_snapshot(game_frame)["state"]
        open_drawer(game_frame, "wardrobe")
        item_id = game_frame.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 150);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(item_id)
        buy_and_equip_cosmetic(game_frame, item_id)
        wait_for_host_message_count(host_page, ("spendCoins",), 1, timeout_ms=5000)
        assert_stats_unchanged(before_stats, get_snapshot(game_frame)["state"])
        game_frame.press("body", "Escape")

        before_powerup = get_snapshot(game_frame)
        host_page.evaluate("() => window.__MOCK_HOST__.injectArcadePowerup('revive')")
        host_page.wait_for_timeout(150)
        assert_stats_unchanged(before_powerup["state"], get_snapshot(game_frame)["state"])

        debug_warp(game_frame, "home", "wrapped_finale")
        wait_for_host_message_count(host_page, ("earnCoins", "COIN_DROP"), 1, timeout_ms=6000)
        wait_for_host_message_count(
            host_page,
            ("SUBMIT_SCORE", "gameScore", "GAME_OVER", "shareScore"),
            1,
            timeout_ms=6000,
        )

        debug_warp(game_frame, "home", "combat_defeat_demo")
        host_page.wait_for_timeout(200)
        transcript = get_mock_transcript(host_page)
        assert_no_player_died(transcript)
        self.assertEqual(int(transcript["violations"]["nonCosmeticSpendCount"]), 0)
        self.assertEqual(int(transcript["violations"]["staleTokenCount"]), 0)

    def test_T4_J04_elliot_engineer_extraordinaire_run(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=104&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "office")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"solder|circuit", re.I))
        locate_first(
            page,
            [("role:button:circuit", lambda t: t.get_by_role("button", name=re.compile(r"circuit|solder|ellicode", re.I)))],
            "Ellicode circuit puzzle launch",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"])
        page.keyboard.press("Escape")

        open_drawer(page, "skills")
        self.assertRegex(get_drawer_panel(page, "skills").inner_text(), re.compile(r"maker|tech", re.I))
        page.keyboard.press("Escape")

        debug_warp(page, "home", "garage")
        interact(page)
        garage_txt = get_dialog_overlay(page).inner_text()
        for pat in (r"a1\s*mini", r"cable", r"ams\s*riser", r"robot\s*head"):
            self.assertRegex(garage_txt, re.compile(pat, re.I))
        locate_first(
            page,
            [("role:button:calibrate", lambda t: t.get_by_role("button", name=re.compile(r"calibrat|print\s*lab|print", re.I)))],
            "Bambu print lab launch",
        ).click()
        self.assertIsNotNone(get_snapshot(page)["state"]["activeMinigame"])
        page.keyboard.press("Escape")

        earn_dollars_via_home_depot(page, 150)
        debug_warp(page, "downtown", "fugu_express")
        interact(page)
        locate_first(
            page,
            [("role:button:bento", lambda t: t.get_by_role("button", name=re.compile(r"bento", re.I)))],
            "Elliot Bento Box",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        self.assertTrue(bool(get_snapshot(page)["state"]["buffs"]["hasBentoBonus"]))

        debug_warp(page, "sports", "sports_complex")
        interact(page)
        locate_first(
            page,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball v2 Bento check",
        ).click()
        self.assertRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"bento|slow|0\.8|bonus|speed", re.I))
        page.keyboard.press("Escape")

        open_drawer(page, "achievements")
        self.assertRegex(get_drawer_panel(page, "achievements").inner_text(), re.compile(r"engineer extraordinaire|lover of ai|outstanding solderer", re.I))
        page.keyboard.press("Escape")

        cur_min = int(get_snapshot(page)["state"]["clockMinutes"])
        debug_fast_forward(page, (1200 - cur_min) % 1440)
        debug_warp(page, "home", "bedroom")
        interact(page)
        locate_first(
            page,
            [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed", re.I)))],
            "Sleep button",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)
        self.assertFalse(bool(get_snapshot(page)["state"]["buffs"]["hasBentoBonus"]))

    def test_T4_J05_asher_comeback_champion_run(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=105&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "office")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"minecraft", re.I))
        locate_first(
            page,
            [("role:button:minecraft", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|dig", re.I)))],
            "Asher Minecraft dig option",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)

        earn_dollars_via_home_depot(page, 150)
        debug_warp(page, "downtown", "fugu_express")
        interact(page)
        fugu_txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(fugu_txt, re.compile(r"dumpling", re.I))
        self.assertRegex(fugu_txt, re.compile(r"mystery\s*roll", re.I))
        locate_first(
            page,
            [("role:button:dumplings", lambda t: t.get_by_role("button", name=re.compile(r"dumpling", re.I)))],
            "Buy Dumplings",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)
        interact(page)
        locate_first(
            page,
            [("role:button:mystery-roll", lambda t: t.get_by_role("button", name=re.compile(r"mystery\s*roll", re.I)))],
            "Trigger Mystery Roll",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=4)

        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"doritos\s*walkin", re.I))
        page.keyboard.press("Escape")

        debug_warp(page, "home", "taj_house")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=6, prefer_option=0)
        self.assertIsNotNone(get_snapshot(page)["state"]["companion"])

        debug_warp(page, "home", "combat_demo")
        interact(page)
        b0 = get_snapshot(page)["state"]["activeBattle"]
        self.assertIsInstance(b0, dict)
        locate_first(
            page,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "Combat move",
        ).click()
        page.keyboard.press("Space")
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")

        debug_warp(page, "home", "supreme_court")
        interact(page)
        self.assertRegex(get_overlay_panel(page, kind="minigame").inner_text(), re.compile(r"smug", re.I))

    def test_T4_J06_save_recovery_and_three_slot_switching(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=106")
        s0 = start_sibling(page, "asher")["state"]
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-1", lambda t: t.get_by_test_id("save-slot-1")),
             ("role:button:slot-1", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*1", re.I)))],
            "Save slot 1",
        ).click()
        page.keyboard.press("Escape")

        # Populate Slot 2 (Elliot) and Slot 3 (Asher).
        open_drawer(page, "pause")
        locate_first(page, [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))], "Title for Slot 2").click()
        start_sibling(page, "elliot")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-2", lambda t: t.get_by_test_id("save-slot-2")),
             ("role:button:slot-2", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*2", re.I)))],
            "Save slot 2",
        ).click()
        page.keyboard.press("Escape")

        open_drawer(page, "pause")
        locate_first(page, [("role:button:title", lambda t: t.get_by_role("button", name=re.compile(r"title|new\s*run", re.I)))], "Title for Slot 3").click()
        start_sibling(page, "asher")
        open_drawer(page, "saves")
        locate_first(
            page,
            [("testid:save-slot-3", lambda t: t.get_by_test_id("save-slot-3")),
             ("role:button:slot-3", lambda t: t.get_by_role("button", name=re.compile(r"slot\s*3", re.I)))],
            "Save slot 3",
        ).click()

        # Delete Slot 2 using strictly scoped selector and reload Slot 1 asserting Asher.
        locate_first(
            page,
            [
                ("testid:save-delete-2", lambda t: t.get_by_test_id("save-delete-2")),
                ("testid:save-slot-2-delete", lambda t: t.get_by_test_id("save-slot-2").get_by_role("button", name=re.compile(r"delete|clear", re.I))),
            ],
            "Delete slot 2 button",
        ).click()
        page.wait_for_timeout(120)
        locate_first(
            page,
            [
                ("testid:save-load-1", lambda t: t.get_by_test_id("save-load-1")),
                ("testid:save-slot-1-load", lambda t: t.get_by_test_id("save-slot-1").get_by_role("button", name=re.compile(r"load", re.I))),
                ("testid:save-slot-1", lambda t: t.get_by_test_id("save-slot-1")),
            ],
            "Reload Slot 1 button",
        ).click()
        page.wait_for_timeout(120)
        self.assertEqual(get_snapshot(page)["state"]["character"], "asher")
        open_drawer(page, "saves")

        export_btn = locate_first(
            page,
            [("testid:save-export", lambda t: t.get_by_test_id("save-export")),
             ("role:button:export", lambda t: t.get_by_role("button", name=re.compile(r"export", re.I)))],
            "Export button",
        )
        with page.expect_download(timeout=4000) as dl_info:
            export_btn.click()
        good_json = Path(dl_info.value.path()).read_text(encoding="utf-8")
        self.assertEqual(json.loads(good_json)["state"]["character"], "asher")

        imp = locate_first(
            page,
            [("testid:save-import-input", lambda t: t.get_by_test_id("save-import-input")),
             ("css:input[type=file]", lambda t: t.locator("input[type='file']"))],
            "Save import input",
            must_be_visible=False,
        )
        xss_save = json.dumps({"version": 999, "state": {**s0, "playerName": "<img src=x onerror=\"window.__XSS_FIRED__=1\">"}})
        imp.set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": xss_save.encode("utf-8")})
        page.wait_for_timeout(120)
        assert_no_xss_fired(page)

        imp.set_input_files({"name": "good.json", "mimeType": "application/json", "buffer": good_json.encode("utf-8")})
        page.wait_for_timeout(120)
        self.assertEqual(get_snapshot(page)["state"]["seed"], s0["seed"])
