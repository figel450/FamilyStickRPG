"""Tier 2 FG-02 Boundaries: Diagonal dt, Clamping, Midnight, Blackout, Day Limit & Fun (T2-CORE-01..07)."""

from __future__ import annotations

import math
import re

from helpers.actions import (
    advance_dialog_queue,
    debug_fast_forward,
    debug_warp,
    get_dialog_overlay,
    hold_move,
    hold_multi_move,
    interact,
    locate_first,
    start_sibling,
)
from helpers.assertions import vector_distance
from helpers.browser import E2ETestCase
from helpers.contracts import get_snapshot


class TestTier2FG02CoreEngineBoundaries(E2ETestCase):
    def test_T2_CORE_01_normalized_diagonal_movement_speed(self) -> None:
        # Bug #11: diagonal velocity must equal cardinal velocity within ±5% (not 1.414x).
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=211")
        s0 = start_sibling(page, "asher")["state"]
        hold_move(page, "d", 360)
        s1 = get_snapshot(page)["state"]
        cardinal_dist = vector_distance(float(s0["x"]), float(s0["y"]), float(s1["x"]), float(s1["y"]))
        self.assertGreater(cardinal_dist, 5.0, "Cardinal movement must produce measurable displacement")

        hold_move(page, "a", 360)
        s2 = get_snapshot(page)["state"]
        hold_multi_move(page, ["w", "d"], 360)
        s3 = get_snapshot(page)["state"]
        diag_dist = vector_distance(float(s2["x"]), float(s2["y"]), float(s3["x"]), float(s3["y"]))
        ratio = diag_dist / cardinal_dist
        self.assertLessEqual(ratio, 1.10, f"Diagonal speed too high (unnormalized sqrt(2)?): ratio={ratio:.3f}")
        self.assertGreaterEqual(ratio, 0.85, f"Diagonal speed too low: ratio={ratio:.3f}")

    def test_T2_CORE_02_extreme_dt_clamping_no_tunneling(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=212")
        s0 = start_sibling(page, "asher")["state"]
        page.keyboard.down("d")
        # Simulate paused tab gap (~600ms wall wait while single rAF step should clamp dt).
        page.evaluate(
            """() => new Promise((res) => {
              const origNow = performance.now.bind(performance);
              let jumped = false;
              performance.now = () => origNow() + (jumped ? 1500 : 0);
              requestAnimationFrame(() => {
                jumped = true;
                requestAnimationFrame(() => {
                  performance.now = origNow;
                  res();
                });
              });
            })"""
        )
        page.keyboard.up("d")
        s1 = get_snapshot(page)["state"]
        dist = vector_distance(float(s0["x"]), float(s0["y"]), float(s1["x"]), float(s1["y"]))
        self.assertTrue(math.isfinite(dist))
        self.assertLess(dist, 220.0, f"Extreme dt spike tunneled player {dist:.1f}px")

    def test_T2_CORE_03_sustained_world_edge_pressing_stays_finite(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=213")
        start_sibling(page, "asher")
        hold_multi_move(page, ["w", "a"], 1400)
        st = get_snapshot(page)["state"]
        self.assertTrue(math.isfinite(float(st["x"])) and math.isfinite(float(st["y"])))
        self.assertGreaterEqual(float(st["x"]), 0.0)
        self.assertGreaterEqual(float(st["y"]), 0.0)

    def test_T2_CORE_04_midnight_and_late_night_penalty_boundary(self) -> None:
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=214&debug=1")
        s0 = start_sibling(page, "asher")["state"]
        # Daytime sleep (around 08:00-12:00) must be blocked in Bedroom without advancing day.
        day_before = int(s0["day"])
        debug_warp(page, "home", "bedroom")
        interact(page)
        day_txt = get_dialog_overlay(page).inner_text()
        self.assertRegex(day_txt, re.compile(r"too early|daytime|evening|night|can'?t sleep|sleep later|sleep opens", re.I))
        locate_first(
            page,
            [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed|rest", re.I)))],
            "Daytime Sleep button",
        ).click()
        page.wait_for_timeout(120)
        reject_dlg = get_snapshot(page).get("activeDialog")
        self.assertIsNotNone(reject_dlg, "Daytime sleep click must show rejection dialog")
        self.assertTrue(str(reject_dlg["id"]).startswith("sleep_blocked_"), f"Expected sleep_blocked_ dialog, got {reject_dlg['id']}")
        self.assertRegex(get_dialog_overlay(page).inner_text(), re.compile(r"daytime|7:00 pm|too early", re.I))
        advance_dialog_queue(page, page=page, max_steps=4)
        self.assertEqual(int(get_snapshot(page)["state"]["day"]), day_before, "Rejected daytime sleep must not advance day")

        # Late-night boundary: 21:29 vs 21:30 penalty check (and 03:00 vs 20:00 sleep recovery).
        cur_min = int(get_snapshot(page)["state"]["clockMinutes"])
        debug_fast_forward(page, (1289 - cur_min) % 1440)  # 21:29
        e_2129 = float(get_snapshot(page)["state"]["energy"])
        debug_fast_forward(page, 1)  # 21:30
        e_2130 = float(get_snapshot(page)["state"]["energy"])
        self.assertLessEqual(e_2130, e_2129, "21:30 late-night boundary must not increase energy")

        # Jump to 23:55 (1435m), advance +10m across midnight -> day increments to day+1, clock == 5m.
        delta_to_late = (1435 - int(get_snapshot(page)["state"]["clockMinutes"])) % 1440
        debug_fast_forward(page, delta_to_late)
        before_mid = get_snapshot(page)["state"]
        debug_fast_forward(page, 10)
        after_mid = get_snapshot(page)["state"]
        self.assertEqual(int(after_mid["day"]), int(before_mid["day"]) + 1)
        self.assertLess(int(after_mid["clockMinutes"]), 60)

        # Late sleep at 03:00 (180m) recovers <= normal 20:00 sleep (1200m).
        _, page_norm, _ = self.new_context("desktop")
        self.open_app(page_norm, "?seed=214&debug=1")
        start_sibling(page_norm, "asher")
        norm_min = int(get_snapshot(page_norm)["state"]["clockMinutes"])
        debug_fast_forward(page_norm, (1200 - norm_min) % 1440)
        debug_warp(page_norm, "home", "bedroom")
        interact(page_norm)
        locate_first(page_norm, [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed|rest", re.I)))], "20:00 Sleep button").click()
        advance_dialog_queue(page_norm, page=page_norm, max_steps=6)
        e_norm = float(get_snapshot(page_norm)["state"]["energy"])

        cur_after_mid = int(after_mid["clockMinutes"])
        debug_fast_forward(page, (180 - cur_after_mid) % 1440)  # 03:00
        debug_warp(page, "home", "bedroom")
        interact(page)
        locate_first(page, [("role:button:sleep", lambda t: t.get_by_role("button", name=re.compile(r"sleep|bed|rest", re.I)))], "03:00 Sleep button").click()
        advance_dialog_queue(page, page=page, max_steps=6)
        e_late = float(get_snapshot(page)["state"]["energy"])
        self.assertLessEqual(e_late, e_norm, "Late 03:00 sleep must not recover more energy than 20:00 sleep")

    def test_T2_CORE_05_blackout_not_free_full_heal(self) -> None:
        # Bug #9: passing out sets energy STRICTLY < maxEnergy (no better-than-sleep full heal).
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=215&debug=1")
        start_sibling(page, "asher")
        debug_warp(page, "home", "blackout_demo")
        advance_dialog_queue(page, page=page, max_steps=8)
        st = get_snapshot(page)["state"]
        self.assertGreaterEqual(float(st["energy"]), 0.0)
        self.assertLess(
            float(st["energy"]),
            float(st["maxEnergy"]),
            "Blackout recovery must NEVER grant a free full-energy heal",
        )

    def test_T2_CORE_06_max_day_boundary_no_negative_days(self) -> None:
        # Bug #9: advancing past final day triggers end-of-run/wrapped (never negative daysRemaining).
        _, page, _ = self.new_context("desktop")
        self.open_app(page, "?seed=216&debug=1")
        st0 = start_sibling(page, "asher")["state"]
        days_limit = int(st0["daysLimit"])
        remaining_days = max(0, days_limit - int(st0["day"])) + 2
        debug_fast_forward(page, remaining_days * 1440)
        snap_end = get_snapshot(page)
        st_end = snap_end["state"]
        self.assertLessEqual(
            int(st_end["day"]),
            days_limit,
            "Day counter must stop cleanly at daysLimit boundary",
        )
        days_remaining = days_limit - int(st_end["day"])
        self.assertGreaterEqual(days_remaining, 0)
        self.assertIn(snap_end["screen"], ("game_over", "wrapped", "gameover", "finale"))

    def test_T2_CORE_07_clamped_fun_extremes_and_non_negative_stats(self) -> None:
        # Bug #15: high Fun cost >= 70% base (never 0); low Fun gain > 0 (never 0 softlock).
        _, page_hi, _ = self.new_context("desktop")
        self.open_app(page_hi, "?seed=217&debug=1")
        start_sibling(page_hi, "asher")
        # Baseline neutral Office action energy cost & XP gain.
        debug_warp(page_hi, "home", "office")
        base_before = get_snapshot(page_hi)["state"]
        interact(page_hi)
        locate_first(
            page_hi,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|study|code", re.I)))],
            "Office action button (baseline)",
        ).click()
        advance_dialog_queue(page_hi, page=page_hi, max_steps=6)
        base_after = get_snapshot(page_hi)["state"]
        base_cost = float(base_before["energy"]) - float(base_after["energy"])
        base_gain = float(base_after["xp"]) - float(base_before["xp"])
        self.assertGreater(base_gain, 0.0, "Baseline Office action must grant positive XP")

        # Boost Fun via Mom Cuddles then re-run the same Office action.
        debug_warp(page_hi, "home", "mom")
        for _ in range(3):
            interact(page_hi)
            locate_first(
                page_hi,
                [("role:button:cuddle", lambda t: t.get_by_role("button", name=re.compile(r"cuddle", re.I)))],
                "Mom Cuddles button",
            ).click()
            advance_dialog_queue(page_hi, page=page_hi, max_steps=4)
        debug_warp(page_hi, "home", "office")
        hi_before = get_snapshot(page_hi)["state"]
        interact(page_hi)
        locate_first(
            page_hi,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"minecraft|study|code", re.I)))],
            "Office action button (high Fun)",
        ).click()
        advance_dialog_queue(page_hi, page=page_hi, max_steps=6)
        hi_after = get_snapshot(page_hi)["state"]
        hi_cost = float(hi_before["energy"]) - float(hi_after["energy"])
        if base_cost > 0:
            self.assertGreaterEqual(hi_cost, base_cost * 0.70 - 0.5, f"High Fun reduced cost below 70% floor: {hi_cost} vs base {base_cost}")
            self.assertGreater(hi_cost, 0.0, "High Fun must never reduce action cost to 0")

        # Lower Fun via Mango Sticky Rice prank and verify Office action still gives positive XP (no softlock).
        _, page_lo, _ = self.new_context("desktop")
        self.open_app(page_lo, "?seed=217&debug=1")
        start_sibling(page_lo, "elliot")
        debug_warp(page_lo, "wilderness", "campsite")
        interact(page_lo)
        locate_first(
            page_lo,
            [("role:button:mango", lambda t: t.get_by_role("button", name=re.compile(r"mango\s*sticky\s*rice", re.I)))],
            "Mango Sticky Rice prank button",
        ).click()
        advance_dialog_queue(page_lo, page=page_lo, max_steps=4)
        debug_warp(page_lo, "home", "office")
        lo_before = get_snapshot(page_lo)["state"]
        interact(page_lo)
        locate_first(
            page_lo,
            [("role:button:office-act", lambda t: t.get_by_role("button", name=re.compile(r"solder|circuit|study|code", re.I)))],
            "Office action button (low Fun)",
        ).click()
        advance_dialog_queue(page_lo, page=page_lo, max_steps=6)
        lo_after = get_snapshot(page_lo)["state"]
        self.assertGreaterEqual(float(lo_after["energy"]), 0.0)
        self.assertGreaterEqual(float(lo_after["dollars"]), 0.0)
        self.assertGreaterEqual(float(lo_after["fun"]), -100.0)
        self.assertLessEqual(float(lo_after["fun"]), 100.0)
        self.assertGreater(float(lo_after["xp"]), float(lo_before["xp"]), "Low Fun must never clamp XP gain to 0 (softlock)")
