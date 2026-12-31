"""Tier 2 FG-10 Boundaries: Non-Cosmetic Veto, Idempotency, Caps, arcadePowerup Ignore & Spoof (T2-COIN-01..08)."""

from __future__ import annotations

import re

from helpers.actions import (
    debug_warp,
    get_drawer_panel,
    interact,
    locate_first,
    open_drawer,
    start_sibling,
    wait_for_host_message_count,
)
from helpers.browser import E2ETestCase
from helpers.contracts import (
    assert_cosmetics_only_catalog,
    assert_no_player_died,
    assert_stats_unchanged,
    get_mock_transcript,
    get_snapshot,
    is_banned_cosmetic_id,
)


class TestTier2FG10ShaniSDKBoundaries(E2ETestCase):
    def test_T2_COIN_01_non_cosmetic_or_invalid_spend_rejected(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=200, seed=291)
        start_sibling(game_frame, "asher")
        bal0 = int(get_snapshot(game_frame)["shaniCoins"]["balance"])

        open_drawer(game_frame, "wardrobe")
        cards = game_frame.evaluate(
            """() => Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]')).map((el) => ({
              id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''),
              category: el.getAttribute('data-category') || '',
              hasEffect: el.hasAttribute('data-gameplay-effect'),
              rawEffect: el.getAttribute('data-gameplay-effect'),
              gameplayEffect: el.hasAttribute('data-gameplay-effect')
                ? (el.getAttribute('data-gameplay-effect') === 'null' ? null : el.getAttribute('data-gameplay-effect'))
                : '__MISSING__',
            }))"""
        )
        self.assertGreater(len(cards), 0, "Expected rendered cosmetic cards")
        bad_cards = [
            c for c in cards
            if not str(c["id"]).startswith("cosmetic_")
            or is_banned_cosmetic_id(str(c["id"]))
            or not c["hasEffect"]
            or c["rawEffect"] != "null"
        ]
        self.assertEqual(bad_cards, [], f"Found non-cosmetic or missing-attribute items: {bad_cards[:5]}")
        assert_cosmetics_only_catalog(cards, require_category=True)

        # Verify zero non-cosmetic or revive Buy buttons exist anywhere in the live Wardrobe UI.
        wardrobe_buttons = get_drawer_panel(game_frame, "wardrobe").evaluate(
            """(el) => Array.from(el.querySelectorAll('button')).map((b) => ({
              testid: b.getAttribute('data-testid') || '',
              cosmeticId: b.getAttribute('data-cosmetic-id') || '',
              label: (b.getAttribute('aria-label') || b.textContent || '').trim(),
            }))"""
        )
        banned_btn_re = re.compile(
            r"\b(?:reviv(?:e|er)|power[-_\s]?up|second[-_\s]?chance|extra[-_\s]?li[vf]e|"
            r"(?:speed|hp|super|hyper|mega|xp)[-_\s]?boost|double[-_\s]?xp|auto[-_\s]?revive)\b",
            re.I,
        )
        bad_buttons = [
            b for b in wardrobe_buttons
            if banned_btn_re.search(b["label"])
            or (b["cosmeticId"] and is_banned_cosmetic_id(b["cosmeticId"]))
            or (
                b["testid"].startswith("cosmetic-buy-")
                and is_banned_cosmetic_id(b["testid"].replace("cosmetic-buy-", "", 1))
            )
        ]
        self.assertEqual(bad_buttons, [], f"Found non-cosmetic/revive buttons in Wardrobe UI: {bad_buttons[:5]}")

        transcript = get_mock_transcript(host_page)
        self.assertEqual(int(transcript["violations"]["nonCosmeticSpendCount"]), 0)
        self.assertEqual(int(get_snapshot(game_frame)["shaniCoins"]["balance"]), bal0)
        self.assertNotIn("revive", get_snapshot(game_frame)["state"]["ownedCosmetics"])
        assert_no_player_died(transcript)

    def test_T2_COIN_02_insufficient_balance_purchase_rejected(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=292")
        start_sibling(page, "asher")
        open_drawer(page, "wardrobe")
        expensive = page.evaluate(
            """() => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              let best = null;
              for (const el of cards) {
                const price = Number(el.getAttribute('data-price') || '0');
                if (!best || price > best.price) {
                  best = { id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''), price };
                }
              }
              return best;
            }"""
        )
        self.assertIsNotNone(expensive)
        bal0 = int(get_snapshot(page)["shaniCoins"]["balance"])
        self.assertGreater(int(expensive["price"]), bal0, "Expected at least one cosmetic pricier than starting balance")
        buy_btn = locate_first(
            page,
            [(f"testid:cosmetic-buy-{expensive['id']}", lambda t: t.get_by_test_id(f"cosmetic-buy-{expensive['id']}"))],
            f"buy button for expensive item {expensive['id']}",
        )
        if buy_btn.is_enabled():
            buy_btn.click()
        after = get_snapshot(page)
        self.assertEqual(int(after["shaniCoins"]["balance"]), bal0)
        self.assertNotIn(expensive["id"], after["state"]["ownedCosmetics"])

    def test_T2_COIN_03_double_click_spend_idempotency(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=293")
        start_sibling(page, "asher")
        open_drawer(page, "wardrobe")
        cheap = page.evaluate(
            """() => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              for (const el of cards) {
                const price = Number(el.getAttribute('data-price') || '9999');
                if (price > 0 && price <= 100) {
                  return { id: el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', ''), price };
                }
              }
              return null;
            }"""
        )
        self.assertIsNotNone(cheap)
        bal0 = int(get_snapshot(page)["shaniCoins"]["balance"])
        buy_btn = locate_first(
            page,
            [(f"testid:cosmetic-buy-{cheap['id']}", lambda t: t.get_by_test_id(f"cosmetic-buy-{cheap['id']}"))],
            f"buy button for {cheap['id']}",
        )
        buy_btn.dblclick()
        after = get_snapshot(page)
        self.assertEqual(int(after["shaniCoins"]["balance"]), bal0 - int(cheap["price"]))
        self.assertEqual(after["state"]["ownedCosmetics"].count(cheap["id"]), 1)

    def test_T2_COIN_04_daily_bonus_spam_capped(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=294")
        start_sibling(page, "asher")
        open_drawer(page, "wardrobe")
        bal0 = int(get_snapshot(page)["shaniCoins"]["balance"])
        claim = locate_first(
            page,
            [("role:button:daily-bonus", lambda t: t.get_by_role("button", name=re.compile(r"daily.*bonus|claim.*\+?25", re.I)))],
            "Daily +25 SC button",
        )
        claim.click()
        if claim.is_enabled():
            claim.click()
        self.assertEqual(int(get_snapshot(page)["shaniCoins"]["balance"]), bal0 + 25)

    def test_T2_COIN_05_concurrent_earn_coins_token_queue_no_stale_tokens(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=295, debug=True, daily_cap=1000)
        start_sibling(game_frame, "asher")
        debug_warp(game_frame, "wilderness", "scenic_overlook")
        interact(game_frame)
        debug_warp(game_frame, "home", "wrapped_finale")
        earn_msgs = wait_for_host_message_count(host_page, ("earnCoins", "COIN_DROP"), 2, timeout_ms=6000)
        self.assertGreaterEqual(len(earn_msgs), 2, "Expected >= 2 earnCoins messages from postcard + finale")
        transcript = get_mock_transcript(host_page)
        self.assertEqual(int(transcript["violations"]["staleTokenCount"]), 0, "Sequential earnCoins queue must prevent stale tokens")
        assert_no_player_died(transcript)

    def test_T2_COIN_06_arcade_powerup_hostile_injection_ignored(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=296)
        before = start_sibling(game_frame, "asher")

        for variant in ("revive", "energy", "coins", "speed"):
            host_page.evaluate("(v) => window.__MOCK_HOST__.injectArcadePowerup(v)", variant)
        host_page.wait_for_timeout(200)

        after = get_snapshot(game_frame)
        assert_stats_unchanged(before["state"], after["state"])
        self.assertEqual(after["shaniCoins"]["balance"], before["shaniCoins"]["balance"])

    def test_T2_COIN_07_cross_origin_spoofed_postmessage_rejected(self) -> None:
        self._allow_rejected_cross_origin = True
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=297)
        start_sibling(game_frame, "asher")
        before_bal = int(get_snapshot(game_frame)["shaniCoins"]["balance"])

        # Direction A: opaque-origin spoof-sender.html rejected by mock host.
        probe = host_page.evaluate("() => window.__MOCK_HOST__.injectSpoofedCrossOriginCheck()")
        self.assertTrue(probe["rejected"], "Mock host must reject opaque-origin spoof sender")
        self.assertEqual(int(host_page.evaluate("() => window.__MOCK_HOST__.getBalance()")), 100)

        # Direction B: forged cross-origin / null-source messages ignored by game listener.
        game_frame.evaluate(
            """() => {
              window.dispatchEvent(new MessageEvent('message', {
                origin: 'https://evil.example',
                source: null,
                data: { type: 'SESSION_INFO', sessionToken: 'tok_evil', user: { id: 666, username: 'evil', coins: 999999 } }
              }));
              window.dispatchEvent(new MessageEvent('message', {
                origin: window.location.origin,
                source: null,
                data: { type: 'coinsUpdated', coins: 999999 }
              }));
            }"""
        )
        host_page.wait_for_timeout(120)
        snap_after = get_snapshot(game_frame)
        self.assertEqual(snap_after["platformMode"], "shenanigans")
        self.assertEqual(int(snap_after["shaniCoins"]["balance"]), before_bal)

    def test_T2_COIN_08_player_died_veto_and_spend_rollback(self) -> None:
        _, host_page, _ = self.new_context("desktop")
        host_page, game_frame = self.open_in_mock_host(host_page, coins=100, seed=298, debug=True)
        start_sibling(game_frame, "asher")
        bal0 = int(get_snapshot(game_frame)["shaniCoins"]["balance"])

        # Spend rollback verification via mock host failNextSpend hook.
        host_page.evaluate("() => window.__MOCK_HOST__.failNextSpend('simulated_failure')")
        open_drawer(game_frame, "wardrobe")
        cheap = game_frame.evaluate(
            """() => {
              const cards = Array.from(document.querySelectorAll('[data-testid^="cosmetic-card-"]'));
              for (const el of cards) {
                const price = Number(el.getAttribute('data-price') || '9999');
                if (price > 0 && price <= 100) {
                  return el.getAttribute('data-cosmetic-id') || el.getAttribute('data-testid').replace('cosmetic-card-', '');
                }
              }
              return null;
            }"""
        )
        self.assertIsNotNone(cheap, "Expected at least one cosmetic <= 100 SC for rollback test")
        locate_first(
            game_frame,
            [(f"testid:cosmetic-buy-{cheap}", lambda t: t.get_by_test_id(f"cosmetic-buy-{cheap}"))],
            f"buy button for {cheap}",
        ).click()
        wait_for_host_message_count(host_page, ("spendCoins",), 1, timeout_ms=5000)
        host_page.wait_for_timeout(200)
        after_rollback = get_snapshot(game_frame)
        self.assertEqual(int(after_rollback["shaniCoins"]["balance"]), bal0, "Failed spend must roll back balance")
        self.assertNotIn(cheap, after_rollback["state"]["ownedCosmetics"], "Failed spend must not grant ownership")

        # Also verify blackout and combat defeat veto playerDied.
        debug_warp(game_frame, "home", "blackout_demo")
        host_page.wait_for_timeout(200)
        debug_warp(game_frame, "home", "combat_defeat_demo")
        host_page.wait_for_timeout(200)
        transcript = get_mock_transcript(host_page)
        self.assertEqual(int(transcript["violations"]["nonCosmeticSpendCount"]), 0)
        assert_no_player_died(transcript)
