"""Tier 1 FG-10: Shani Coins Economy, Cosmetics-Only Wardrobe & Shenanigans SDK (T1-COIN-01 .. T1-COIN-06)."""

from __future__ import annotations

import re

from helpers.actions import (
    buy_and_equip_cosmetic,
    debug_warp,
    locate_first,
    open_drawer,
    start_sibling,
    wait_for_host_message_count,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    EXPECTED_COSMETIC_CATEGORIES,
    assert_cosmetics_only_catalog,
    assert_no_player_died,
    assert_stats_unchanged,
    get_mock_transcript,
    get_snapshot,
)


class TestTier1FG10ShaniSDK(E2ETestCase):
    def test_T1_COIN_01_local_mock_wallet_and_daily_bonus_persistence(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=101")
        snap0 = start_sibling(page, "asher")
        self.assertEqual(snap0["platformMode"], "local")
        bal0 = int(snap0["shaniCoins"]["balance"])

        open_drawer(page, "wardrobe")
        claim = locate_first(
            page,
            [("role:button:daily-bonus", lambda t: t.get_by_role("button", name=re.compile(r"daily.*bonus|claim.*\+?25|\+25", re.I)))],
            "Daily +25 SC bonus button",
        )
        claim.click()
        bal1 = int(get_snapshot(page)["shaniCoins"]["balance"])
        self.assertEqual(bal1, bal0 + 25, "Daily bonus must add exactly +25 Shani Coins")

        page.reload(wait_until="domcontentloaded")
        snap_reloaded = get_snapshot(page)
        self.assertEqual(int(snap_reloaded["shaniCoins"]["balance"]), bal1)

    def test_T1_COIN_02_cosmetics_catalog_forty_plus_ten_categories(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=102")
        start_sibling(page, "elliot")
        open_drawer(page, "wardrobe")

        catalog = page.evaluate(
            """() => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              return cards.map((el) => ({
                id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''),
                category: el.getAttribute('data-category') || '',
                price: Number(el.getAttribute('data-price') || 'NaN'),
                gameplayEffect: el.hasAttribute('data-gameplay-effect')
                  ? (el.getAttribute('data-gameplay-effect') === 'null' ? null : el.getAttribute('data-gameplay-effect'))
                  : '__MISSING__',
                text: (el.textContent || '').trim(),
              }));
            }"""
        )
        self.assertGreaterEqual(len(catalog), 40, f"Expected >= 40 cosmetic items, found {len(catalog)}")
        assert_cosmetics_only_catalog(catalog, require_category=True)

        cats = {c["category"] for c in catalog if c.get("category")}
        self.assertEqual(
            cats,
            EXPECTED_COSMETIC_CATEGORIES,
            f"Unexpected or missing cosmetic categories: missing={EXPECTED_COSMETIC_CATEGORIES - cats}, extra={cats - EXPECTED_COSMETIC_CATEGORIES}",
        )
        for item in catalog:
            self.assertGreaterEqual(item["price"], 15, f"Item {item['id']} price < 15 SC")
            self.assertLessEqual(item["price"], 400, f"Item {item['id']} price > 400 SC")

        full_text = " ".join(c["text"] for c in catalog)
        for required_name in (
            r"propeller\s*court\s*hat",
            r"judge\s*wig",
            r"bsod\s*tech\s*hoodie",
            r"lumber\s*aisle\s*flannel",
            r"logic-?saurus\s*hood",
            r"amulet\s*daylight\s*glint",
            r"7/11\s*dome\s*lid\s*hat",
            r"pinewood\s*legend\s*crown",
            r"retro\s*crt\s*cyan",
            r"haircut",
        ):
            self.assertRegex(full_text, re.compile(required_name, re.I), f"Missing iconic cosmetic /{required_name}/")

    def test_T1_COIN_03_strictly_cosmetics_only_purchase_zero_stat_change(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=103")
        start_sibling(page, "asher")
        open_drawer(page, "wardrobe")

        first_item = page.evaluate(
            """() => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              for (const el of cards) {
                const price = Number(el.getAttribute('data-price') || '9999');
                if (price > 0 && price <= 100) {
                  return {
                    id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''),
                    price,
                  };
                }
              }
              return null;
            }"""
        )
        self.assertIsNotNone(first_item, "Expected at least one affordable cosmetic <= 100 SC")
        before_snap = get_snapshot(page)
        buy_and_equip_cosmetic(page, first_item["id"])
        after_snap = get_snapshot(page)

        self.assertIn(first_item["id"], after_snap["state"]["ownedCosmetics"])
        equipped_ids = after_snap["shaniCoins"].get("equippedIds", [])
        self.assertIn(first_item["id"], equipped_ids, "Equipped cosmetic must appear in shaniCoins.equippedIds")
        eq_state = after_snap["state"]["equippedCosmetics"]
        eq_values = list(eq_state.values()) if isinstance(eq_state, dict) else list(eq_state)
        self.assertIn(first_item["id"], eq_values, "Equipped cosmetic must appear in state.equippedCosmetics")
        self.assertEqual(
            int(after_snap["shaniCoins"]["balance"]),
            int(before_snap["shaniCoins"]["balance"]) - int(first_item["price"]),
        )
        assert_stats_unchanged(before_snap["state"], after_snap["state"])

    def test_T1_COIN_04_shenanigans_iframe_handshake(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=150, user="test_sibling", seed=104)

        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('REQUEST_SESSION', 5000)")
        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('SHENANIGANS_SDK_INIT', 5000)")

        snap = get_snapshot(game_frame)
        self.assertEqual(snap["platformMode"], "shenanigans")
        self.assertEqual(int(snap["shaniCoins"]["balance"]), 150)

        transcript = get_mock_transcript(host_page)
        assert_no_player_died(transcript)

    def test_T1_COIN_05_shenanigans_earn_coins_and_submit_score_token_rotation(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=105, debug=True, daily_cap=1000)

        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('REQUEST_SESSION', 5000)")
        tok1 = host_page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        start_sibling(game_frame, "asher")

        # Complete finale/milestone triggering earnCoins + score submission inside host.
        debug_warp(game_frame, "home", "wrapped_finale")
        wait_for_host_message_count(host_page, ("earnCoins", "COIN_DROP"), 1, timeout_ms=6000)
        wait_for_host_message_count(
            host_page,
            ("SUBMIT_SCORE", "gameScore", "GAME_OVER", "shareScore"),
            1,
            timeout_ms=6000,
        )
        tok_final = host_page.evaluate("() => window.__MOCK_HOST__.getCurrentToken()")
        self.assertNotEqual(tok1, tok_final, "Token must rotate after earnCoins and SUBMIT_SCORE")

        transcript = get_mock_transcript(host_page)
        assert_no_player_died(transcript)
        self.assertEqual(int(transcript["violations"]["staleTokenCount"]), 0)
        token_types = {"earnCoins", "COIN_DROP", "SUBMIT_SCORE", "gameScore", "GAME_OVER", "shareScore"}
        token_msgs = [m for m in transcript["incoming"] if m.get("type") in token_types]
        self.assertGreaterEqual(len(token_msgs), 2)
        seen_tokens = [m["data"].get("session_token") for m in token_msgs]
        self.assertEqual(seen_tokens[0], tok1)
        self.assertEqual(len(seen_tokens), len(set(seen_tokens)), f"Expected distinct rotated tokens: {seen_tokens}")
        for idx, tok in enumerate(seen_tokens, start=1):
            self.assertEqual(tok, f"tok_{idx}", f"Expected sequential token rotation at msg {idx}: {seen_tokens}")

    def test_T1_COIN_06_shenanigans_spend_coins_subpath_and_overlay_states(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=250, seed=106, debug=True)
        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('REQUEST_SESSION', 5000)")
        start_sibling(game_frame, "asher")

        open_drawer(game_frame, "wardrobe")
        host_page.wait_for_timeout(150)
        t_open = get_mock_transcript(host_page)
        self.assertEqual(t_open["state"]["overlayState"], "menu")

        item = game_frame.evaluate(
            """() => {
              const el = document.querySelector('[data-testid^="cosmetic-card-"]');
              return el ? (el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '')) : null;
            }"""
        )
        self.assertIsNotNone(item)
        buy_and_equip_cosmetic(game_frame, item)
        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('spendCoins', 5000)")

        t_after = get_mock_transcript(host_page)
        spend_msgs = [m for m in t_after["incoming"] if m["type"] == "spendCoins"]
        self.assertTrue(any(str(m["data"].get("item_id") or "").startswith("cosmetic_") for m in spend_msgs))
        assert_no_player_died(t_after)

        # Closing Wardrobe restores playing overlayState.
        game_frame.press("body", "Escape")
        host_page.wait_for_timeout(150)
        self.assertEqual(get_mock_transcript(host_page)["state"]["overlayState"], "playing")

        # District change emits SHENANIGANS_SET_SUBPATH.
        debug_warp(game_frame, "downtown", "arcade")
        host_page.evaluate("() => window.__MOCK_HOST__.waitForMessage('SHENANIGANS_SET_SUBPATH', 5000)")
