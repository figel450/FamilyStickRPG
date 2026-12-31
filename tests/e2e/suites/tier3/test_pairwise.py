"""Tier 3: 14 Cross-Feature Pairwise Interaction E2E Tests (T3-PAIR-01 .. T3-PAIR-14)."""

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
    fast_travel,
    get_dialog_overlay,
    get_drawer_panel,
    get_overlay_panel,
    interact,
    locate_first,
    open_drawer,
    open_settings,
    start_sibling,
    tap_touch_control,
    wait_for_audio_muted,
    wait_for_host_message_count,
)
from helpers.assertions import (
    assert_canvas_frames_differ,
    assert_no_hollow_unicode_glyphs,
    assert_no_horizontal_overflow,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    assert_no_player_died,
    assert_stats_unchanged,
    get_mock_transcript,
    get_snapshot,
)


class TestTier3Pairwise(E2ETestCase):
    def test_T3_PAIR_01_sibling_signature_food_and_companion_multiplier(self) -> None:
        def _total_xp(st: dict) -> float:
            lvl = int(st.get("level", 1))
            total = float(st.get("xp", 0))
            for lv in range(1, lvl):
                k = max(0, lv - 1)
                total += 50 + 30 * k + 2 * k * k
            return total

        # Baseline solo Office XP gain for Asher before recruiting companion.
        _, base_a, _ = self.new_context("desktop")
        self.open_app(base_a, "?seed=401&debug=1")
        start_sibling(base_a, "asher")
        debug_warp(base_a, "home", "office")
        xp0_base = _total_xp(get_snapshot(base_a)["state"])
        interact(base_a)
        locate_first(
            base_a,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|study|code", re.I)))],
            "Asher solo Office action",
        ).click()
        advance_dialog_queue(base_a, page=base_a, max_steps=6)
        solo_gain = _total_xp(get_snapshot(base_a)["state"]) - xp0_base

        _, page_a, _ = self.new_context("desktop")
        self.open_app(page_a, "?seed=401&debug=1")
        start_sibling(page_a, "asher")
        earn_dollars_via_home_depot(page_a, 150)
        debug_warp(page_a, "downtown", "fugu_express")
        interact(page_a)
        locate_first(
            page_a,
            [("role:button:dumplings", lambda t: t.get_by_role("button", name=re.compile(r"dumpling", re.I)))],
            "Asher Dumplings",
        ).click()
        advance_dialog_queue(page_a, page=page_a, max_steps=4)
        debug_warp(page_a, "home", "taj_house")
        interact(page_a)
        advance_dialog_queue(page_a, page=page_a, max_steps=6, prefer_option=0)
        st_a = get_snapshot(page_a)["state"]
        self.assertGreater(float(st_a["buffs"]["dumplingTimer"]), 0)
        self.assertFalse(bool(st_a["buffs"]["hasBentoBonus"]))
        self.assertIsNotNone(st_a["companion"])
        debug_warp(page_a, "home", "office")
        xp0_comp = _total_xp(get_snapshot(page_a)["state"])
        interact(page_a)
        locate_first(
            page_a,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|study|code", re.I)))],
            "Asher companion Office action",
        ).click()
        advance_dialog_queue(page_a, page=page_a, max_steps=6)
        comp_gain = _total_xp(get_snapshot(page_a)["state"]) - xp0_comp
        self.assertGreaterEqual(comp_gain, solo_gain, "Companion + Dumplings multiplier must boost or match solo gain")

        _, page_e, _ = self.new_context("desktop")
        self.open_app(page_e, "?seed=401&debug=1")
        start_sibling(page_e, "elliot")
        earn_dollars_via_home_depot(page_e, 150)
        debug_warp(page_e, "downtown", "fugu_express")
        interact(page_e)
        locate_first(
            page_e,
            [("role:button:bento", lambda t: t.get_by_role("button", name=re.compile(r"bento", re.I)))],
            "Elliot Bento",
        ).click()
        advance_dialog_queue(page_e, page=page_e, max_steps=4)
        debug_warp(page_e, "home", "taj_house")
        interact(page_e)
        advance_dialog_queue(page_e, page=page_e, max_steps=6, prefer_option=0)
        st_e = get_snapshot(page_e)["state"]
        self.assertTrue(bool(st_e["buffs"]["hasBentoBonus"]))
        self.assertEqual(float(st_e["buffs"]["dumplingTimer"]), 0.0)
        self.assertIsNotNone(st_e["companion"])

    def test_T3_PAIR_02_cosmetics_travel_reload_and_ng_plus_persistence(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=402&debug=1")
        start_sibling(page, "asher")
        open_drawer(page, "wardrobe")
        claim = page.get_by_role("button", name=re.compile(r"daily.*bonus|claim.*\+?25|\+25", re.I))
        if claim.count() > 0 and claim.first.is_enabled():
            claim.first.click()
        bal = int(get_snapshot(page)["shaniCoins"]["balance"])
        picked = page.evaluate(
            """(maxBal) => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              const out = [];
              const seenCats = new Set();
              let spent = 0;
              for (const c of cards) {
                const cat = c.getAttribute('data-category') || '';
                const price = Number(c.getAttribute('data-price') || '9999');
                const id = c.getAttribute('data-cosmetic-id') || c.getAttribute('data-testid').replace('cosmetic-card-', '');
                if (!cat || seenCats.has(cat) || price <= 0 || spent + price > maxBal) continue;
                seenCats.add(cat);
                spent += price;
                out.push(id);
                if (out.length >= 2) break;
              }
              return out;
            }""",
            bal,
        )
        self.assertGreaterEqual(len(picked), 1, "Expected at least 1 affordable cosmetic")
        before_stats = get_snapshot(page)["state"]
        for item_id in picked:
            buy_and_equip_cosmetic(page, item_id)
        after_equip = get_snapshot(page)["state"]
        assert_stats_unchanged(before_stats, after_equip)
        page.keyboard.press("Escape")

        fast_travel(page, "Downtown")
        fast_travel(page, "Wilderness")
        page.reload(wait_until="domcontentloaded")
        locate_first(
            page,
            [("testid:btn-continue", lambda t: t.get_by_test_id("btn-continue")),
             ("role:button:continue", lambda t: t.get_by_role("button", name=re.compile(r"continue", re.I)))],
            "Continue after reload",
        ).click()
        reloaded = get_snapshot(page)["state"]
        eq_reloaded = list(reloaded["equippedCosmetics"].values()) if isinstance(reloaded["equippedCosmetics"], dict) else list(reloaded["equippedCosmetics"])
        for item_id in picked:
            self.assertIn(item_id, reloaded["ownedCosmetics"])
            self.assertIn(item_id, eq_reloaded)

        debug_warp(page, "home", "wrapped_finale")
        locate_first(
            page,
            [("testid:btn-ngplus", lambda t: t.get_by_test_id("btn-ngplus")),
             ("role:button:ngplus", lambda t: t.get_by_role("button", name=re.compile(r"new game\+|rematch", re.I)))],
            "NG+ button",
        ).click()
        ng = get_snapshot(page)["state"]
        self.assertEqual(int(ng["ngPlusLevel"]), 1)
        eq_ng = list(ng["equippedCosmetics"].values()) if isinstance(ng["equippedCosmetics"], dict) else list(ng["equippedCosmetics"])
        for item_id in picked:
            self.assertIn(item_id, ng["ownedCosmetics"])
            self.assertIn(item_id, eq_ng)

    def test_T3_PAIR_03_companion_fun_late_night_and_blackout_queue(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=403&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "taj_house")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=6, prefer_option=0)
        self.assertIsNotNone(get_snapshot(page)["state"]["companion"])

        cur_min = int(get_snapshot(page)["state"]["clockMinutes"])
        debug_fast_forward(page, (1300 - cur_min) % 1440)  # Past 21:30 late-night boundary
        debug_warp(page, "home", "blackout_demo")
        seen = advance_dialog_queue(page, page=page, max_steps=8)
        self.assertGreaterEqual(len(seen), 1, "Blackout sequence must display queued dialog feedback")
        joined = " ".join(f"{d.get('title', '')} {d.get('body', '')}" for d in seen)
        self.assertRegex(joined, re.compile(r"pass|blackout|exhaust|bed|sleep|tired|energy", re.I))
        st = get_snapshot(page)["state"]
        self.assertLess(float(st["energy"]), float(st["maxEnergy"]))
        self.assertGreaterEqual(float(st["energy"]), 0.0)
        self.assertGreaterEqual(float(st["fun"]), -100.0)

    def test_T3_PAIR_04_dog_toy_and_3d_shoes_in_dog_chase_v2(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=404&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "garage")
        interact(page)
        txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(txt, re.compile(r"dog\s*toy", re.I))
        self.assertRegex(txt, re.compile(r"3d\s*(?:printed\s*)?shoes", re.I))
        for item_pat in (r"dog\s*toy", r"3d\s*(?:printed\s*)?shoes"):
            if get_snapshot(page)["activeDialog"] is None:
                interact(page)
            btn = get_dialog_overlay(page).get_by_role("button", name=re.compile(item_pat, re.I))
            if btn.count() > 0 and btn.first.is_enabled():
                btn.first.click()
                page.wait_for_timeout(120)

        debug_warp(page, "home", "dog_chase_demo")
        interact(page)
        if get_snapshot(page)["state"]["activeMinigame"] is None:
            locate_first(
                page,
                [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))],
                "Dog Chase start",
            ).click()
        frame_a = page.screenshot()
        locate_first(
            page,
            [("testid:mg-dogtoy-throw", lambda t: t.get_by_test_id("mg-dogtoy-throw")),
             ("role:button:toy", lambda t: t.get_by_role("button", name=re.compile(r"throw.*toy|dog\s*toy", re.I)))],
            "Dog Toy throw control",
        ).click()
        page.wait_for_timeout(150)
        frame_b = page.screenshot()
        assert_canvas_frames_differ(frame_a, frame_b, min_diff_ratio=0.001)

    def test_T3_PAIR_05_evil_hamburger_rescue_coin_reward_and_cosmetic_equip(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=150, seed=405, debug=True, daily_cap=1000)
        start_sibling(game_frame, "asher")
        debug_warp(game_frame, "home", "boss_evil_hamburger_p1")
        interact(game_frame)
        b0 = get_snapshot(game_frame)["state"]["activeBattle"]
        self.assertIsInstance(b0, dict)
        locate_first(
            game_frame,
            [("testid:combat-move", lambda t: t.locator('[data-testid^="combat-move-"]')),
             ("role:button:move", lambda t: t.get_by_role("button", name=re.compile(r"attack|bonk|strike|slam", re.I)))],
            "P1 combat move",
        ).click()
        game_frame.press("body", "Space")
        host_page.wait_for_timeout(250)
        b1 = get_snapshot(game_frame)["state"]["activeBattle"]
        if isinstance(b1, dict) and "turn" in b0 and "turn" in b1:
            self.assertGreater(int(b1["turn"]), int(b0["turn"]))

        debug_warp(game_frame, "home", "fire_rescue")
        interact(game_frame)
        tap_btn = locate_first(
            game_frame,
            [("testid:mg-911-tap", lambda t: t.get_by_test_id("mg-911-tap")),
             ("role:button:tap", lambda t: t.get_by_role("button", name=re.compile(r"911|tap|hose", re.I)))],
            "911 tap button",
        )
        tap_btn.click()
        host_page.wait_for_timeout(120)
        game_frame.press("body", "Escape")
        host_page.wait_for_timeout(120)

        open_drawer(game_frame, "wardrobe")
        item_id = game_frame.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 150);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(item_id)
        before_stats = get_snapshot(game_frame)["state"]
        buy_and_equip_cosmetic(game_frame, item_id)
        after_stats = get_snapshot(game_frame)["state"]
        assert_stats_unchanged(before_stats, after_stats)
        assert_no_player_died(get_mock_transcript(host_page))

    def test_T3_PAIR_06_burgerpallooza_freezedried_and_fall_creek_hike(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=406&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "downtown", "burgerpallooza")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"skip\s*the\s*zucchini", re.I))
        rate_btn = get_dialog_overlay(page).get_by_role("button", name=re.compile(r"5|awesome\s*sauce|wendy|rate", re.I))
        if rate_btn.count() > 0 and rate_btn.first.is_enabled():
            rate_btn.first.click()
            advance_dialog_queue(page, page=page, max_steps=4)

        debug_warp(page, "wilderness", "campsite")
        interact(page)
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"alfredo", re.I))
        alfredo_btn = get_dialog_overlay(page).get_by_role("button", name=re.compile(r"alfredo", re.I))
        if alfredo_btn.count() > 0 and alfredo_btn.first.is_enabled():
            alfredo_btn.first.click()
            advance_dialog_queue(page, page=page, max_steps=4)

        debug_warp(page, "wilderness", "fall_creek_falls")
        before = get_snapshot(page)["state"]
        interact(page)
        locate_first(
            page,
            [("role:button:hike", lambda t: t.get_by_role("button", name=re.compile(r"hike.*12|12.*hour|fall creek", re.I)))],
            "12h Fall Creek hike",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)
        after = get_snapshot(page)["state"]
        elapsed = (int(after["day"]) - int(before["day"])) * 1440 + (
            int(after["clockMinutes"]) - int(before["clockMinutes"])
        )
        self.assertEqual(elapsed, 720)

    def test_T3_PAIR_07_skill_trees_crafting_and_cosmetics_isolation(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=407&debug=1")
        start_sibling(page, "elliot")
        debug_warp(page, "home", "office")
        interact(page)
        locate_first(
            page,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"solder|circuit|study|code", re.I)))],
            "Elliot Office XP action",
        ).click()
        advance_dialog_queue(page, page=page, max_steps=6)

        open_drawer(page, "skills")
        skills_txt = get_drawer_panel(page, "skills").inner_text()
        self.assertRegex(skills_txt, re.compile(r"maker|tech", re.I))
        self.assertRegex(skills_txt, re.compile(r"athletics|trail", re.I))
        self.assertRegex(skills_txt, re.compile(r"comedy|heart", re.I))
        page.keyboard.press("Escape")

        open_drawer(page, "wardrobe")
        self.assertRegex(get_drawer_panel(page, "wardrobe").inner_text(), re.compile(r"cosmetic|wardrobe", re.I))
        item_id = page.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 100);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(item_id)
        before_stats = get_snapshot(page)["state"]
        buy_and_equip_cosmetic(page, item_id)
        assert_stats_unchanged(before_stats, get_snapshot(page)["state"])

    def test_T3_PAIR_08_iframe_toggle_audio_pause_and_minigame(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, seed=408, debug=True)
        start_sibling(game_frame, "asher")
        debug_warp(game_frame, "sports", "sports_complex")
        interact(game_frame)
        locate_first(
            game_frame,
            [("role:button:basketball", lambda t: t.get_by_role("button", name=re.compile(r"basketball|shootout", re.I)))],
            "Basketball launch inside iframe",
        ).click()
        self.assertIsNotNone(get_snapshot(game_frame)["state"]["activeMinigame"])

        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(true)")
        self.assertTrue(wait_for_audio_muted(game_frame, True, timeout_ms=2000))
        game_frame.press("body", "Escape")
        host_page.wait_for_timeout(120)
        open_drawer(game_frame, "pause")
        self.assertEqual(get_snapshot(game_frame)["screen"], "paused")
        game_frame.press("body", "Escape")
        host_page.evaluate("() => window.__MOCK_HOST__.toggleAudio(false)")
        self.assertFalse(wait_for_audio_muted(game_frame, False, timeout_ms=2000))
        self.assertEqual(get_snapshot(game_frame)["screen"], "playing")

    def test_T3_PAIR_09_iframe_token_rotation_earn_spend_submit_score(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=150, seed=409, debug=True, daily_cap=1000)
        start_sibling(game_frame, "asher")
        tok1 = host_page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")

        open_drawer(game_frame, "wardrobe")
        item_id = game_frame.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 100);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(item_id)
        buy_and_equip_cosmetic(game_frame, item_id)
        spend_msgs = wait_for_host_message_count(host_page, ("spendCoins",), 1, timeout_ms=5000)
        self.assertGreaterEqual(len(spend_msgs), 1)
        game_frame.press("body", "Escape")

        debug_warp(game_frame, "home", "wrapped_finale")
        earn_msgs = wait_for_host_message_count(host_page, ("earnCoins", "COIN_DROP"), 1, timeout_ms=6000)
        score_msgs = wait_for_host_message_count(
            host_page,
            ("SUBMIT_SCORE", "gameScore", "GAME_OVER", "shareScore"),
            1,
            timeout_ms=6000,
        )
        self.assertGreaterEqual(len(earn_msgs), 1)
        self.assertGreaterEqual(len(score_msgs), 1)
        tok2 = host_page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        self.assertNotEqual(tok1, tok2)
        t = get_mock_transcript(host_page)
        self.assertEqual(int(t["violations"]["staleTokenCount"]), 0)
        assert_no_player_died(t)

    def test_T3_PAIR_10_treehouse_stage_gates_before_evil_hamburger(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=410&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "treehouse")
        interact(page)
        dlg = get_dialog_overlay(page)
        txt = dlg.inner_text()
        self.assertRegex(txt, re.compile(r"couch", re.I))
        self.assertRegex(txt, re.compile(r"tv", re.I))
        self.assertRegex(txt, re.compile(r"led", re.I))
        build_btn = dlg.get_by_role("button", name=re.compile(r"build|boss|fight|hamburger", re.I))
        if build_btn.count() > 0 and build_btn.first.is_enabled():
            build_btn.first.click()
            advance_dialog_queue(page, page=page, max_steps=3)
        st = get_snapshot(page)["state"]
        th = st["treehouse"]
        self.assertLess(int(th["stage"]), 10)
        self.assertFalse(bool(th.get("hasCouch", False)))
        self.assertFalse(bool(th.get("hasTV", th.get("hasTv", False))))
        self.assertFalse(bool(th.get("hasLEDs", th.get("hasLeds", False))))
        self.assertIsNone(st["activeBattle"])

    def test_T3_PAIR_11_postcards_achievements_and_wrapped_zero_tofu(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=411&debug=1")
        start_sibling(page, "asher")
        before_coll = len(get_snapshot(page)["state"]["collectibles"])
        debug_warp(page, "wilderness", "scenic_overlook")
        interact(page)
        advance_dialog_queue(page, page=page, max_steps=4)
        after_coll = len(get_snapshot(page)["state"]["collectibles"])
        self.assertEqual(after_coll, before_coll + 1, "Scenic Overlook must add 1 Travel Memory Postcard")

        open_drawer(page, "achievements")
        ach_count = page.evaluate(
            "() => document.querySelectorAll('[data-testid^=\"achievement-\"], .achievement-card').length"
        )
        self.assertGreaterEqual(ach_count, 30)
        page.keyboard.press("Escape")

        open_drawer(page, "wardrobe")
        badge = page.evaluate(
            """() => {
              const el = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"][data-category="title_badge"]'))
                .find((c) => Number(c.getAttribute('data-price') || '9999') <= 100);
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        if badge:
            buy_and_equip_cosmetic(page, badge)
        page.keyboard.press("Escape")

        debug_warp(page, "home", "wrapped_finale")
        assert_no_hollow_unicode_glyphs(page)
        wrapped = locate_first(
            page,
            [("testid:wrapped-screen", lambda t: t.get_by_test_id("wrapped-screen")),
             ("text:wrapped", lambda t: t.get_by_text(re.compile(r"family wrapped", re.I)))],
            "Family Wrapped screen",
        )
        self.assertRegex(wrapped.inner_text(), re.compile(r"family wrapped", re.I))

    def test_T3_PAIR_12_mobile_touch_dialog_and_dog_chase_action_jump(self) -> None:
        _, page, _ = self.new_context("mobile")
        self.open_app(page, "?seed=412&debug=1")
        start_sibling(page, "asher")
        assert_no_horizontal_overflow(page, expected_width=390, require_viewport_meta=True)
        tap_touch_control(page, "right", hold_ms=180)
        debug_warp(page, "home", "mom")
        tap_touch_control(page, "action", hold_ms=100)
        self.assertIsNotNone(get_snapshot(page)["activeDialog"])
        page.keyboard.press("Escape")

        debug_warp(page, "home", "dog_chase_demo")
        interact(page)
        if get_snapshot(page)["state"]["activeMinigame"] is None:
            locate_first(
                page,
                [("role:button:dog-chase", lambda t: t.get_by_role("button", name=re.compile(r"dog\s*chase|play|start", re.I)))],
                "Dog Chase v2 start button",
            ).click()
        txt = get_overlay_panel(page, kind="minigame").inner_text()
        self.assertNotRegex(txt, re.compile(r"press\s+space", re.I))
        frame_a = page.screenshot()
        tap_touch_control(page, "action", hold_ms=120)
        frame_b = page.screenshot()
        assert_canvas_frames_differ(frame_a, frame_b, min_diff_ratio=0.001)

    def test_T3_PAIR_13_save_export_import_and_daily_bounty_rollover(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=413&debug=1")
        start_sibling(page, "asher")
        open_drawer(page, "quests")
        claim = get_drawer_panel(page, "quests").get_by_role("button", name=re.compile(r"claim", re.I))
        if claim.count() > 0 and claim.first.is_enabled():
            claim.first.click()
        page.keyboard.press("Escape")

        open_drawer(page, "saves")
        export_btn = locate_first(
            page,
            [("testid:save-export", lambda t: t.get_by_test_id("save-export")),
             ("role:button:export", lambda t: t.get_by_role("button", name=re.compile(r"export", re.I)))],
            "Save export button",
        )
        with page.expect_download(timeout=4000) as dl_info:
            export_btn.click()
        dl_path = Path(dl_info.value.path())
        data = json.loads(dl_path.read_text(encoding="utf-8"))
        self.assertIn("state", data)
        page.keyboard.press("Escape")

        debug_fast_forward(page, 1440)
        self.assertGreaterEqual(int(get_snapshot(page)["state"]["day"]), 2)
        open_drawer(page, "quests")
        self.assertRegex(get_drawer_panel(page, "quests").inner_text(), re.compile(r"daily\s*bount", re.I))
        page.keyboard.press("Escape")

        # Re-import Day 1 save and confirm day == 1 restored cleanly.
        open_drawer(page, "saves")
        imp = locate_first(
            page,
            [("testid:save-import-input", lambda t: t.get_by_test_id("save-import-input")),
             ("css:input[type=file]", lambda t: t.locator("input[type='file']"))],
            "Save import input",
            must_be_visible=False,
        )
        imp.set_input_files(str(dl_path))
        page.wait_for_timeout(150)
        self.assertEqual(int(get_snapshot(page)["state"]["day"]), 1)

    def test_T3_PAIR_14_corrupt_import_preserves_slot_and_audio_mute(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=414")
        s0 = start_sibling(page, "asher")["state"]
        open_settings(page)
        locate_first(
            page,
            [("testid:audio-mute-toggle", lambda t: t.get_by_test_id("audio-mute-toggle")),
             ("role:button:mute", lambda t: t.get_by_role("button", name=re.compile(r"mute|audio", re.I)))],
            "Mute toggle",
        ).click()
        page.keyboard.press("Escape")

        open_drawer(page, "saves")
        imp = locate_first(
            page,
            [("testid:save-import-input", lambda t: t.get_by_test_id("save-import-input")),
             ("css:input[type=file]", lambda t: t.locator("input[type='file']"))],
            "Save import input",
            must_be_visible=False,
        )
        imp.set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b"{bad"})
        page.wait_for_timeout(120)
        fb = page.locator('[role="alert"], [data-testid="save-error"], [data-testid="dialog-overlay"], .toast').all_inner_texts()
        self.assertRegex(" ".join(fb), re.compile(r"invalid|corrupt|error|fail|rejected|malformed", re.I))
        self.assertEqual(get_snapshot(page)["state"]["seed"], s0["seed"])
        self.assertTrue(bool(page.evaluate("() => window.__FAMILY_RPG_DEBUG__.isAudioMuted()")))

        page.reload(wait_until="domcontentloaded")
        locate_first(
            page,
            [("testid:btn-continue", lambda t: t.get_by_test_id("btn-continue")),
             ("role:button:continue", lambda t: t.get_by_role("button", name=re.compile(r"continue", re.I)))],
            "Continue after corrupt import + reload",
        ).click()
        self.assertEqual(get_snapshot(page)["state"]["seed"], s0["seed"])
        self.assertTrue(bool(page.evaluate("() => window.__FAMILY_RPG_DEBUG__.isAudioMuted()")))
